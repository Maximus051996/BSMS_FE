/**
 * Stock movements service — server-only.
 *
 * No localStorage cache. The history is read straight from the BE; writes
 * go through /api/stock with the BE recomputing balances atomically.
 */
import type { Product } from './productsService';
import {
  apiRequest,
  fetchPage,
  type Page,
  type PageQueryParams,
} from './apiClient';

export type MovementType = 'IN' | 'OUT';

export interface StockMovement {
  id: string;
  date: string;
  productId: string;
  productName: string;
  type: MovementType;
  quantity: number;
  balanceAfter: number;
  note: string;
  createdBy: string;
  createdAt: string;
}

export const STOCK_HEADERS = [
  'id', 'date', 'productId', 'productName',
  'type', 'quantity', 'balanceAfter', 'note',
  'createdBy', 'createdAt',
] as const;

/* ─────────────────────── Reads ─────────────────────── */

export interface StockPageQuery extends PageQueryParams {
  productId?: string;
  type?: MovementType;
}

export async function fetchStockPage(
  query: StockPageQuery = {}
): Promise<Page<StockMovement>> {
  return fetchPage<StockMovement>('/api/stock', query);
}

/** Read-all helper for legacy screens that haven't migrated to pagination.
 *  Capped at 500 rows by the BE — fine for product-detail summaries. */
export async function fetchAllStockMovements(): Promise<StockMovement[]> {
  const page = await fetchStockPage({ page: 1, limit: 500 });
  return page.items;
}

/** Backwards-compat alias. */
export async function loadStockMovements(): Promise<StockMovement[]> {
  return fetchAllStockMovements();
}

/** @deprecated No-op. BE owns persistence. */
export function saveStockMovements(_items: StockMovement[]): void {
  /* no-op */
}

/* ─────────────────────── Writes ─────────────────────── */

export interface StockMovementInput {
  productId: string;
  type: MovementType;
  quantity: number;
  note?: string;
}

export async function createStockMovementOnServer(
  input: StockMovementInput
): Promise<StockMovement> {
  const res = await apiRequest<{ item: StockMovement }>('/api/stock', {
    method: 'POST',
    json: input,
  });
  return res.item;
}

/* ─────────────────────── Utilities ─────────────────────── */

/** Compute the available quantity for a product given its current movements. */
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

/** Group movements by date (YYYY-MM-DD), newest day first. */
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
