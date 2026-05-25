import * as XLSX from 'xlsx';
import { apiUrl } from './apiClient';

export type PriceTier = 'retail' | 'shop' | 'wholesale' | 'custom';
export type PaymentMode = 'CASH' | 'UPI' | 'MIXED';
export type BillStatus = 'COMPLETED' | 'CANCELLED' | 'RETURNED';

export interface BillLineItem {
  productId: string;
  productName: string;
  barcode: string;
  mrp: number;          // locked, comes from master
  percentage: number;   // editable
  quantity: number;     // editable
  // computed (stored for audit / no recompute on read):
  discountAmount: number;
  finalPrice: number;
  lineTotal: number;
}

export interface Bill {
  id: string;
  billNumber: string;
  date: string; // ISO timestamp
  customerName: string;
  customerMobile: string;
  isWalkIn: boolean;
  priceTier: PriceTier;
  paymentMode: PaymentMode;
  status: BillStatus;
  items: BillLineItem[];
  subtotal: number;       // sum of (mrp * qty)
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

const STORAGE_KEY = 'bsms_bills_v2';
const COUNTER_KEY = 'bsms_bill_counter_v1';
const SEED_URL = '/data/bills.xlsx';
const LEGACY_KEY = 'bsms_bills_v1';

// One-time cleanup of legacy storage to avoid normalize errors with old shape
try {
  if (typeof localStorage !== 'undefined' && localStorage.getItem(LEGACY_KEY)) {
    localStorage.removeItem(LEGACY_KEY);
  }
} catch {
  /* ignore */
}

export const BILL_HEADERS = [
  'id',
  'billNumber',
  'date',
  'customerName',
  'customerMobile',
  'isWalkIn',
  'priceTier',
  'paymentMode',
  'status',
  'subtotal',
  'totalQuantity',
  'totalDiscount',
  'tax',
  'grandTotal',
  'paidAmount',
  'balance',
  'itemsJson',
  'createdBy',
  'createdAt',
  'lastEditedAt',
  'lastEditedBy',
  'cancelledAt',
  'cancelledBy',
  'cancelReason',
] as const;

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  const n = Number(String(value ?? '').trim());
  return Number.isFinite(n) ? n : fallback;
}

function toBool(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  return String(value ?? '').toLowerCase() === 'true';
}

function normalize(row: Record<string, unknown>, index: number): Bill {
  let items: BillLineItem[] = [];
  try {
    const raw = row.itemsJson;
    if (typeof raw === 'string' && raw.trim()) {
      items = JSON.parse(raw);
    } else if (Array.isArray(row.items)) {
      items = row.items as BillLineItem[];
    }
  } catch {
    items = [];
  }

  const tierRaw = String(row.priceTier ?? 'retail').toLowerCase();
  const priceTier: PriceTier =
    tierRaw === 'shop' || tierRaw === 'wholesale' || tierRaw === 'custom'
      ? (tierRaw as PriceTier)
      : 'retail';

  const payRaw = String(row.paymentMode ?? 'CASH').toUpperCase();
  const paymentMode: PaymentMode =
    payRaw === 'UPI' || payRaw === 'MIXED'
      ? (payRaw as PaymentMode)
      : 'CASH';

  const statusRaw = String(row.status ?? 'COMPLETED').toUpperCase();
  const status: BillStatus =
    statusRaw === 'CANCELLED' || statusRaw === 'RETURNED'
      ? (statusRaw as BillStatus)
      : 'COMPLETED';

  const grandTotal = toNumber(row.grandTotal, 0);
  const paidAmount = toNumber(row.paidAmount, grandTotal);

  return {
    id: String(row.id ?? `bill_${Date.now()}_${index}`),
    billNumber: String(row.billNumber ?? `INV-${Date.now()}`),
    date: String(row.date ?? new Date().toISOString()),
    customerName: String(row.customerName ?? '').trim(),
    customerMobile: String(row.customerMobile ?? '').trim(),
    isWalkIn: toBool(row.isWalkIn),
    priceTier,
    paymentMode,
    status,
    items,
    subtotal: toNumber(row.subtotal, 0),
    totalQuantity: toNumber(row.totalQuantity, 0),
    totalDiscount: toNumber(row.totalDiscount, 0),
    tax: toNumber(row.tax, 0),
    grandTotal,
    paidAmount,
    balance: toNumber(row.balance, paidAmount - grandTotal),
    createdBy: String(row.createdBy ?? 'system'),
    createdAt: String(row.createdAt ?? new Date().toISOString()),
    lastEditedAt: String(row.lastEditedAt ?? ''),
    lastEditedBy: String(row.lastEditedBy ?? ''),
    cancelledAt: String(row.cancelledAt ?? ''),
    cancelledBy: String(row.cancelledBy ?? ''),
    cancelReason: String(row.cancelReason ?? ''),
  };
}

function readStorage(): Bill[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown[];
    if (!Array.isArray(parsed)) return null;
    return parsed.map((row, idx) => normalize(row as Record<string, unknown>, idx));
  } catch {
    return null;
  }
}

function writeStorage(items: Bill[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

export async function loadBills(): Promise<Bill[]> {
  const cached = readStorage();
  if (cached) return cached;

  try {
    const res = await fetch(apiUrl(SEED_URL));
    if (!res.ok) {
      writeStorage([]);
      return [];
    }
    const buf = await res.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const sheetName = wb.SheetNames[0];
    const sheet = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: '',
    });
    const items = rows.map((row, idx) => normalize(row, idx));
    writeStorage(items);
    return items;
  } catch {
    writeStorage([]);
    return [];
  }
}

export function saveBills(items: Bill[]): void {
  writeStorage(items);
}

/* ───────────── Calculation helpers ───────────── */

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

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/* ───────────── Bill numbering ───────────── */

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
  localStorage.setItem(
    COUNTER_KEY,
    JSON.stringify({ date: datePart, counter })
  );
  return `INV-${datePart}-${String(counter).padStart(4, '0')}`;
}

/* ───────────── Pricing tier helpers ───────────── */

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
    case 'shop':
      raw = product.shopPercentage;
      break;
    case 'wholesale':
      raw = product.wholesalePercentage;
      break;
    case 'custom':
      raw = product.customPercentage;
      break;
    case 'retail':
    default:
      raw = product.retailPercentage;
      break;
  }
  return Number.isFinite(raw) ? Number(raw) : 0;
}


/* ───────────── Server-side pagination ─────────────
   Use these for the Transactions / Reports screens once the backend is
   reachable. They return one page at a time so the browser never holds
   more than `limit` bills in memory.

   NOTE: loadBills() above remains the legacy localStorage-cached flow.
   Pages call fetchBillsPage() and ignore localStorage entirely. */

import {
  fetchPage,
  type Page,
  type PageQueryParams,
} from './apiClient';

export interface BillsPageQuery extends PageQueryParams {
  status?: 'COMPLETED' | 'CANCELLED' | 'RETURNED';
  paymentMode?: 'CASH' | 'UPI' | 'MIXED';
}

/**
 * GET /api/bills paginated.
 * Pass `from` / `to` as ISO strings, `q` for free-text, plus standard
 * page/limit/sort/order. Throws ApiError on any failure.
 */
export async function fetchBillsPage(
  query: BillsPageQuery = {}
): Promise<Page<Bill>> {
  const raw = await fetchPage<Record<string, unknown>>(
    '/api/bills',
    query
  );
  return {
    ...raw,
    items: raw.items.map((row, idx) => normalize(row, idx)),
  };
}
