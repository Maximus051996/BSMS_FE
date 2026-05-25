import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  TrendingUp,
  Package,
  Tag,
  Boxes,
  IndianRupee,
  Users,
  Sparkles,
  AlertTriangle,
  CalendarDays,
  Download,
  Search,
  X,
  Star,
  Activity,
  Info,
  AlertCircle,
} from 'lucide-react';
import { useDebounce } from '../hooks/useDebounce';
import { loadBills, type Bill } from '../services/billingService';
import { loadProducts, type Product } from '../services/productsService';
import {
  loadStockMovements,
  type StockMovement,
} from '../services/stockService';
import {
  rangeForPreset,
  computeSummary,
  computeSalesTrend,
  computeProductSales,
  computeCategorySales,
  computeLowStock,
  computeCurrentStock,
  computeProfitRevenue,
  computeCustomerReport,
  computeInsights,
  type DatePreset,
  type TrendGranularity,
  type Insight,
} from '../services/reportsService';
import {
  LineAreaChart,
  BarChart,
  DonutChart,
  PieChart,
  VerticalBarChart,
  SingleCategoryBarChart,
} from '../components/charts/Charts';
import { exportReport } from '../services/reportsExportService';
import '../styles/categories.css';
import '../styles/products.css';
import '../styles/billing.css';
import '../styles/transactions.css';
import '../styles/reports.css';

type ReportTab =
  | 'DASHBOARD'
  | 'PRODUCTS'
  | 'CATEGORIES'
  | 'DAILY_SALES'
  | 'LOW_STOCK'
  | 'CURRENT_STOCK'
  | 'PROFIT'
  | 'CUSTOMERS';

const TABS: Array<{ id: ReportTab; label: string; icon: typeof BarChart3 }> = [
  { id: 'DASHBOARD', label: 'Dashboard', icon: BarChart3 },
  { id: 'PRODUCTS', label: 'Product Sales', icon: Package },
  { id: 'CATEGORIES', label: 'Categories', icon: Tag },
  { id: 'DAILY_SALES', label: 'Daily Sales', icon: CalendarDays },
  { id: 'LOW_STOCK', label: 'Low Stock', icon: AlertTriangle },
  { id: 'CURRENT_STOCK', label: 'Current Stock', icon: Boxes },
  { id: 'PROFIT', label: 'Profit & Revenue', icon: IndianRupee },
  { id: 'CUSTOMERS', label: 'Customers', icon: Users },
];

const DATE_PRESETS: Array<{ id: DatePreset; label: string }> = [
  { id: 'TODAY', label: 'Today' },
  { id: 'YESTERDAY', label: 'Yesterday' },
  { id: 'THIS_MONTH', label: 'This Month' },
  { id: 'LAST_QUARTER', label: 'Last Quarter' },
  { id: 'LAST_6_MONTHS', label: '6 Months' },
  { id: 'CUSTOM', label: 'Custom' },
  { id: 'ALL', label: 'All' },
];

const fmtMoney = (n: number) =>
  '₹' +
  n.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const fmtMoneyShort = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
const fmtDate = (iso: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  });
};

