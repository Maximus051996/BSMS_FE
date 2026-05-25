import * as XLSX from 'xlsx';
import type { Category } from './categoriesService';
import { PRODUCT_HEADERS, type Product } from './productsService';
import { STOCK_HEADERS, type StockMovement } from './stockService';
import { apiUrl } from './apiClient';

/* ===== CATEGORIES ===== */

export async function downloadCategoriesAsExcel(items: Category[]): Promise<void> {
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

  ws['!cols'] = [
    { wch: 12 },
    { wch: 25 },
    { wch: 12 },
    { wch: 12 },
    { wch: 15 },
    { wch: 20 },
    { wch: 15 },
    { wch: 20 },
    { wch: 15 },
    { wch: 20 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Categories');
  const timestamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `categories_${timestamp}.xlsx`);
}

export async function writeCategoriestoSeedExcel(items: Category[]): Promise<void> {
  const response = await fetch(apiUrl('/api/categories/export'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(items),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || `Export failed: ${response.statusText}`);
  }
}

/* ===== PRODUCTS ===== */

export async function downloadProductsAsExcel(items: Product[]): Promise<void> {
  const ws = XLSX.utils.json_to_sheet(items, {
    header: [...PRODUCT_HEADERS],
  });

  ws['!cols'] = [
    { wch: 14 }, // id
    { wch: 28 }, // name
    { wch: 18 }, // barcode
    { wch: 10 }, // mrp
    { wch: 14 }, // categoryId
    { wch: 22 }, // categoryName
    { wch: 14 }, // beginningQuantity
    { wch: 14 }, // lowQuantityAlert
    { wch: 14 }, // retailPercentage
    { wch: 14 }, // shopPercentage
    { wch: 14 }, // wholesalePercentage
    { wch: 14 }, // customPercentage
    { wch: 10 }, // isDeleted
    { wch: 15 }, // createdBy
    { wch: 20 }, // createdAt
    { wch: 15 }, // updatedBy
    { wch: 20 }, // updatedAt
    { wch: 15 }, // deletedBy
    { wch: 20 }, // deletedAt
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Products');
  const timestamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `products_${timestamp}.xlsx`);
}

export async function writeProductsToSeedExcel(items: Product[]): Promise<void> {
  const response = await fetch(apiUrl('/api/products/export'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(items),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || `Export failed: ${response.statusText}`);
  }
}

/* ===== STOCK MOVEMENTS ===== */

export async function downloadStockMovementsAsExcel(items: StockMovement[]): Promise<void> {
  const ws = XLSX.utils.json_to_sheet(items, {
    header: [...STOCK_HEADERS],
  });

  ws['!cols'] = [
    { wch: 14 }, // id
    { wch: 22 }, // date
    { wch: 14 }, // productId
    { wch: 28 }, // productName
    { wch: 8 },  // type
    { wch: 12 }, // quantity
    { wch: 14 }, // balanceAfter
    { wch: 30 }, // note
    { wch: 15 }, // createdBy
    { wch: 22 }, // createdAt
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'StockMovements');
  const timestamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `stock-movements_${timestamp}.xlsx`);
}

export async function writeStockMovementsToSeedExcel(items: StockMovement[]): Promise<void> {
  const response = await fetch(apiUrl('/api/stock/export'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(items),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || `Export failed: ${response.statusText}`);
  }
}

/* ===== BILLS ===== */

import { BILL_HEADERS, type Bill } from './billingService';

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
  const ws = XLSX.utils.json_to_sheet(billsToRows(items), {
    header: [...BILL_HEADERS],
  });

  ws['!cols'] = [
    { wch: 16 }, // id
    { wch: 22 }, // billNumber
    { wch: 22 }, // date
    { wch: 22 }, // customerName
    { wch: 14 }, // customerMobile
    { wch: 8 },  // isWalkIn
    { wch: 12 }, // priceTier
    { wch: 12 }, // paymentMode
    { wch: 12 }, // status
    { wch: 12 }, // subtotal
    { wch: 12 }, // totalQuantity
    { wch: 14 }, // totalDiscount
    { wch: 10 }, // tax
    { wch: 14 }, // grandTotal
    { wch: 12 }, // paidAmount
    { wch: 10 }, // balance
    { wch: 60 }, // itemsJson
    { wch: 15 }, // createdBy
    { wch: 22 }, // createdAt
    { wch: 22 }, // lastEditedAt
    { wch: 15 }, // lastEditedBy
    { wch: 22 }, // cancelledAt
    { wch: 15 }, // cancelledBy
    { wch: 30 }, // cancelReason
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Bills');
  const timestamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `bills_${timestamp}.xlsx`);
}

export async function writeBillsToSeedExcel(items: Bill[]): Promise<void> {
  const response = await fetch(apiUrl('/api/bills/export'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(billsToRows(items)),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || `Export failed: ${response.statusText}`);
  }
}
