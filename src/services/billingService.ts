/**
 * Billing service — server-only.
 *
 * No localStorage cache. Bills are created and listed against the BE.
 * The xlsx file is the single source of truth.
 */
import {
  apiRequest,
  fetchPage,
  type Page,
  type PageQueryParams,
} from './apiClient';

export type PriceTier = 'retail' | 'shop' | 'wholesale' | 'custom';
export type PaymentMode = 'CASH' | 'UPI' | 'MIXED';
export type BillStatus = 'COMPLETED' | 'CANCELLED' | 'RETURNED';

export interface BillLineItem {
  productId: string;
  productName: string;
  barcode: string;
  mrp: number;
  percentage: number;
  quantity: number;
  discountAmount: number;
  finalPrice: number;
  lineTotal: number;
}

export interface Bill {
  id: string;
  billNumber: string;
  date: string;
  /** Foreign key to the Customer record. Empty for walk-in bills. */
  customerId: string;
  customerName: string;
  customerMobile: string;
  isWalkIn: boolean;
  priceTier: PriceTier;
  paymentMode: PaymentMode;
  status: BillStatus;
  items: BillLineItem[];
  subtotal: number;
  totalQuantity: number;
  totalDiscount: number;
  tax: number;
  grandTotal: number;
  paidAmount: number;
  balance: number;
  createdBy: string;
  createdAt: string;
  lastEditedAt: string;
  lastEditedBy: string;
  cancelledAt: string;
  cancelledBy: string;
  cancelReason: string;
}

const COUNTER_KEY = 'bsms_bill_counter_v1';

/* ─────────────── Reads ─────────────── */

/** Hits the BE; no localStorage. Returns at most 500 rows for legacy screens. */
export async function loadBills(): Promise<Bill[]> {
  const page = await fetchBillsPage({ page: 1, limit: 500 });
  return page.items;
}

/** @deprecated No-op. BE owns persistence. */
export function saveBills(_items: Bill[]): void {
  /* no-op */
}

export interface BillsPageQuery extends PageQueryParams {
  status?: BillStatus;
  paymentMode?: PaymentMode;
  /** Inclusive lower bound for grandTotal (₹). */
  minAmount?: number;
  /** Inclusive upper bound for grandTotal (₹). */
  maxAmount?: number;
}

export async function fetchBillsPage(
  query: BillsPageQuery = {}
): Promise<Page<Bill>> {
  return fetchPage<Bill>('/api/bills', query);
}

/* ─────────────── Writes ─────────────── */

export interface BillCreateInput {
  billNumber: string;
  date: string;
  customerName: string;
  customerMobile: string;
  isWalkIn: boolean;
  priceTier: PriceTier;
  paymentMode: PaymentMode;
  status?: BillStatus;
  items: BillLineItem[];
  subtotal: number;
  totalQuantity: number;
  totalDiscount: number;
  tax: number;
  grandTotal: number;
  paidAmount: number;
  balance: number;
}

export async function createBillOnServer(input: BillCreateInput): Promise<Bill> {
  const res = await apiRequest<{ item: Bill }>('/api/bills', {
    method: 'POST',
    json: input,
  });
  return res.item;
}