const Reports: React.FC = () => {
  const [bills, setBills] = useState<Bill[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tab, setTab] = useState<ReportTab>('DASHBOARD');
  const [preset, setPreset] = useState<DatePreset>('THIS_MONTH');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [trendGran, setTrendGran] = useState<TrendGranularity>('DAY');

  /* ───────── Load data ───────── */
  useEffect(() => {
    let alive = true;
    Promise.all([loadBills(), loadProducts(), loadStockMovements()])
      .then(([b, p, m]) => {
        if (!alive) return;
        setBills(b);
        setProducts(p);
        setMovements(m);
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : 'Failed to load');
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const range = useMemo(
    () => rangeForPreset(preset, customFrom, customTo),
    [preset, customFrom, customTo]
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (!p.isDeleted && p.categoryName) set.add(p.categoryName);
    });
    return ['ALL', ...[...set].sort()];
  }, [products]);

  /* ───────── Derived datasets ───────── */
  const summary = useMemo(
    () => computeSummary(bills, products, movements),
    [bills, products, movements]
  );

  const insights: Insight[] = useMemo(
    () => computeInsights(bills, products, movements),
    [bills, products, movements]
  );

  const trend = useMemo(
    () => computeSalesTrend(bills, trendGran, range),
    [bills, trendGran, range]
  );

  const productSales = useMemo(
    () => computeProductSales(bills, products, movements, range),
    [bills, products, movements, range]
  );

  const categorySales = useMemo(
    () => computeCategorySales(bills, products, range),
    [bills, products, range]
  );

  const lowStock = useMemo(
    () => computeLowStock(products, movements),
    [products, movements]
  );

  const currentStock = useMemo(
    () => computeCurrentStock(products, movements),
    [products, movements]
  );

  const profit = useMemo(
    () => computeProfitRevenue(bills, range),
    [bills, range]
  );

  const customers = useMemo(
    () => computeCustomerReport(bills, range),
    [bills, range]
  );

  /* ───────── Search + filter helper ───────── */
  const matchesSearch = (haystack: string) => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return true;
    return haystack.toLowerCase().includes(q);
  };
  const matchesCategory = (cat: string) =>
    categoryFilter === 'ALL' ? true : cat === categoryFilter;

  return (
    <div className="categories reports-page">
      <div className="categories-header">
        <div className="categories-header-left">
          <div className="categories-header-icon reports-header-icon">
            <BarChart3 size={32} strokeWidth={2.2} />
          </div>
          <div className="categories-header-text">
            <h1>Reports & Analytics</h1>
            <p>Sales trends, products, categories, profit, stock and customers</p>
          </div>
        </div>
        <div className="categories-stats">
          <span className="stat-chip">
            Bills <strong>{summary.totalBills}</strong>
          </span>
          <span className="stat-chip stat-active">
            Products <strong>{summary.totalProductsSold}</strong>
          </span>
        </div>
      </div>

      {loading && <div className="categories-status">Loading…</div>}
      {error && <div className="categories-status error">{error}</div>}

      {!loading && !error && (
        <>
          {/* ── Tabs ── */}
          <div className="rp-tabs">
            {TABS.map((t) => (
              <button
                key={t.id}
                className={`rp-tab ${tab === t.id ? 'active' : ''}`}
                onClick={() => setTab(t.id)}
              >
                <t.icon size={15} />
                {t.label}
              </button>
            ))}
          </div>

          {/* ── Filters bar (date, search, category) ── */}
          <div className="rp-filters">
            <div className="rp-filter-row">
              <div className="rp-filter-label">
                <CalendarDays size={14} /> Period
              </div>
              <div className="rp-pill-group">
                {DATE_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    className={`rp-pill ${preset === p.id ? 'active' : ''}`}
                    onClick={() => setPreset(p.id)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              {preset === 'CUSTOM' && (
                <div className="rp-custom-dates">
                  <input
                    type="date"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    max={customTo || undefined}
                  />
                  <span>→</span>
                  <input
                    type="date"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                    min={customFrom || undefined}
                  />
                </div>
              )}
            </div>

            {(tab === 'PRODUCTS' ||
              tab === 'DAILY_SALES' ||
              tab === 'LOW_STOCK' ||
              tab === 'CURRENT_STOCK') && (
              <div className="rp-filter-row">
                <div className="search-bar rp-search">
                  <Search size={18} />
                  <input
                    type="text"
                    placeholder="Search product, barcode, customer…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  {search && (
                    <button className="search-clear" onClick={() => setSearch('')}>
                      <X size={14} />
                    </button>
                  )}
                </div>
                <select
                  className="rp-select"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c === 'ALL' ? 'All Categories' : c}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* ── Tab content ── */}
          {tab === 'DASHBOARD' && (
            <DashboardTab
              summary={summary}
              insights={insights}
              trend={trend}
              trendGran={trendGran}
              setTrendGran={setTrendGran}
              productSales={productSales}
              categorySales={categorySales}
              lowStock={lowStock}
            />
          )}

          {tab === 'PRODUCTS' && (
            <ProductSalesTab
              rows={productSales.filter(
                (r) =>
                  matchesCategory(r.category) &&
                  matchesSearch(`${r.productName} ${r.barcode} ${r.category}`)
              )}
              periodLabel={DATE_PRESETS.find((p) => p.id === preset)?.label ?? ''}
            />
          )}

          {tab === 'CATEGORIES' && (
            <CategoriesTab
              rows={categorySales}
              periodLabel={DATE_PRESETS.find((p) => p.id === preset)?.label ?? ''}
            />
          )}

          {tab === 'DAILY_SALES' && (
            <DailySalesTab
              bills={bills.filter((b) => {
                if (b.status === 'CANCELLED') return false;
                const ms = new Date(b.date).getTime();
                if (range.from !== null && ms < range.from) return false;
                if (range.to !== null && ms > range.to) return false;
                if (
                  !matchesSearch(
                    `${b.billNumber} ${b.customerName} ${b.customerMobile} ${b.items
                      .map((i) => i.productName + ' ' + i.barcode)
                      .join(' ')}`
                  )
                )
                  return false;
                if (
                  categoryFilter !== 'ALL' &&
                  !b.items.some((it) => {
                    const p = products.find((p) => p.id === it.productId);
                    return p?.categoryName === categoryFilter;
                  })
                )
                  return false;
                return true;
              })}
              products={products}
              periodLabel={DATE_PRESETS.find((p) => p.id === preset)?.label ?? ''}
            />
          )}

          {tab === 'LOW_STOCK' && (
            <LowStockTab
              rows={lowStock.filter(
                (r) =>
                  matchesCategory(r.category) &&
                  matchesSearch(`${r.productName} ${r.barcode} ${r.category}`)
              )}
            />
          )}

          {tab === 'CURRENT_STOCK' && (
            <CurrentStockTab
              rows={currentStock.filter(
                (r) =>
                  matchesCategory(r.category) &&
                  matchesSearch(`${r.productName} ${r.barcode} ${r.category}`)
              )}
            />
          )}

          {tab === 'PROFIT' && (
            <ProfitTab
              data={profit}
              periodLabel={DATE_PRESETS.find((p) => p.id === preset)?.label ?? ''}
            />
          )}

          {tab === 'CUSTOMERS' && (
            <CustomersTab
              rows={customers}
              periodLabel={DATE_PRESETS.find((p) => p.id === preset)?.label ?? ''}
            />
          )}
        </>
      )}
    </div>
  );
};

