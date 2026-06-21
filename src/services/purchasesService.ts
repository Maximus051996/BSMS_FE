/**
 * Purchases service.
 *
 * All purchase reads/writes go through the BE. We do NOT cache to localStorage
 * because purchases mutate stock as a side effect — a stale cache would
 * silently desync stock and bills.
 */
import {
  apiRequest,
  fetchPage,
  type Page,
  type PageQueryParams,
} from './apiClient';

export type PurchasePaymentType =
  | 'CASH'
  | 'CREDIT'
  | 'UPI'
  | 'BANK_TRANSFER'
  | 'CHEQUE'
  | 'OTHER';

export type PurchaseAuditAction =
  | 'CREATE'
  | 'EDIT'
  | 'SOFT_DELETE'
  | 'RESTORE'
  | 'HARD_DELETE';

export interface PurchaseLineItem {
  productId: string;
  productName: string;
  qty: number;
  freeQty: number;
  purchasePrice: number;
  mrp: number;
  sellingPrice: number;
  tax: number; // percentage 0-100
  total: number;
}

export interface Purchase {
  id: string;
  purchaseNo: string;
  dealerId: string;
  dealerName: string;
  invoiceNo: string;
  invoiceDate: string;
  purchaseDate: string;
  paymentType: PurchasePaymentType;
  notes: string;
  items: PurchaseLineItem[];
  subtotal: number;
  taxAmount: number;
  grandTotal: number;
  totalQuantity: number;
  /** Sum of OUT payments recorded against this purchase. */
  paidAmount: number;
  /** max(0, grandTotal - paidAmount) — "still owed to dealer". */
  outstanding: number;
  isDeleted: boolean;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
  deletedBy: string;
  deletedAt: string;
}

export interface PurchaseInput {
  dealerId: string;
  invoiceNo: string;
  invoiceDate: string;
  purchaseDate: string;
  paymentType: PurchasePaymentType;
  notes?: string;
  items: Array<{
    productId: string;
    productName?: string;
    qty: number;
    freeQty?: number;
    purchasePrice: number;
    mrp?: number;
    sellingPrice?: number;
    tax?: number;
    total?: number;
  }>;
}

export interface PurchaseAuditLog {
  id: string;
  purchaseId: string;
  actionType: PurchaseAuditAction;
  oldData: string;
  newData: string;
  doneBy: string;
  role: 'superadmin' | 'admin' | 'staff';
  createdAt: string;
}

export interface PurchasesPageQuery extends PageQueryParams {
  dealerId?: string;
  invoiceNo?: string;
  purchaseNo?: string;
  createdBy?: string;
  minAmount?: number;
  maxAmount?: number;
  includeDeleted?: boolean;
}

export const PAYMENT_TYPE_OPTIONS: Array<{ value: PurchasePaymentType; label: string }> = [
  { value: 'CASH', label: 'Cash' },
  { value: 'CREDIT', label: 'Credit' },
  { value: 'UPI', label: 'UPI' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'OTHER', label: 'Other' },
];

/** Paginated listing for the Purchases list page. */
export async function fetchPurchasesPage(
  query: PurchasesPageQuery = {}
): Promise<Page<Purchase>> {
  return fetchPage<Purchase>('/api/purchases', query);
}

export async function fetchPurchase(id: string): Promise<Purchase> {
  const res = await apiRequest<{ item: Purchase }>(
    `/api/purchases/${encodeURIComponent(id)}`
  );
  return res.item;
}

export async function fetchPurchaseAuditLogs(id: string): Promise<PurchaseAuditLog[]> {
  const res = await apiRequest<{ items: PurchaseAuditLog[] }>(
    `/api/purchases/${encodeURIComponent(id)}/audit-logs`
  );
  return res.items;
}

export async function createPurchase(input: PurchaseInput): Promise<Purchase> {
  const res = await apiRequest<{ item: Purchase }>('/api/purchases', {
    method: 'POST',
    json: input,
  });
  return res.item;
}

export async function updatePurchase(
  id: string,
  input: PurchaseInput
): Promise<Purchase> {
  const res = await apiRequest<{ item: Purchase }>(
    `/api/purchases/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      json: input,
    }
  );
  return res.item;
}

export async function togglePurchaseSoftDelete(id: string): Promise<Purchase> {
  const res = await apiRequest<{ ok: true; item: Purchase }>(
    `/api/purchases/${encodeURIComponent(id)}/soft-delete`,
    { method: 'POST' }
  );
  return res.item;
}

export async function hardDeletePurchases(ids: string[]): Promise<number> {
  const res = await apiRequest<{ deleted: number }>(
    '/api/purchases/hard-delete',
    {
      method: 'POST',
      json: { ids },
    }
  );
  return res.deleted;
}

/** Convenience: compute totals client-side for live form preview. */
export function computePurchaseTotals(
  items: Array<Pick<PurchaseLineItem, 'qty' | 'freeQty' | 'purchasePrice' | 'tax'>>
): {
  subtotal: number;
  taxAmount: number;
  grandTotal: number;
  totalQuantity: number;
} {
  let subtotal = 0;
  let taxAmount = 0;
  let totalQuantity = 0;
  for (const it of items) {
    const qty = Number(it.qty) || 0;
    const freeQty = Number(it.freeQty) || 0;
    const price = Number(it.purchasePrice) || 0;
    const tax = Number(it.tax) || 0;
    const lineSub = qty * price;
    subtotal += lineSub;
    taxAmount += (lineSub * tax) / 100;
    totalQuantity += qty + freeQty;
  }
  const round2 = (n: number) => Math.round(n * 100) / 100;
  return {
    subtotal: round2(subtotal),
    taxAmount: round2(taxAmount),
    grandTotal: round2(subtotal + taxAmount),
    totalQuantity,
  };
}

/** Compute one line's total: qty * purchasePrice + tax. */
export function computeLineTotal(qty: number, price: number, tax: number): number {
  const sub = (Number(qty) || 0) * (Number(price) || 0);
  const taxAmt = (sub * (Number(tax) || 0)) / 100;
  return Math.round((sub + taxAmt) * 100) / 100;
}
