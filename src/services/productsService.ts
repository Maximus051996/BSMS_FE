import * as XLSX from 'xlsx';
import { apiUrl } from './apiClient';

export interface Product {
  id: string;
  name: string;
  barcode: string;
  mrp: number;
  categoryId: string;
  categoryName: string; // denormalized for display
  beginningQuantity: number;
  lowQuantityAlert: number;
  retailPercentage: number;
  shopPercentage: number;
  wholesalePercentage: number;
  customPercentage: number;
  isDeleted: boolean;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
  deletedBy: string;
  deletedAt: string;
}

const STORAGE_KEY = 'bsms_products_v1';
const SEED_URL = '/data/products.xlsx';

export const PRODUCT_HEADERS = [
  'id',
  'name',
  'barcode',
  'mrp',
  'categoryId',
  'categoryName',
  'beginningQuantity',
  'lowQuantityAlert',
  'retailPercentage',
  'shopPercentage',
  'wholesalePercentage',
  'customPercentage',
  'isDeleted',
  'createdBy',
  'createdAt',
  'updatedBy',
  'updatedAt',
  'deletedBy',
  'deletedAt',
] as const;

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  const n = Number(String(value ?? '').trim());
  return Number.isFinite(n) ? n : fallback;
}

function normalize(row: Record<string, unknown>, index: number): Product {
  const isDeletedRaw = row.isDeleted;
  const isDeleted =
    typeof isDeletedRaw === 'boolean'
      ? isDeletedRaw
      : String(isDeletedRaw ?? '').toLowerCase() === 'true';

  return {
    id: String(row.id ?? `prd_${Date.now()}_${index}`),
    name: String(row.name ?? '').trim(),
    barcode: String(row.barcode ?? '').trim(),
    mrp: toNumber(row.mrp, 0),
    categoryId: String(row.categoryId ?? ''),
    categoryName: String(row.categoryName ?? ''),
    beginningQuantity: toNumber(row.beginningQuantity, 0),
    lowQuantityAlert: toNumber(row.lowQuantityAlert, 0),
    retailPercentage: toNumber(row.retailPercentage, 0),
    shopPercentage: toNumber(row.shopPercentage, 0),
    wholesalePercentage: toNumber(row.wholesalePercentage, 0),
    customPercentage: toNumber(row.customPercentage, 0),
    isDeleted,
    createdBy: String(row.createdBy ?? 'system'),
    createdAt: String(row.createdAt ?? new Date().toISOString()),
    updatedBy: String(row.updatedBy ?? 'system'),
    updatedAt: String(row.updatedAt ?? new Date().toISOString()),
    deletedBy: String(row.deletedBy ?? ''),
    deletedAt: String(row.deletedAt ?? ''),
  };
}