/* ============================================
   DASHBOARD TAB
   ============================================ */

interface DashboardTabProps {
  summary: ReturnType<typeof computeSummary>;
  insights: Insight[];
  trend: ReturnType<typeof computeSalesTrend>;
  trendGran: TrendGranularity;
  setTrendGran: (g: TrendGranularity) => void;
  productSales: ReturnType<typeof computeProductSales>;
  categorySales: ReturnType<typeof computeCategorySales>;
  lowStock: ReturnType<typeof computeLowStock>;
}

const DashboardTab: React.FC<DashboardTabProps> = ({
  summary,
  insights,
  trend,
  trendGran,
  setTrendGran,
  productSales,
  categorySales,
  lowStock,
}) => {
  const topProductsChart = productSales
    .filter((r) => r.qtySold > 0)
    .sort((a, b) => b.qtySold - a.qtySold)
    .slice(0, 10)
    .map((r) => ({
      label: r.productName,
      value: r.qtySold,
      meta: fmtMoneyShort(r.revenue),
    }));

  const categoryChart = categorySales.slice(0, 8).map((r) => ({
    label: r.category,
    value: r.revenue,
    meta: `${r.totalQty} units`,
  }));

  const lowStockChart = lowStock.slice(0, 10).map((r) => ({
    label: r.productName,
    value: Math.max(0, r.minimumQty - r.currentQty + 1),
    meta: `Stock: ${r.currentQty} / Min: ${r.minimumQty}`,
  }));

  const trendData = trend.map((p) => ({
    label: p.label,
    value: p.sales,
    meta: `${p.bills} bill${p.bills === 1 ? '' : 's'}`,
  }));

  return (
    <>
      {/* Summary cards */}
      <div className="rp-summary-grid">
        <SummaryCard
          icon={<IndianRupee size={20} />}
          label="Today Sales"
          value={fmtMoneyShort(summary.todaySales)}
          tone="gold"
        />
        <SummaryCard
          icon={<IndianRupee size={20} />}
          label="Yesterday Sales"
          value={fmtMoneyShort(summary.yesterdaySales)}
          tone="neutral"
        />
        <SummaryCard
          icon={<TrendingUp size={20} />}
          label="This Month"
          value={fmtMoneyShort(summary.thisMonthSales)}
          tone="green"
        />
        <SummaryCard
          icon={<TrendingUp size={20} />}
          label="Last Quarter"
          value={fmtMoneyShort(summary.lastQuarterSales)}
          tone="blue"
        />
        <SummaryCard
          icon={<Activity size={20} />}
          label="Last 6 Months"
          value={fmtMoneyShort(summary.last6MonthsSales)}
          tone="purple"
        />
        <SummaryCard
          icon={<Package size={20} />}
          label="Total Bills"
          value={summary.totalBills.toLocaleString('en-IN')}
          tone="neutral"
        />
        <SummaryCard
          icon={<Boxes size={20} />}
          label="Products Sold"
          value={summary.totalProductsSold.toLocaleString('en-IN')}
          tone="green"
        />
        <SummaryCard
          icon={<AlertTriangle size={20} />}
          label="Low Stock Items"
          value={summary.lowStockCount.toLocaleString('en-IN')}
          tone={summary.lowStockCount > 0 ? 'red' : 'neutral'}
        />
        <SummaryCard
          icon={<Star size={20} />}
          label="Top Product"
          value={summary.topProduct?.name ?? '—'}
          subValue={
            summary.topProduct
              ? `${summary.topProduct.qty} sold`
              : 'No sales yet'
          }
          tone="gold"
          big
        />
        <SummaryCard
          icon={<Tag size={20} />}
          label="Top Category"
          value={summary.topCategory?.name ?? '—'}
          subValue={
            summary.topCategory
              ? fmtMoneyShort(summary.topCategory.revenue)
              : 'No sales yet'
          }
          tone="purple"
          big
        />
      </div>

      {/* Insights */}
      {insights.length > 0 && (
        <div className="rp-insight-card">
          <div className="rp-insight-head">
            <Sparkles size={18} />
            <h3>Smart Insights</h3>
          </div>
          <div className="rp-insight-list">
            {insights.map((ins) => (
              <InsightItem key={ins.id} insight={ins} />
            ))}
          </div>
        </div>
      )}

      {/* Sales trend */}
      <div className="rp-chart-card">
        <div className="rp-chart-head">
          <div>
            <h3>
              <Activity size={16} />
              Sales Trend
            </h3>
            <p>Revenue over time within the selected period</p>
          </div>
          <div className="rp-pill-group rp-pill-group-sm">
            {(['DAY', 'WEEK', 'MONTH'] as TrendGranularity[]).map((g) => (
              <button
                key={g}
                className={`rp-pill ${trendGran === g ? 'active' : ''}`}
                onClick={() => setTrendGran(g)}
              >
                {g === 'DAY' ? 'Daily' : g === 'WEEK' ? 'Weekly' : 'Monthly'}
              </button>
            ))}
          </div>
        </div>
        <LineAreaChart data={trendData} />
      </div>

      {/* Two-column charts */}
      <div className="rp-chart-grid">
        <div className="rp-chart-card">
          <div className="rp-chart-head">
            <div>
              <h3>
                <Star size={16} />
                Top 10 Selling Products
              </h3>
              <p>By quantity sold in the period</p>
            </div>
          </div>
          <BarChart data={topProductsChart} color="#c08518" />
        </div>

        <div className="rp-chart-card">
          <div className="rp-chart-head">
            <div>
              <h3>
                <Tag size={16} />
                Category Revenue
              </h3>
              <p>Revenue split across categories</p>
            </div>
          </div>
          {categoryChart.length > 0 ? (
            <PieChart
              data={categoryChart}
              size={260}
              showLabels
              showPercentages
            />
          ) : (
            <div className="chart-empty">No data</div>
          )}
        </div>
      </div>

      <div className="rp-chart-card">
        <div className="rp-chart-head">
          <div>
            <h3>
              <AlertTriangle size={16} />
              Low Stock Alert
            </h3>
            <p>Products at or below their minimum threshold</p>
          </div>
        </div>
        {lowStockChart.length > 0 ? (
          <BarChart data={lowStockChart} color="#dc2626" formatX={(n) => `${n}`} />
        ) : (
          <div className="chart-empty">All products are healthy 🟢</div>
        )}
      </div>
    </>
  );
};