export async function updateBillOnServer(
  id: string,
  input: BillCreateInput
): Promise<Bill> {
  const res = await apiRequest<{ item: Bill }>(
    `/api/bills/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      json: input,
    }
  );
  return res.item;
}

export async function cancelBillOnServer(id: string, reason: string): Promise<void> {
  await apiRequest<{ ok: true }>(
    `/api/bills/${encodeURIComponent(id)}/cancel`,
    {
      method: 'POST',
      json: { reason },
    }
  );
}

export async function hardDeleteBillsOnServer(ids: string[]): Promise<number> {
  const res = await apiRequest<{ deleted: number }>('/api/bills/hard-delete', {
    method: 'POST',
    json: { ids },
  });
  return res.deleted;
}

/* ─────────────── Calculation helpers (pure, no I/O) ─────────────── */

export function computeLine(
  mrp: number,
  percentage: number,
  quantity: number
): { discountAmount: number; finalPrice: number; lineTotal: number } {
  const safeMrp = Number.isFinite(mrp) ? mrp : 0;
  const safePct = Number.isFinite(percentage) ? percentage : 0;
  const safeQty = Number.isFinite(quantity) ? quantity : 0;

  const discountAmount = (safeMrp * safePct) / 100;
  const finalPrice = safeMrp - discountAmount;
  const lineTotal = finalPrice * safeQty;
  return {
    discountAmount: round2(discountAmount),
    finalPrice: round2(finalPrice),
    lineTotal: round2(lineTotal),
  };
}

export function computeBillTotals(items: BillLineItem[]): {
  subtotal: number;
  totalQuantity: number;
  totalDiscount: number;
  grandTotal: number;
} {
  let subtotal = 0;
  let totalQuantity = 0;
  let totalDiscount = 0;
  let grandTotal = 0;
  for (const it of items) {
    subtotal += it.mrp * it.quantity;
    totalQuantity += it.quantity;
    totalDiscount += it.discountAmount * it.quantity;
    grandTotal += it.lineTotal;
  }
  return {
    subtotal: round2(subtotal),
    totalQuantity,
    totalDiscount: round2(totalDiscount),
    grandTotal: round2(grandTotal),
  };
}

/* ─────────────── Outstanding helpers ─────────────── */

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Compute outstanding for a bill.
 *
 * The bill row carries `paidAmount` and `balance` from before the cash-flow
 * feature shipped — `balance = paidAmount - grandTotal` (positive = change
 * given back, negative = customer still owes us). For the new outstanding
 * concept we want a clamp-to-zero number that means "still owed".
 */
export function billOutstanding(bill: Pick<Bill, 'grandTotal' | 'paidAmount' | 'status'>): number {
  if (bill.status === 'CANCELLED') return 0;
  const owed = bill.grandTotal - bill.paidAmount;
  return owed > 0 ? Math.round(owed * 100) / 100 : 0;
}

/** Convenience flag used by the Transactions table to badge unpaid bills. */
export function isBillFullyPaid(
  bill: Pick<Bill, 'grandTotal' | 'paidAmount' | 'status'>
): boolean {
  return billOutstanding(bill) <= 0;
}

/* ─────────────── Bill numbering (counter is local — daily reset) ─────────────── */

/**
 * Generate the next bill number for today. The counter is per-browser; if
 * two cashiers happen to issue the same number the BE rejects the second
 * with 409 and the FE retries with the next value. That's fine for the
 * single-shop scale we target.
 */
export function nextBillNumber(): string {
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  const datePart = `${yyyy}${mm}${dd}`;

  let counter = 1;
  try {
    const raw = localStorage.getItem(COUNTER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { date: string; counter: number };
      if (parsed.date === datePart) counter = parsed.counter + 1;
    }
  } catch {
    counter = 1;
  }
  // The counter persists in localStorage by design — it's not data, it's
  // a sequence number. Without it, two bills issued in the same day from
  // the same browser would collide.
  localStorage.setItem(
    COUNTER_KEY,
    JSON.stringify({ date: datePart, counter })
  );
  return `INV-${datePart}-${String(counter).padStart(4, '0')}`;
}

/* ─────────────── Constants for the UI ─────────────── */

export const PRICE_TIERS: { value: PriceTier; label: string }[] = [
  { value: 'retail', label: 'Retail' },
  { value: 'shop', label: 'Shop' },
  { value: 'wholesale', label: 'Wholesale' },
  { value: 'custom', label: 'Custom' },
];

export const PAYMENT_MODES: { value: PaymentMode; label: string }[] = [
  { value: 'CASH', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'MIXED', label: 'Mixed' },
];

export function getTierPercentage(
  product: {
    retailPercentage: number;
    shopPercentage: number;
    wholesalePercentage: number;
    customPercentage: number;
  },
  tier: PriceTier
): number {
  let raw: number;
  switch (tier) {
    case 'shop': raw = product.shopPercentage; break;
    case 'wholesale': raw = product.wholesalePercentage; break;
    case 'custom': raw = product.customPercentage; break;
    case 'retail':
    default: raw = product.retailPercentage; break;
  }
  return Number.isFinite(raw) ? Number(raw) : 0;
}
