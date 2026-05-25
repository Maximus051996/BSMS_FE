/* ===========================================
   Reports Service
   - Pure data-aggregation helpers (no React)
   - Builds analytics datasets from bills + products + stock movements
   =========================================== */

import type { Bill } from './billingService';
import type { Product } from './productsService';
import type { StockMovement } from './stockService';
import { computeAvailableQuantity } from './stockService';

export type DatePreset =
  | 'TODAY'
  | 'YESTERDAY'
  | 'THIS_MONTH'
  | 'LAST_QUARTER'
  | 'LAST_6_MONTHS'
  | 'CUSTOM'
  | 'ALL';

export interface DateRange {
  from: number | null;
  to: number | null;
}

export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function endOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

export function rangeForPreset(
  preset: DatePreset,
  customFrom?: string,
  customTo?: string
): DateRange {
  const today = new Date();
  switch (preset) {
    case 'TODAY':
      return {
        from: startOfDay(today).getTime(),
        to: endOfDay(today).getTime(),
      };
    case 'YESTERDAY': {
      const y = new Date(today);
      y.setDate(today.getDate() - 1);
      return { from: startOfDay(y).getTime(), to: endOfDay(y).getTime() };
    }
    case 'THIS_MONTH': {
      const m = new Date(today.getFullYear(), today.getMonth(), 1);
      return { from: startOfDay(m).getTime(), to: endOfDay(today).getTime() };
    }
    case 'LAST_QUARTER': {
      const q = new Date(today);
      q.setMonth(today.getMonth() - 3);
      return { from: startOfDay(q).getTime(), to: endOfDay(today).getTime() };
    }
    case 'LAST_6_MONTHS': {
      const s = new Date(today);
      s.setMonth(today.getMonth() - 6);
      return { from: startOfDay(s).getTime(), to: endOfDay(today).getTime() };
    }
    case 'CUSTOM':
      return {
        from: customFrom ? startOfDay(new Date(customFrom)).getTime() : null,
        to: customTo ? endOfDay(new Date(customTo)).getTime() : null,
      };
    case 'ALL':
    default:
      return { from: null, to: null };
  }
}

export function inRange(iso: string, range: DateRange): boolean {
  const ms = new Date(iso).getTime();
  if (range.from !== null && ms < range.from) return false;
  if (range.to !== null && ms > range.to) return false;
  return true;
}

/* ──────────────── Active bills helper ──────────────── */
function activeBills(bills: Bill[]): Bill[] {
  return bills.filter((b) => b.status !== 'CANCELLED');
}

/* ──────────────── Top Summary Cards ──────────────── */

export interface SummaryNumbers {
  todaySales: number;
  yesterdaySales: number;
  thisMonthSales: number;
  lastQuarterSales: number;
  last6MonthsSales: number;
  totalBills: number;
  totalProductsSold: number;
  lowStockCount: number;
  topProduct: { name: string; qty: number } | null;
  topCategory: { name: string; revenue: number } | null;
}

export function computeSummary(
  bills: Bill[],
  products: Product[],
  movements: StockMovement[]
): SummaryNumbers {
  const active = activeBills(bills);

  const sumIn = (range: DateRange) =>
    active
      .filter((b) => inRange(b.date, range))
      .reduce((s, b) => s + b.grandTotal, 0);

  const todaySales = sumIn(rangeForPreset('TODAY'));
  const yesterdaySales = sumIn(rangeForPreset('YESTERDAY'));
  const thisMonthSales = sumIn(rangeForPreset('THIS_MONTH'));
  const lastQuarterSales = sumIn(rangeForPreset('LAST_QUARTER'));
  const last6MonthsSales = sumIn(rangeForPreset('LAST_6_MONTHS'));

  const totalBills = active.length;
  const totalProductsSold = active.reduce((s, b) => s + b.totalQuantity, 0);

  // Low stock products (using lowQuantityAlert threshold)
  const lowStockCount = products.filter((p) => {
    if (p.isDeleted) return false;
    const qty = computeAvailableQuantity(
      p,
      movements.filter((m) => m.productId === p.id)
    );
    return qty <= p.lowQuantityAlert;
  }).length;

  // Top product (lifetime, all-active bills)
  const productQty = new Map<string, { name: string; qty: number }>();
  for (const b of active) {
    for (const it of b.items) {
      const cur = productQty.get(it.productId) ?? {
        name: it.productName,
        qty: 0,
      };
      cur.qty += it.quantity;
      productQty.set(it.productId, cur);
    }
  }
  const topProductEntry = [...productQty.values()].sort(
    (a, b) => b.qty - a.qty
  )[0];

  // Top category by revenue
  const productMap = new Map(products.map((p) => [p.id, p]));
  const catRevenue = new Map<string, number>();
  for (const b of active) {
    for (const it of b.items) {
      const prod = productMap.get(it.productId);
      const cat = prod?.categoryName ?? 'Unknown';
      catRevenue.set(cat, (catRevenue.get(cat) ?? 0) + it.lineTotal);
    }
  }
  const topCatEntry = [...catRevenue.entries()].sort((a, b) => b[1] - a[1])[0];

  return {
    todaySales,
    yesterdaySales,
    thisMonthSales,
    lastQuarterSales,
    last6MonthsSales,
    totalBills,
    totalProductsSold,
    lowStockCount,
    topProduct: topProductEntry ?? null,
    topCategory: topCatEntry
      ? { name: topCatEntry[0], revenue: topCatEntry[1] }
      : null,
  };
}