/* ============================================
   SUMMARY CARD
   ============================================ */

interface SummaryCardProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  subValue?: string;
  tone?: 'gold' | 'green' | 'blue' | 'purple' | 'red' | 'neutral';
  big?: boolean;
}

const SummaryCard: React.FC<SummaryCardProps> = ({
  icon,
  label,
  value,
  subValue,
  tone = 'neutral',
  big,
}) => (
  <div className={`rp-card tone-${tone} ${big ? 'rp-card-wide' : ''}`}>
    <div className="rp-card-icon">{icon}</div>
    <div className="rp-card-body">
      <span className="rp-card-label">{label}</span>
      <strong className="rp-card-value" title={value}>
        {value}
      </strong>
      {subValue && <span className="rp-card-sub">{subValue}</span>}
    </div>
  </div>
);

/* ============================================
   INSIGHT ITEM
   ============================================ */

const InsightItem: React.FC<{ insight: Insight }> = ({ insight }) => {
  const Icon =
    insight.icon === 'star'
      ? Star
      : insight.icon === 'trend'
      ? TrendingUp
      : insight.icon === 'warn'
      ? AlertTriangle
      : insight.icon === 'alert'
      ? AlertCircle
      : Info;
  return (
    <div className={`rp-insight-item ic-${insight.icon}`}>
      <Icon size={16} />
      <span>{insight.text}</span>
    </div>
  );
};

