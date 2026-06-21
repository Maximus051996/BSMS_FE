/**
 * Client-side xlsx download helpers.
 *
 * Note: the legacy `writeXToSeedExcel` functions are now no-ops. Every
 * mutation already persists through the BE (which owns the xlsx files),
 * so there's nothing for the FE to push back to a "seed". Kept as no-op
 * shells so existing callers don't crash; they can be removed once every
 * consumer migrates to the new server-write pattern.
 */
import * as XLSX from 'xlsx';
import type { Category } from './categoriesService';
import { PRODUCT_HEADERS, type Product } from './productsService';
import { STOCK_HEADERS, type StockMovement } from './stockService';
import type { Bill } from './billingService';

const BILL_HEADERS = [
  'id', 'billNumber', 'date', 'customerName', 'customerMobile',
  'isWalkIn', 'priceTier', 'paymentMode', 'status',
  'subtotal', 'totalQuantity', 'totalDiscount', 'tax', 'grandTotal',
  'paidAmount', 'balance', 'itemsJson',
  'createdBy', 'createdAt', 'lastEditedAt', 'lastEditedBy',
  'cancelledAt', 'cancelledBy', 'cancelReason',
] as const;

/* ───────────────── CATEGORIES ───────────────── */

export async function downloadCategoriesAsExcel(items: Category[]): Promise<void> {
  const ws = XLSX.utils.json_to_sheet(items, {
    header: [
      'id', 'name', 'priority', 'isDeleted',
      'createdBy', 'createdAt', 'updatedBy', 'updatedAt',
      'deletedBy', 'deletedAt',
    ],
  });
  ws['!cols'] = [
    { wch: 12 }, { wch: 25 }, { wch: 12 }, { wch: 12 },
    { wch: 15 }, { wch: 20 }, { wch: 15 }, { wch: 20 },
    { wch: 15 }, { wch: 20 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Categories');
  const timestamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `categories_${timestamp}.xlsx`);
}

/** Legacy no-op. The BE writes categories.xlsx on every mutation. */
export async function writeCategoriestoSeedExcel(_items: Category[]): Promise<void> {
  /* no-op */
}

/* ───────────────── PRODUCTS ───────────────── */

export async function downloadProductsAsExcel(items: Product[]): Promise<void> {
  const ws = XLSX.utils.json_to_sheet(items, { header: [...PRODUCT_HEADERS] });
  ws['!cols'] = [
    { wch: 14 }, { wch: 28 }, { wch: 18 }, { wch: 10 },
    { wch: 14 }, { wch: 22 }, { wch: 14 }, { wch: 14 },
    { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 },
    { wch: 10 }, { wch: 15 }, { wch: 20 }, { wch: 15 },
    { wch: 20 }, { wch: 15 }, { wch: 20 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Products');
  const timestamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `products_${timestamp}.xlsx`);
}

export async function writeProductsToSeedExcel(_items: Product[]): Promise<void> {
  /* no-op */
}

/* ───────────────── STOCK MOVEMENTS ───────────────── */

export async function downloadStockMovementsAsExcel(items: StockMovement[]): Promise<void> {
  const ws = XLSX.utils.json_to_sheet(items, { header: [...STOCK_HEADERS] });
  ws['!cols'] = [
    { wch: 14 }, { wch: 22 }, { wch: 14 }, { wch: 28 },
    { wch: 8 }, { wch: 12 }, { wch: 14 }, { wch: 30 },
    { wch: 15 }, { wch: 22 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'StockMovements');
  const timestamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `stock-movements_${timestamp}.xlsx`);
}

export async function writeStockMovementsToSeedExcel(_items: StockMovement[]): Promise<void> {
  /* no-op */
}

/* ───────────────── BILLS ───────────────── */

function billsToRows(items: Bill[]) {
  return items.map((b) => ({
    id: b.id,
    billNumber: b.billNumber,
    date: b.date,
    customerName: b.customerName,
    customerMobile: b.customerMobile,
    isWalkIn: b.isWalkIn,
    priceTier: b.priceTier,
    paymentMode: b.paymentMode,
    status: b.status,
    subtotal: b.subtotal,
    totalQuantity: b.totalQuantity,
    totalDiscount: b.totalDiscount,
    tax: b.tax,
    grandTotal: b.grandTotal,
    paidAmount: b.paidAmount,
    balance: b.balance,
    itemsJson: JSON.stringify(b.items),
    createdBy: b.createdBy,
    createdAt: b.createdAt,
    lastEditedAt: b.lastEditedAt,
    lastEditedBy: b.lastEditedBy,
    cancelledAt: b.cancelledAt,
    cancelledBy: b.cancelledBy,
    cancelReason: b.cancelReason,
  }));
}

export async function downloadBillsAsExcel(items: Bill[]): Promise<void> {
  const ws = XLSX.utils.json_to_sheet(billsToRows(items), { header: [...BILL_HEADERS] });
  ws['!cols'] = [
    { wch: 16 }, { wch: 22 }, { wch: 22 }, { wch: 22 }, { wch: 14 },
    { wch: 8 }, { wch: 12 }, { wch: 12 }, { wch: 12 },
    { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 10 }, { wch: 14 },
    { wch: 12 }, { wch: 10 }, { wch: 60 },
    { wch: 15 }, { wch: 22 }, { wch: 22 }, { wch: 15 },
    { wch: 22 }, { wch: 15 }, { wch: 30 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Bills');
  const timestamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `bills_${timestamp}.xlsx`);
}

export async function writeBillsToSeedExcel(_items: Bill[]): Promise<void> {
  /* no-op */
}