/* ──────────────── Sales Trend ──────────────── */

export type TrendGranularity = 'DAY' | 'WEEK' | 'MONTH';

export interface TrendPoint {
  label: string; // human friendly bucket label
  bucketKey: string; // ISO-ish bucket key for stable sort
  sales: number;
  bills: number;
}

function bucketDay(d: Date): { key: string; label: string } {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return {
    key: `${yyyy}-${mm}-${dd}`,
    label: d.toLocaleDateString(undefined, { day: '2-digit', month: 'short' }),
  };
}

function bucketWeek(d: Date): { key: string; label: string } {
  const onejan = new Date(d.getFullYear(), 0, 1);
  const week = Math.ceil(
    ((d.getTime() - onejan.getTime()) / 86400000 + onejan.getDay() + 1) / 7
  );
  return {
    key: `${d.getFullYear()}-W${String(week).padStart(2, '0')}`,
    label: `W${week} ${d.getFullYear().toString().slice(2)}`,
  };
}

function bucketMonth(d: Date): { key: string; label: string } {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return {
    key: `${yyyy}-${mm}`,
    label: d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' }),
  };
}

export function computeSalesTrend(
  bills: Bill[],
  granularity: TrendGranularity,
  range: DateRange
): TrendPoint[] {
  const map = new Map<string, TrendPoint>();
  for (const b of activeBills(bills)) {
    if (!inRange(b.date, range)) continue;
    const d = new Date(b.date);
    const { key, label } =
      granularity === 'DAY'
        ? bucketDay(d)
        : granularity === 'WEEK'
        ? bucketWeek(d)
        : bucketMonth(d);
    const cur = map.get(key) ?? { label, bucketKey: key, sales: 0, bills: 0 };
    cur.sales += b.grandTotal;
    cur.bills += 1;
    map.set(key, cur);
  }
  return [...map.values()].sort((a, b) =>
    a.bucketKey < b.bucketKey ? -1 : 1
  );
}

/* ──────────────── Top / Least / Not Sold Products ──────────────── */

export interface ProductSalesRow {
  productId: string;
  productName: string;
  barcode: string;
  category: string;
  qtySold: number;
  revenue: number;
  estProfit: number; // approximated: discount applied (since we don't track purchase price)
  profitMargin: number; // % of revenue
  currentStock: number;
  lastSoldDate: string | null;
  stockValue: number;
  daysUnsold: number | null;
}

export function computeProductSales(
  bills: Bill[],
  products: Product[],
  movements: StockMovement[],
  range: DateRange
): ProductSalesRow[] {
  const lookup = new Map<string, ProductSalesRow>();

  // Initialize a row for every active product (so we capture not-sold ones)
  for (const p of products) {
    if (p.isDeleted) continue;
    const stock = computeAvailableQuantity(
      p,
      movements.filter((m) => m.productId === p.id)
    );
    lookup.set(p.id, {
      productId: p.id,
      productName: p.name,
      barcode: p.barcode,
      category: p.categoryName,
      qtySold: 0,
      revenue: 0,
      estProfit: 0,
      profitMargin: 0,
      currentStock: stock,
      lastSoldDate: null,
      stockValue: stock * p.mrp,
      daysUnsold: null,
    });
  }

  // Aggregate sales within the range
  for (const b of activeBills(bills)) {
    if (!inRange(b.date, range)) continue;
    for (const it of b.items) {
      const row = lookup.get(it.productId);
      if (!row) continue;
      row.qtySold += it.quantity;
      row.revenue += it.lineTotal;
      // estProfit ≈ MRP * pct/100 * qty (we treat discount given as a margin proxy
      // when purchase price is not tracked, so this is the *gross discount given* —
      // negative margin if we consider it a cost. Show it as discount-proxy)
      // For a clearer "estimated profit" we model 30% blanket COGS on MRP:
      const estCost = it.mrp * 0.7 * it.quantity;
      row.estProfit += it.lineTotal - estCost;
      if (!row.lastSoldDate || row.lastSoldDate < b.date) {
        row.lastSoldDate = b.date;
      }
    }
  }

  // Compute profit margin and days unsold
  const now = Date.now();
  for (const row of lookup.values()) {
    row.profitMargin =
      row.revenue > 0 ? (row.estProfit / row.revenue) * 100 : 0;
    if (row.lastSoldDate) {
      row.daysUnsold = Math.floor(
        (now - new Date(row.lastSoldDate).getTime()) / 86400000
      );
    } else {
      row.daysUnsold = null;
    }
  }

  return [...lookup.values()];
}