/* ============================================
   PRODUCT SALES TAB
   ============================================ */

const ProductSalesTab: React.FC<{
  rows: ReturnType<typeof computeProductSales>;
  periodLabel: string;
}> = ({ rows, periodLabel }) => {
  const top = rows
    .filter((r) => r.qtySold > 0)
    .sort((a, b) => b.qtySold - a.qtySold);
  const least = rows
    .filter((r) => r.qtySold > 0)
    .sort((a, b) => a.qtySold - b.qtySold)
    .slice(0, 30);
  const notSold = rows.filter((r) => r.qtySold === 0);

  return (
    <>
      <div className="rp-section-bar">
        <div>
          <h3>Top Selling Products</h3>
          <p>{top.length} products sold during {periodLabel}</p>
        </div>
        <ExportButtons
          rows={top}
          title={`Top Selling Products (${periodLabel})`}
          kind="productSales"
        />
      </div>
      <ProductSalesTable rows={top} />

      <div className="rp-section-bar">
        <div>
          <h3>Least Selling Products</h3>
          <p>30 lowest-volume products that did sell</p>
        </div>
        <ExportButtons
          rows={least}
          title={`Least Selling Products (${periodLabel})`}
          kind="productSales"
        />
      </div>
      <ProductSalesTable rows={least} />

      <div className="rp-section-bar">
        <div>
          <h3>Not Sold Products</h3>
          <p>{notSold.length} products with zero sales in this period</p>
        </div>
        <ExportButtons
          rows={notSold}
          title={`Not Sold Products (${periodLabel})`}
          kind="productSales"
        />
      </div>
      <ProductSalesTable rows={notSold} hideLastSold />
    </>
  );
};

