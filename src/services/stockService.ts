import * as XLSX from 'xlsx';
import type { Product } from './productsService';
import { apiUrl } from './apiClient';

export type MovementType = 'IN' | 'OUT';

export interface StockMovement {
  id: string;
  date: string; // ISO timestamp
  productId: string;
  productName: string; // denormalized for display
  type: MovementType;
  quantity: number;
  balanceAfter: number;
  note: string;
  createdBy: string;
  createdAt: string;
}

const STORAGE_KEY = 'bsms_stock_movements_v1';
const SEED_URL = '/data/stock-movements.xlsx';

export const STOCK_HEADERS = [
  'id',
  'date',
  'productId',
  'productName',
  'type',
  'quantity',
  'balanceAfter',
  'note',
  'createdBy',
  'createdAt',
] as const;

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  const n = Number(String(value ?? '').trim());
  return Number.isFinite(n) ? n : fallback;
}

function normalize(row: Record<string, unknown>, index: number): StockMovement {
  const typeRaw = String(row.type ?? '').trim().toUpperCase();
  const type: MovementType = typeRaw === 'OUT' ? 'OUT' : 'IN';

  return {
    id: String(row.id ?? `mov_${Date.now()}_${index}`),
    date: String(row.date ?? new Date().toISOString()),
    productId: String(row.productId ?? ''),
    productName: String(row.productName ?? ''),
    type,
    quantity: toNumber(row.quantity, 0),
    balanceAfter: toNumber(row.balanceAfter, 0),
    note: String(row.note ?? ''),
    createdBy: String(row.createdBy ?? 'system'),
    createdAt: String(row.createdAt ?? new Date().toISOString()),
  };
}

function readStorage(): StockMovement[] | null {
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

function writeStorage(items: StockMovement[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

export async function loadStockMovements(): Promise<StockMovement[]> {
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

export function saveStockMovements(items: StockMovement[]): void {
  writeStorage(items);
}

/**
 * Compute available quantity for a product:
 *   beginning + total IN - total OUT
 */
export function computeAvailableQuantity(
  product: Product,
  movements: StockMovement[]
): number {
  let totalIn = 0;
  let totalOut = 0;
  for (const m of movements) {
    if (m.productId !== product.id) continue;
    if (m.type === 'IN') totalIn += m.quantity;
    else totalOut += m.quantity;
  }
  return product.beginningQuantity + totalIn - totalOut;
}

/**
 * Group movements by date (YYYY-MM-DD) for day-wise tracking.
 * Returns a sorted array (newest day first).
 */
export function groupMovementsByDay(
  movements: StockMovement[]
): Array<{ day: string; items: StockMovement[] }> {
  const map = new Map<string, StockMovement[]>();
  for (const m of movements) {
    const day = (m.date || '').slice(0, 10);
    if (!map.has(day)) map.set(day, []);
    map.get(day)!.push(m);
  }
  return Array.from(map.entries())
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([day, items]) => ({
      day,
      items: items.sort((a, b) => (a.date < b.date ? 1 : -1)),
    }));
}


/* ───────────── Server-side pagination ─────────────
   Mirrors fetchBillsPage in billingService.ts — paginated, normalized,
   and throws ApiError on failure. */

import {
  fetchPage,
  type Page,
  type PageQueryParams,
} from './apiClient';

export interface StockPageQuery extends PageQueryParams {
  productId?: string;
  type?: MovementType;
}

export async function fetchStockPage(
  query: StockPageQuery = {}
): Promise<Page<StockMovement>> {
  const raw = await fetchPage<Record<string, unknown>>(
    '/api/stock',
    query
  );
  return {
    ...raw,
    items: raw.items.map((row, idx) => normalize(row, idx)),
  };
}