/* ──────────────── Category-wise Sales ──────────────── */

export interface CategorySalesRow {
  category: string;
  productsSold: number;
  totalQty: number;
  revenue: number;
  estProfit: number;
  topProductName: string;
  topProductQty: number;
  lowProductName: string;
  lowProductQty: number;
  totalBills: number;
}

export function computeCategorySales(
  bills: Bill[],
  products: Product[],
  range: DateRange
): CategorySalesRow[] {
  const productMap = new Map(products.map((p) => [p.id, p]));
  const groups = new Map<
    string,
    {
      productsSold: Set<string>;
      totalQty: number;
      revenue: number;
      estProfit: number;
      productQty: Map<string, { name: string; qty: number }>;
      bills: Set<string>;
    }
  >();

  for (const b of activeBills(bills)) {
    if (!inRange(b.date, range)) continue;
    for (const it of b.items) {
      const prod = productMap.get(it.productId);
      const cat = prod?.categoryName ?? 'Unknown';
      const g = groups.get(cat) ?? {
        productsSold: new Set<string>(),
        totalQty: 0,
        revenue: 0,
        estProfit: 0,
        productQty: new Map<string, { name: string; qty: number }>(),
        bills: new Set<string>(),
      };
      g.productsSold.add(it.productId);
      g.totalQty += it.quantity;
      g.revenue += it.lineTotal;
      const estCost = it.mrp * 0.7 * it.quantity;
      g.estProfit += it.lineTotal - estCost;
      const pq = g.productQty.get(it.productId) ?? {
        name: it.productName,
        qty: 0,
      };
      pq.qty += it.quantity;
      g.productQty.set(it.productId, pq);
      g.bills.add(b.id);
      groups.set(cat, g);
    }
  }

  const rows: CategorySalesRow[] = [];
  for (const [cat, g] of groups.entries()) {
    const sorted = [...g.productQty.values()].sort((a, b) => b.qty - a.qty);
    const top = sorted[0];
    const low = sorted[sorted.length - 1];
    rows.push({
      category: cat,
      productsSold: g.productsSold.size,
      totalQty: g.totalQty,
      revenue: g.revenue,
      estProfit: g.estProfit,
      topProductName: top?.name ?? '—',
      topProductQty: top?.qty ?? 0,
      lowProductName: low?.name ?? '—',
      lowProductQty: low?.qty ?? 0,
      totalBills: g.bills.size,
    });
  }
  return rows.sort((a, b) => b.revenue - a.revenue);
}

/* ──────────────── Low Stock Report ──────────────── */

export type StockHealth =
  | 'OUT_OF_STOCK'
  | 'CRITICAL'
  | 'LOW'
  | 'HEALTHY';

export interface LowStockRow {
  productId: string;
  productName: string;
  barcode: string;
  category: string;
  currentQty: number;
  minimumQty: number;
  stockValue: number;
  health: StockHealth;
  lastUpdated: string;
}

export function classifyHealth(
  current: number,
  minimum: number
): StockHealth {
  if (current <= 0) return 'OUT_OF_STOCK';
  if (minimum > 0 && current <= Math.max(1, minimum * 0.5))
    return 'CRITICAL';
  if (current <= minimum) return 'LOW';
  return 'HEALTHY';
}