const ProductSalesTable: React.FC<{
  rows: ReturnType<typeof computeProductSales>;
  hideLastSold?: boolean;
}> = ({ rows, hideLastSold }) => {
  if (rows.length === 0)
    return <div className="categories-status">No products to show.</div>;
  return (
    <div className="table-wrapper rp-table-wrapper">
      <table className="data-table rp-table">
        <thead>
          <tr>
            <th>Product</th>
            <th>Barcode</th>
            <th>Category</th>
            <th className="ta-right">Qty</th>
            <th className="ta-right">Revenue</th>
            <th className="ta-right">Margin</th>
            <th className="ta-right">Stock</th>
            {!hideLastSold && <th>Last Sold</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.productId}>
              <td>
                <strong>{r.productName}</strong>
              </td>
              <td className="rp-mono">{r.barcode || '—'}</td>
              <td>{r.category}</td>
              <td className="ta-right">{r.qtySold}</td>
              <td className="ta-right">{fmtMoney(r.revenue)}</td>
              <td className="ta-right">
                {r.qtySold === 0 ? '—' : `${r.profitMargin.toFixed(1)}%`}
              </td>
              <td className="ta-right">{r.currentStock}</td>
              {!hideLastSold && <td>{fmtDate(r.lastSoldDate ?? '')}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

/* ============================================
   CATEGORIES TAB
   ============================================ */

const CategoriesTab: React.FC<{
  rows: ReturnType<typeof computeCategorySales>;
  periodLabel: string;
}> = ({ rows, periodLabel }) => (
  <>
    <div className="rp-section-bar">
      <div>
        <h3>Category-wise Sales</h3>
        <p>{rows.length} categories with sales during {periodLabel}</p>
      </div>
      <ExportButtons
        rows={rows}
        title={`Category Sales (${periodLabel})`}
        kind="categorySales"
      />
    </div>
    {rows.length === 0 ? (
      <div className="categories-status">No category data for this period.</div>
    ) : (
      <div className="table-wrapper rp-table-wrapper">
        <table className="data-table rp-table">
          <thead>
            <tr>
              <th>Category</th>
              <th className="ta-right">Products</th>
              <th className="ta-right">Qty Sold</th>
              <th className="ta-right">Revenue</th>
              <th className="ta-right">Est. Profit</th>
              <th>Top Product</th>
              <th>Low Product</th>
              <th className="ta-right">Bills</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.category}>
                <td>
                  <strong>{r.category}</strong>
                </td>
                <td className="ta-right">{r.productsSold}</td>
                <td className="ta-right">{r.totalQty}</td>
                <td className="ta-right">{fmtMoney(r.revenue)}</td>
                <td className="ta-right">{fmtMoney(r.estProfit)}</td>
                <td>
                  {r.topProductName} <small>· {r.topProductQty}</small>
                </td>
                <td>
                  {r.lowProductName} <small>· {r.lowProductQty}</small>
                </td>
                <td className="ta-right">{r.totalBills}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </>
);

/* ============================================
   DAILY SALES TAB
   ============================================ */

const DailySalesTab: React.FC<{
  bills: Bill[];
  products: Product[];
  periodLabel: string;
}> = ({ bills, products, periodLabel }) => {
  const productMap = new Map(products.map((p) => [p.id, p]));
  const lineRows = bills.flatMap((b) =>
    b.items.map((it) => {
      const prod = productMap.get(it.productId);
      return {
        billNumber: b.billNumber,
        date: b.date,
        customerName: b.customerName,
        productName: it.productName,
        barcode: it.barcode,
        category: prod?.categoryName ?? '—',
        quantity: it.quantity,
        mrp: it.mrp,
        percentage: it.percentage,
        finalPrice: it.finalPrice,
        lineTotal: it.lineTotal,
        paymentMode: b.paymentMode,
        staff: b.createdBy,
      };
    })
  );

  return (
    <>
      <div className="rp-section-bar">
        <div>
          <h3>Daily Sales Report</h3>
          <p>{lineRows.length} line items across {bills.length} bills · {periodLabel}</p>
        </div>
        <ExportButtons
          rows={lineRows}
          title={`Daily Sales (${periodLabel})`}
          kind="dailySales"
        />
      </div>
      {lineRows.length === 0 ? (
        <div className="categories-status">No sales for this period.</div>
      ) : (
        <div className="table-wrapper rp-table-wrapper">
          <table className="data-table rp-table">
            <thead>
              <tr>
                <th>Bill No</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Product</th>
                <th>Category</th>
                <th className="ta-right">Qty</th>
                <th className="ta-right">MRP</th>
                <th className="ta-right">Disc %</th>
                <th className="ta-right">Final</th>
                <th className="ta-right">Total</th>
                <th>Payment</th>
                <th>Staff</th>
              </tr>
            </thead>
            <tbody>
              {lineRows.map((r, idx) => (
                <tr key={idx}>
                  <td className="rp-mono">{r.billNumber}</td>
                  <td>{fmtDate(r.date)}</td>
                  <td>{r.customerName}</td>
                  <td>
                    <strong>{r.productName}</strong>
                    {r.barcode && (
                      <div className="rp-mono rp-mono-sm">{r.barcode}</div>
                    )}
                  </td>
                  <td>{r.category}</td>
                  <td className="ta-right">{r.quantity}</td>
                  <td className="ta-right">{fmtMoney(r.mrp)}</td>
                  <td className="ta-right">{r.percentage}%</td>
                  <td className="ta-right">{fmtMoney(r.finalPrice)}</td>
                  <td className="ta-right">{fmtMoney(r.lineTotal)}</td>
                  <td>
                    <span
                      className={`pay-tag pay-${r.paymentMode.toLowerCase()}`}
                    >
                      {r.paymentMode}
                    </span>
                  </td>
                  <td>{r.staff}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
};

/* ============================================
   LOW STOCK TAB
   ============================================ */

const LowStockTab: React.FC<{
  rows: ReturnType<typeof computeLowStock>;
}> = ({ rows }) => (
  <>
    <div className="rp-section-bar">
      <div>
        <h3>Low Stock Report</h3>
        <p>{rows.length} products need attention</p>
      </div>
      <ExportButtons
        rows={rows}
        title="Low Stock Report"
        kind="lowStock"
      />
    </div>
    {rows.length === 0 ? (
      <div className="categories-status">All products are healthy 🟢</div>
    ) : (
      <div className="table-wrapper rp-table-wrapper">
        <table className="data-table rp-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Barcode</th>
              <th>Category</th>
              <th className="ta-right">Current</th>
              <th className="ta-right">Minimum</th>
              <th>Status</th>
              <th className="ta-right">Stock Value</th>
              <th>Last Updated</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.productId}>
                <td>
                  <strong>{r.productName}</strong>
                </td>
                <td className="rp-mono">{r.barcode || '—'}</td>
                <td>{r.category}</td>
                <td className="ta-right">{r.currentQty}</td>
                <td className="ta-right">{r.minimumQty}</td>
                <td>
                  <span className={`rp-health rp-health-${r.health.toLowerCase()}`}>
                    {r.health.replace('_', ' ')}
                  </span>
                </td>
                <td className="ta-right">{fmtMoney(r.stockValue)}</td>
                <td>{fmtDate(r.lastUpdated)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </>
);

/* ============================================
   CURRENT STOCK TAB
   ============================================ */

const CurrentStockTab: React.FC<{
  rows: ReturnType<typeof computeCurrentStock>;
}> = ({ rows }) => {
  const totalValue = rows.reduce((s, r) => s + r.stockValue, 0);
  return (
    <>
      <div className="rp-section-bar">
        <div>
          <h3>Current Stock Report</h3>
          <p>{rows.length} products · Total stock value {fmtMoney(totalValue)}</p>
        </div>
        <ExportButtons
          rows={rows}
          title="Current Stock"
          kind="currentStock"
        />
      </div>
      {rows.length === 0 ? (
        <div className="categories-status">No products.</div>
      ) : (
        <div className="table-wrapper rp-table-wrapper">
          <table className="data-table rp-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Barcode</th>
                <th>Category</th>
                <th className="ta-right">MRP</th>
                <th className="ta-right">Selling</th>
                <th className="ta-right">Qty</th>
                <th className="ta-right">Value</th>
                <th>Status</th>
                <th>Last Updated</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.productId}>
                  <td>
                    <strong>{r.productName}</strong>
                  </td>
                  <td className="rp-mono">{r.barcode || '—'}</td>
                  <td>{r.category}</td>
                  <td className="ta-right">{fmtMoney(r.mrp)}</td>
                  <td className="ta-right">{fmtMoney(r.retailSelling)}</td>
                  <td className="ta-right">{r.currentQty}</td>
                  <td className="ta-right">{fmtMoney(r.stockValue)}</td>
                  <td>
                    <span className={`rp-health rp-health-${r.health.toLowerCase()}`}>
                      {r.health.replace('_', ' ')}
                    </span>
                  </td>
                  <td>{fmtDate(r.lastUpdated)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
};

/* ============================================
   PROFIT TAB
   ============================================ */

const ProfitTab: React.FC<{
  data: ReturnType<typeof computeProfitRevenue>;
  periodLabel: string;
}> = ({ data, periodLabel }) => (
  <>
    <div className="rp-section-bar">
      <div>
        <h3>Profit & Revenue</h3>
        <p>{periodLabel}</p>
      </div>
      <ExportButtons
        rows={[
          {
            grossRevenue: data.grossRevenue,
            totalDiscount: data.totalDiscount,
            netRevenue: data.netRevenue,
            estProfit: data.estProfit,
            profitMargin: data.profitMargin,
            totalBills: data.totalBills,
            avgBillValue: data.avgBillValue,
          },
        ]}
        title={`Profit & Revenue (${periodLabel})`}
        kind="profit"
      />
    </div>

    <div className="rp-summary-grid">
      <SummaryCard
        icon={<IndianRupee size={20} />}
        label="Gross Revenue"
        value={fmtMoney(data.grossRevenue)}
        tone="blue"
      />
      <SummaryCard
        icon={<IndianRupee size={20} />}
        label="Total Discount"
        value={fmtMoney(data.totalDiscount)}
        tone="red"
      />
      <SummaryCard
        icon={<IndianRupee size={20} />}
        label="Net Revenue"
        value={fmtMoney(data.netRevenue)}
        tone="gold"
      />
      <SummaryCard
        icon={<TrendingUp size={20} />}
        label="Estimated Profit"
        value={fmtMoney(data.estProfit)}
        tone="green"
      />
      <SummaryCard
        icon={<Activity size={20} />}
        label="Profit Margin"
        value={`${data.profitMargin.toFixed(1)}%`}
        tone="purple"
      />
      <SummaryCard
        icon={<Package size={20} />}
        label="Total Bills"
        value={data.totalBills.toLocaleString('en-IN')}
        tone="neutral"
      />
      <SummaryCard
        icon={<IndianRupee size={20} />}
        label="Avg Bill Value"
        value={fmtMoney(data.avgBillValue)}
        tone="gold"
      />
    </div>

    <div className="rp-note">
      <Info size={14} />
      Profit is approximated using a 30% blanket cost-of-goods assumption since
      purchase prices are not currently tracked. Add purchase pricing per product to get exact profit.
    </div>
  </>
);

/* ============================================
   CUSTOMERS TAB
   ============================================ */

const CustomersTab: React.FC<{
  rows: ReturnType<typeof computeCustomerReport>;
  periodLabel: string;
}> = ({ rows, periodLabel }) => (
  <>
    <div className="rp-section-bar">
      <div>
        <h3>Customer Purchase Report</h3>
        <p>{rows.length} unique customers · {periodLabel}</p>
      </div>
      <ExportButtons
        rows={rows}
        title={`Customer Report (${periodLabel})`}
        kind="customers"
      />
    </div>
    {rows.length === 0 ? (
      <div className="categories-status">No customer data for this period.</div>
    ) : (
      <div className="table-wrapper rp-table-wrapper">
        <table className="data-table rp-table">
          <thead>
            <tr>
              <th>Customer</th>
              <th>Mobile</th>
              <th className="ta-right">Bills</th>
              <th className="ta-right">Total Spent</th>
              <th>Last Purchase</th>
              <th>Most Bought</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr key={idx}>
                <td>
                  <strong>{r.customer}</strong>
                </td>
                <td className="rp-mono">{r.mobile || '—'}</td>
                <td className="ta-right">{r.totalBills}</td>
                <td className="ta-right">{fmtMoney(r.totalAmount)}</td>
                <td>{fmtDate(r.lastPurchaseDate)}</td>
                <td>
                  {r.topProductName} <small>· {r.topProductQty}</small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </>
);

/* ============================================
   EXPORT BUTTONS
   ============================================ */

interface ExportButtonsProps {
  rows: unknown[];
  title: string;
  kind:
    | 'productSales'
    | 'categorySales'
    | 'dailySales'
    | 'lowStock'
    | 'currentStock'
    | 'profit'
    | 'customers';
}

const ExportButtons: React.FC<ExportButtonsProps> = ({ rows, title, kind }) => {
  const [busy, setBusy] = useState<'excel' | 'pdf' | null>(null);

  const handle = async (mode: 'excel' | 'pdf') => {
    setBusy(mode);
    try {
      await exportReport(mode, title, kind, rows);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('Export failed', err);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rp-export-group">
      <button
        className="btn-export rp-export-btn"
        onClick={() => handle('excel')}
        disabled={busy !== null || rows.length === 0}
      >
        <Download size={14} />
        {busy === 'excel' ? 'Exporting…' : 'Excel'}
      </button>
      <button
        className="btn-export rp-export-btn"
        onClick={() => handle('pdf')}
        disabled={busy !== null || rows.length === 0}
      >
        <Download size={14} />
        {busy === 'pdf' ? 'Generating…' : 'PDF'}
      </button>
    </div>
  );
};

export default Reports;