function readStorage(): Product[] | null {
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

function writeStorage(items: Product[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

/** Load products: localStorage first, falling back to seed xlsx. */
export async function loadProducts(): Promise<Product[]> {
  const cached = readStorage();
  if (cached) return cached;

  try {
    const res = await fetch(apiUrl(SEED_URL));
    if (!res.ok) {
      // Seed file may not exist yet; start empty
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

export function saveProducts(items: Product[]): void {
  writeStorage(items);
}

/* ===== Excel import parsing ===== */

/** Lowercase keys + trim string values so spreadsheet headers match regardless of case. */
function canonicalRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    out[String(k).trim().toLowerCase()] = typeof v === 'string' ? v.trim() : v;
  }
  return out;
}

/** Pull a value from the row by trying several possible header aliases. */
function pick(row: Record<string, unknown>, ...keys: string[]): unknown {
  for (const k of keys) {
    const v = row[k.toLowerCase()];
    if (v !== undefined && v !== '') return v;
  }
  return '';
}

export interface ParsedImportRow {
  rowNumber: number;
  status: 'new' | 'duplicate' | 'exists' | 'invalid';
  reason?: string;
  /** Fully built product (only populated when status is 'new'). */
  product?: Product;
  name: string;
  barcode: string;
  categoryName: string;
  mrp: number;
}

export interface ParseImportOptions {
  existing: Product[];
  categories: { id: string; name: string; isDeleted: boolean }[];
  actor: string;
}

/**
 * Parse rows pulled from a workbook into ParsedImportRow records.
 *  - Headers are matched case-insensitively with common aliases.
 *  - Category may be specified by id OR name.
 *  - "exists" matches by (name + categoryId) since barcode is optional.
 */
export function parseImportRows(
  rawRows: Record<string, unknown>[],
  opts: ParseImportOptions
): ParsedImportRow[] {
  const { existing, categories, actor } = opts;
  const now = new Date().toISOString();

  const activeCategoryByName = new Map<string, { id: string; name: string }>();
  const categoryById = new Map<string, { id: string; name: string }>();
  for (const c of categories) {
    if (!c.isDeleted) {
      activeCategoryByName.set(c.name.trim().toUpperCase(), { id: c.id, name: c.name });
    }
    categoryById.set(c.id, { id: c.id, name: c.name });
  }

  const existingKey = new Set(
    existing.map((p) => `${p.name.trim().toUpperCase()}__${p.categoryId}`)
  );

  const seenInFile = new Set<string>();

  return rawRows.map((raw, idx): ParsedImportRow => {
    const rowNumber = idx + 2; // +2 = header row + 1-based
    const row = canonicalRow(raw);

    const name = String(
      pick(row, 'name', 'product', 'productname', 'product name') ?? ''
    ).trim();
    const barcode = String(pick(row, 'barcode', 'code', 'sku') ?? '').trim();
    const mrp = toNumber(pick(row, 'mrp', 'price'), 0);
    const beginningQuantity = toNumber(
      pick(row, 'beginningquantity', 'beginning', 'qty', 'quantity', 'stock'),
      0
    );
    const lowQuantityAlert = toNumber(
      pick(row, 'lowquantityalert', 'lowalert', 'lowstock', 'minstock'),
      0
    );
    const retailPercentage = toNumber(
      pick(row, 'retailpercentage', 'retail', 'retail%'),
      0
    );
    const shopPercentage = toNumber(pick(row, 'shoppercentage', 'shop', 'shop%'), 0);
    const wholesalePercentage = toNumber(
      pick(row, 'wholesalepercentage', 'wholesale', 'wholesale%'),
      0
    );
    const customPercentage = toNumber(
      pick(row, 'custompercentage', 'custom', 'custom%'),
      0
    );

    const categoryIdRaw = String(pick(row, 'categoryid', 'category id') ?? '').trim();
    const categoryNameRaw = String(
      pick(row, 'categoryname', 'category', 'category name', 'brand') ?? ''
    ).trim();

    let resolvedCategory: { id: string; name: string } | undefined;
    if (categoryIdRaw) resolvedCategory = categoryById.get(categoryIdRaw);
    if (!resolvedCategory && categoryNameRaw) {
      resolvedCategory = activeCategoryByName.get(categoryNameRaw.toUpperCase());
    }

    if (!name) {
      return {
        rowNumber,
        status: 'invalid',
        reason: 'Missing name',
        name,
        barcode,
        categoryName: categoryNameRaw,
        mrp,
      };
    }

    if (!resolvedCategory) {
      return {
        rowNumber,
        status: 'invalid',
        reason:
          categoryNameRaw || categoryIdRaw
            ? `Category "${categoryNameRaw || categoryIdRaw}" not found`
            : 'Missing category',
        name,
        barcode,
        categoryName: categoryNameRaw,
        mrp,
      };
    }

    if (mrp < 0 || beginningQuantity < 0 || lowQuantityAlert < 0) {
      return {
        rowNumber,
        status: 'invalid',
        reason: 'Negative numeric value',
        name,
        barcode,
        categoryName: resolvedCategory.name,
        mrp,
      };
    }

    const key = `${name.toUpperCase()}__${resolvedCategory.id}`;

    if (existingKey.has(key)) {
      return {
        rowNumber,
        status: 'exists',
        name,
        barcode,
        categoryName: resolvedCategory.name,
        mrp,
      };
    }

    if (seenInFile.has(key)) {
      return {
        rowNumber,
        status: 'duplicate',
        name,
        barcode,
        categoryName: resolvedCategory.name,
        mrp,
      };
    }
    seenInFile.add(key);

    const product: Product = {
      id: `prd_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      barcode,
      mrp,
      categoryId: resolvedCategory.id,
      categoryName: resolvedCategory.name,
      beginningQuantity,
      lowQuantityAlert,
      retailPercentage,
      shopPercentage,
      wholesalePercentage,
      customPercentage,
      isDeleted: false,
      createdBy: actor,
      createdAt: now,
      updatedBy: actor,
      updatedAt: now,
      deletedBy: '',
      deletedAt: '',
    };

    return {
      rowNumber,
      status: 'new',
      name,
      barcode,
      categoryName: resolvedCategory.name,
      mrp,
      product,
    };
  });
}

/** Read a File object → array of raw row objects from the first sheet. */
export async function readWorkbookRows(
  file: File
): Promise<Record<string, unknown>[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];
  const sheet = wb.Sheets[sheetName];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
}

/** Build a sample import template the user can download. */
export function buildImportTemplate(): Blob {
  const sample = [
    {
      name: 'Sample Product',
      barcode: '8901030000001',
      categoryName: 'LAKME',
      mrp: 199.0,
      beginningQuantity: 10,
      lowQuantityAlert: 2,
      retailPercentage: 0,
      shopPercentage: 0,
      wholesalePercentage: 0,
      customPercentage: 0,
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sample, {
    header: [
      'name',
      'barcode',
      'categoryName',
      'mrp',
      'beginningQuantity',
      'lowQuantityAlert',
      'retailPercentage',
      'shopPercentage',
      'wholesalePercentage',
      'customPercentage',
    ],
  });
  ws['!cols'] = [
    { wch: 28 },
    { wch: 18 },
    { wch: 20 },
    { wch: 10 },
    { wch: 16 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Products');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