export function computeLowStock(
  products: Product[],
  movements: StockMovement[],
  customThreshold?: number
): LowStockRow[] {
  const rows: LowStockRow[] = [];
  for (const p of products) {
    if (p.isDeleted) continue;
    const myMoves = movements.filter((m) => m.productId === p.id);
    const qty = computeAvailableQuantity(p, myMoves);
    const min = customThreshold ?? p.lowQuantityAlert;
    const health = classifyHealth(qty, min);
    if (health === 'HEALTHY') continue;

    const last = myMoves.sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    rows.push({
      productId: p.id,
      productName: p.name,
      barcode: p.barcode,
      category: p.categoryName,
      currentQty: qty,
      minimumQty: min,
      stockValue: qty * p.mrp,
      health,
      lastUpdated: last?.date ?? p.updatedAt,
    });
  }
  return rows.sort((a, b) => {
    const order: Record<StockHealth, number> = {
      OUT_OF_STOCK: 0,
      CRITICAL: 1,
      LOW: 2,
      HEALTHY: 3,
    };
    return order[a.health] - order[b.health] || a.currentQty - b.currentQty;
  });
}

/* ──────────────── Current Stock Report ──────────────── */

export interface CurrentStockRow {
  productId: string;
  productName: string;
  barcode: string;
  category: string;
  mrp: number;
  retailSelling: number;
  currentQty: number;
  stockValue: number;
  health: StockHealth;
  lastUpdated: string;
}

export function computeCurrentStock(
  products: Product[],
  movements: StockMovement[]
): CurrentStockRow[] {
  return products
    .filter((p) => !p.isDeleted)
    .map((p) => {
      const myMoves = movements.filter((m) => m.productId === p.id);
      const qty = computeAvailableQuantity(p, myMoves);
      const last = myMoves.sort((a, b) => (a.date < b.date ? 1 : -1))[0];
      const retailSelling = p.mrp - (p.mrp * p.retailPercentage) / 100;
      return {
        productId: p.id,
        productName: p.name,
        barcode: p.barcode,
        category: p.categoryName,
        mrp: p.mrp,
        retailSelling,
        currentQty: qty,
        stockValue: qty * p.mrp,
        health: classifyHealth(qty, p.lowQuantityAlert),
        lastUpdated: last?.date ?? p.updatedAt,
      };
    });
}

/* ──────────────── Profit & Revenue Report ──────────────── */

export interface ProfitRevenue {
  grossRevenue: number;
  totalDiscount: number;
  netRevenue: number;
  estProfit: number;
  profitMargin: number;
  totalBills: number;
  avgBillValue: number;
}

export function computeProfitRevenue(
  bills: Bill[],
  range: DateRange
): ProfitRevenue {
  const inRangeBills = activeBills(bills).filter((b) => inRange(b.date, range));
  let grossRevenue = 0;
  let totalDiscount = 0;
  let netRevenue = 0;
  let estProfit = 0;
  for (const b of inRangeBills) {
    grossRevenue += b.subtotal;
    totalDiscount += b.totalDiscount;
    netRevenue += b.grandTotal;
    for (const it of b.items) {
      const estCost = it.mrp * 0.7 * it.quantity;
      estProfit += it.lineTotal - estCost;
    }
  }
  return {
    grossRevenue,
    totalDiscount,
    netRevenue,
    estProfit,
    profitMargin: netRevenue > 0 ? (estProfit / netRevenue) * 100 : 0,
    totalBills: inRangeBills.length,
    avgBillValue: inRangeBills.length > 0 ? netRevenue / inRangeBills.length : 0,
  };
}

/* ──────────────── Customer Purchase Report ──────────────── */

export interface CustomerRow {
  customer: string;
  mobile: string;
  totalBills: number;
  totalAmount: number;
  lastPurchaseDate: string;
  topProductName: string;
  topProductQty: number;
}

