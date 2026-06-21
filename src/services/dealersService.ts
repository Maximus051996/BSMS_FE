/**
 * Dealers / Suppliers service.
 *
 * Pure HTTP client — every operation hits the BE so the xlsx file remains
 * the single source of truth. No localStorage caching here on purpose:
 * dealers are small in volume and we never want a stale cache to silently
 * block a duplicate-name check on the server.
 */
import {
  apiRequest,
  fetchPage,
  type Page,
  type PageQueryParams,
} from './apiClient';
import {
  fetchPurchasesPage,
  type Purchase,
} from './purchasesService';
import {
  fetchPaymentsPage,
  type Payment,
} from './paymentsService';

export interface Dealer {
  id: string;
  name: string;
  contactPerson: string;
  mobile: string;
  email: string;
  gstin: string;
  address: string;
  notes: string;
  isDeleted: boolean;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
  deletedBy: string;
  deletedAt: string;
}

export interface DealerInput {
  name: string;
  contactPerson?: string;
  mobile?: string;
  email?: string;
  gstin?: string;
  address?: string;
  notes?: string;
}

export interface DealersPageQuery extends PageQueryParams {
  includeDeleted?: boolean;
}

/** Paginated list. Use on the Dealers list page. */
export async function fetchDealersPage(
  query: DealersPageQuery = {}
): Promise<Page<Dealer>> {
  return fetchPage<Dealer>('/api/dealers', query);
}

/** Lightweight active-only list for dropdowns (no pagination). */
export async function fetchActiveDealers(): Promise<Dealer[]> {
  const res = await apiRequest<{ items: Dealer[] }>('/api/dealers/all');
  return res.items;
}

export async function createDealer(input: DealerInput): Promise<Dealer> {
  const res = await apiRequest<{ item: Dealer }>('/api/dealers', {
    method: 'POST',
    json: input,
  });
  return res.item;
}

export async function updateDealer(
  id: string,
  input: Partial<DealerInput>
): Promise<void> {
  await apiRequest<{ ok: true }>(`/api/dealers/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    json: input,
  });
}

/** Toggle soft-delete state. BE flips it both ways. */
export async function toggleDealerSoftDelete(id: string): Promise<void> {
  await apiRequest<{ ok: true }>(
    `/api/dealers/${encodeURIComponent(id)}/soft-delete`,
    { method: 'POST' }
  );
}

/** Superadmin only — permanent delete. */
export async function hardDeleteDealers(ids: string[]): Promise<number> {
  const res = await apiRequest<{ deleted: number }>('/api/dealers/hard-delete', {
    method: 'POST',
    json: { ids },
  });
  return res.deleted;
}

/* ------------------------------------------------------------------ */
/* Detail-view helpers                                                 */
/* ------------------------------------------------------------------ */

/**
 * All purchases recorded against a dealer, newest-first.
 *
 * Implemented as a thin wrapper over the paginated /api/purchases
 * endpoint with `dealerId` filter set, so we don't need a dedicated
 * BE route. We loop through pages until exhausted; in practice a
 * single dealer's purchases easily fit in 1-2 pages.
 */
export async function fetchDealerPurchases(id: string): Promise<Purchase[]> {
  const all: Purchase[] = [];
  let page = 1;
  // Hard cap so a runaway server response can't loop forever.
  for (let i = 0; i < 50; i++) {
    const res = await fetchPurchasesPage({
      dealerId: id,
      page,
      limit: 100,
      includeDeleted: false,
    });
    all.push(...res.items);
    if (page >= (res.totalPages ?? 1) || res.items.length === 0) break;
    page++;
  }
  return all;
}

/**
 * All OUT-payments made to a dealer, newest-first. Same wrapper-style
 * approach as fetchDealerPurchases.
 */
export async function fetchDealerPayments(id: string): Promise<Payment[]> {
  const all: Payment[] = [];
  let page = 1;
  for (let i = 0; i < 50; i++) {
    const res = await fetchPaymentsPage({
      partyType: 'DEALER',
      partyId: id,
      page,
      limit: 100,
    });
    all.push(...res.items);
    if (page >= (res.totalPages ?? 1) || res.items.length === 0) break;
    page++;
  }
  return all;
}
