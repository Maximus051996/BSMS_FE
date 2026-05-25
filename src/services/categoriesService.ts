import * as XLSX from 'xlsx';
import { apiUrl } from './apiClient';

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

const STORAGE_KEY = 'bsms_categories_v3';
const SEED_URL = '/data/categories.xlsx';
const PRIORITIES: Priority[] = ['Low', 'Medium', 'High'];

function normalizePriority(value: unknown): Priority {
  const s = String(value ?? '').trim().toLowerCase();
  if (s === 'high') return 'High';
  if (s === 'low') return 'Low';
  return 'Medium';
}

/** Coerce a raw spreadsheet/JSON row into a typed Category. */
function normalize(row: Record<string, unknown>, index: number): Category {
  const isDeletedRaw = row.isDeleted;
  const isDeleted =
    typeof isDeletedRaw === 'boolean'
      ? isDeletedRaw
      : String(isDeletedRaw ?? '').toLowerCase() === 'true';

  return {
    id: String(row.id ?? `cat_${Date.now()}_${index}`),
    name: String(row.name ?? '').trim(),
    priority: normalizePriority(row.priority),
    isDeleted,
    createdBy: String(row.createdBy ?? 'system'),
    createdAt: String(row.createdAt ?? new Date().toISOString()),
    updatedBy: String(row.updatedBy ?? 'system'),
    updatedAt: String(row.updatedAt ?? new Date().toISOString()),
    deletedBy: String(row.deletedBy ?? ''),
    deletedAt: String(row.deletedAt ?? ''),
  };
}

function readStorage(): Category[] | null {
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

function writeStorage(items: Category[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

/** Load categories: localStorage first, falling back to the seed xlsx. */
export async function loadCategories(): Promise<Category[]> {
  const cached = readStorage();
  if (cached) return cached;

  const res = await fetch(apiUrl(SEED_URL));
  if (!res.ok) {
    throw new Error(`Failed to load seed (${res.status})`);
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
}

/** Persist categories to localStorage. */
export function saveCategories(items: Category[]): void {
  writeStorage(items);
}

/** Pick a sensible default priority. */
export function defaultPriority(): Priority {
  return 'Medium';
}

export const PRIORITY_OPTIONS = PRIORITIES;

/** Convert categories to a downloadable xlsx blob URL. */
export function exportCategoriesToXlsx(items: Category[]): Blob {
  const ws = XLSX.utils.json_to_sheet(items, {
    header: [
      'id',
      'name',
      'priority',
      'isDeleted',
      'createdBy',
      'createdAt',
      'updatedBy',
      'updatedAt',
      'deletedBy',
      'deletedAt',
    ],
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Categories');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