export function computeCustomerReport(
  bills: Bill[],
  range: DateRange
): CustomerRow[] {
  const map = new Map<
    string,
    {
      customer: string;
      mobile: string;
      totalBills: number;
      totalAmount: number;
      lastPurchaseDate: string;
      productQty: Map<string, { name: string; qty: number }>;
    }
  >();
  for (const b of activeBills(bills)) {
    if (!inRange(b.date, range)) continue;
    const key = (b.customerMobile || b.customerName || 'unknown').toLowerCase();
    const cur = map.get(key) ?? {
      customer: b.customerName || 'Walk-in',
      mobile: b.customerMobile || '',
      totalBills: 0,
      totalAmount: 0,
      lastPurchaseDate: '',
      productQty: new Map<string, { name: string; qty: number }>(),
    };
    cur.totalBills += 1;
    cur.totalAmount += b.grandTotal;
    if (!cur.lastPurchaseDate || cur.lastPurchaseDate < b.date) {
      cur.lastPurchaseDate = b.date;
    }
    for (const it of b.items) {
      const pq = cur.productQty.get(it.productId) ?? {
        name: it.productName,
        qty: 0,
      };
      pq.qty += it.quantity;
      cur.productQty.set(it.productId, pq);
    }
    map.set(key, cur);
  }
  return [...map.values()]
    .map((c) => {
      const top = [...c.productQty.values()].sort((a, b) => b.qty - a.qty)[0];
      return {
        customer: c.customer,
        mobile: c.mobile,
        totalBills: c.totalBills,
        totalAmount: c.totalAmount,
        lastPurchaseDate: c.lastPurchaseDate,
        topProductName: top?.name ?? '—',
        topProductQty: top?.qty ?? 0,
      };
    })
    .sort((a, b) => b.totalAmount - a.totalAmount);
}

/* ──────────────── Smart Insights ──────────────── */

export interface Insight {
  id: string;
  icon: 'trend' | 'star' | 'warn' | 'alert' | 'info';
  text: string;
}

export function computeInsights(
  bills: Bill[],
  products: Product[],
  movements: StockMovement[]
): Insight[] {
  const insights: Insight[] = [];
  const summary = computeSummary(bills, products, movements);

  // 1. Top product this month
  const monthRange = rangeForPreset('THIS_MONTH');
  const monthRows = computeProductSales(bills, products, movements, monthRange)
    .filter((r) => r.qtySold > 0)
    .sort((a, b) => b.qtySold - a.qtySold);
  if (monthRows[0]) {
    insights.push({
      id: 'top-month',
      icon: 'star',
      text: `${monthRows[0].productName} is the top selling product this month with ${monthRows[0].qtySold} units sold.`,
    });
  }

  // 2. Sales today vs yesterday
  if (summary.yesterdaySales > 0) {
    const diff =
      ((summary.todaySales - summary.yesterdaySales) /
        summary.yesterdaySales) *
      100;
    if (Math.abs(diff) >= 5) {
      insights.push({
        id: 'today-trend',
        icon: 'trend',
        text:
          diff >= 0
            ? `Today's sales are up ${diff.toFixed(0)}% compared to yesterday.`
            : `Today's sales are down ${Math.abs(diff).toFixed(0)}% compared to yesterday.`,
      });
    }
  }

  // 3. Out-of-stock alert
  const oos = computeLowStock(products, movements).filter(
    (r) => r.health === 'OUT_OF_STOCK'
  );
  if (oos.length > 0) {
    insights.push({
      id: 'oos',
      icon: 'alert',
      text: `${oos.length} product${oos.length === 1 ? ' is' : 's are'} completely out of stock — refill required.`,
    });
  }

  // 4. Critical low stock
  const crit = computeLowStock(products, movements).filter(
    (r) => r.health === 'CRITICAL'
  );
  if (crit.length > 0) {
    insights.push({
      id: 'critical',
      icon: 'warn',
      text: `${crit.length} product${crit.length === 1 ? '' : 's'} at critically low stock — order soon.`,
    });
  }

  // 5. Unsold products for 60+ days
  const allRange = rangeForPreset('ALL');
  const allRows = computeProductSales(bills, products, movements, allRange);
  const dormant = allRows.filter(
    (r) => (r.daysUnsold === null && r.currentStock > 0) || (r.daysUnsold ?? 0) >= 60
  );
  if (dormant.length > 0) {
    insights.push({
      id: 'dormant',
      icon: 'info',
      text: `${dormant.length} product${dormant.length === 1 ? '' : 's'} have not sold in the last 60 days.`,
    });
  }

  // 6. Top category
  if (summary.topCategory) {
    insights.push({
      id: 'top-cat',
      icon: 'star',
      text: `${summary.topCategory.name} is your top revenue category with ₹${Math.round(summary.topCategory.revenue).toLocaleString('en-IN')} earned.`,
    });
  }

  // 7. Avg bill insight
  const profitToday = computeProfitRevenue(bills, rangeForPreset('TODAY'));
  if (profitToday.totalBills > 0) {
    insights.push({
      id: 'avg-bill',
      icon: 'info',
      text: `Today's average bill value is ₹${profitToday.avgBillValue.toFixed(0)} across ${profitToday.totalBills} bill${profitToday.totalBills === 1 ? '' : 's'}.`,
    });
  }

  return insights.slice(0, 6);
}
