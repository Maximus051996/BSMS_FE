/**
 * Categories service — server-only.
 *
 * No localStorage cache. Every read goes through the BE so the xlsx is the
 * single source of truth and stale data can never linger after a hard delete
 * or restore.
 */
import { apiRequest, ApiError } from './apiClient';

export type Priority = 'Low' | 'Medium' | 'High';

export interface Category {
  id: string;
  name: string;
  priority: Priority;
  isDeleted: boolean;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
  deletedBy: string;
  deletedAt: string;
}

const PRIORITIES: Priority[] = ['Low', 'Medium', 'High'];

/** Fetch all categories from the BE. The list is small enough to load in
 *  one shot — the page does its own filtering / pagination locally. */
export async function fetchCategoriesFromServer(): Promise<Category[]> {
  const res = await apiRequest<{ items: Category[] }>('/api/categories');
  return res.items;
}

/** Backwards-compatible alias used by older callers (e.g. SearchableSelect
 *  options on Products / StockHistory pages). Always hits the BE. */
export async function loadCategories(): Promise<Category[]> {
  return fetchCategoriesFromServer();
}

/** @deprecated No-op. The BE owns persistence; this exists only so older
 *  call sites that haven't migrated to direct fetchCategoriesFromServer
 *  refresh-after-write don't crash on undefined. Remove once all pages
 *  drop their save* calls. */
export function saveCategories(_items: Category[]): void {
  /* no-op */
}

export function defaultPriority(): Priority {
  return 'Medium';
}

export const PRIORITY_OPTIONS = PRIORITIES;

export async function createCategoryOnServer(input: {
  name: string;
  priority: Priority;
}): Promise<Category> {
  const res = await apiRequest<{ item: Category }>('/api/categories', {
    method: 'POST',
    json: input,
  });
  return res.item;
}

export async function updateCategoryOnServer(
  id: string,
  input: { name?: string; priority?: Priority }
): Promise<void> {
  await apiRequest<{ ok: true }>(`/api/categories/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    json: input,
  });
}

export async function toggleCategorySoftDeleteOnServer(id: string): Promise<void> {
  await apiRequest<{ ok: true }>(
    `/api/categories/${encodeURIComponent(id)}/soft-delete`,
    { method: 'POST' }
  );
}

export async function bulkCreateCategoriesOnServer(
  names: string[],
  priority: Priority
): Promise<void> {
  await apiRequest<{ count: number }>('/api/categories/bulk', {
    method: 'POST',
    json: { names, priority },
  });
}

export async function hardDeleteCategoriesOnServer(ids: string[]): Promise<number> {
  const res = await apiRequest<{ deleted: number }>('/api/categories/hard-delete', {
    method: 'POST',
    json: { ids },
  });
  return res.deleted;
}

/** One-shot xlsx blob for the export button (computed client-side from
 *  current data — does not hit the BE export endpoint). */
export async function exportCategoriesToXlsxAsync(items: Category[]): Promise<Blob> {
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.json_to_sheet(items, {
    header: [
      'id', 'name', 'priority', 'isDeleted',
      'createdBy', 'createdAt', 'updatedBy', 'updatedAt',
      'deletedBy', 'deletedAt',
    ],
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Categories');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export { ApiError };
