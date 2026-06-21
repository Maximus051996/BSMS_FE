import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  ReceiptText,
  X,
  Eye,
  Printer,
  Ban,
  CalendarDays,
  TrendingUp,
  FileText,
  Package as PackageIcon,
  IndianRupee,
  Filter,
  SquarePen,
  Save,
  ScanLine,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useDebounce } from '../hooks/useDebounce';
import useEscapeKey from '../hooks/useEscapeKey';
import { usePagedResource } from '../hooks/usePagedResource';
import {
  loadBills,
  saveBills,
  fetchBillsPage,
  cancelBillOnServer,
  updateBillOnServer,
  PAYMENT_MODES,
  computeLine,
  getTierPercentage,
  billOutstanding,
  type Bill,
  type BillLineItem,
  type BillStatus,
  type PaymentMode,
} from '../services/billingService';
import {
  loadStockMovements,
  saveStockMovements,
  fetchAllStockMovements,
  computeAvailableQuantity,
  type StockMovement,
} from '../services/stockService';
import {
  loadProducts,
  type Product,
} from '../services/productsService';
import {
  downloadBillsAsExcel,
  writeBillsToSeedExcel,
  writeStockMovementsToSeedExcel,
} from '../services/excelService';
import PrinterDialog from '../components/PrinterDialog';
import RecordPaymentDialog, {
  type RecordPaymentTarget,
} from '../components/RecordPaymentDialog';
import '../styles/categories.css';
import '../styles/products.css';
import '../styles/billing.css';
import '../styles/transactions.css';
import '../styles/customers.css';

type DatePreset = 'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'CUSTOM' | 'ALL';
type AmountFilter = 'ANY' | 'GT' | 'LT' | 'BETWEEN';

const Transactions: React.FC = () => {
  const { user, isAdmin } = useAuth();
  const actor = user?.name ?? user?.email ?? 'unknown';

  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  // Filters
  const [datePreset, setDatePreset] = useState<DatePreset>('TODAY');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<PaymentMode | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<BillStatus | 'ALL'>('ALL');
  const [amountFilter, setAmountFilter] = useState<AmountFilter>('ANY');
  // The "draft" values are what the input is currently showing while the
  // user is typing. The "committed" values are what the query actually uses
  // — they only update on blur, Enter, or when the user picks a different
  // amount mode. This avoids firing a request on every keystroke and only
  // re-fetches once the user signals they're done.
  const [amountMin, setAmountMin] = useState('');
  const [amountMax, setAmountMax] = useState('');
  const [committedAmountMin, setCommittedAmountMin] = useState('');
  const [committedAmountMax, setCommittedAmountMax] = useState('');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [refreshKey, setRefreshKey] = useState(0);

  const [previewBill, setPreviewBill] = useState<Bill | null>(null);
  const [printingBill, setPrintingBill] = useState<Bill | null>(null);
  const [editingBill, setEditingBill] = useState<Bill | null>(null);
  const [paymentTarget, setPaymentTarget] =
    useState<RecordPaymentTarget | null>(null);
  const [exporting, setExporting] = useState(false);

  // Close preview / printer dialogs on Escape
  useEscapeKey(() => setPreviewBill(null), !!previewBill && !printingBill);

  /* ───────── Load stock movements and products (one-time) ───────── */
  useEffect(() => {
    let alive = true;
    Promise.all([loadStockMovements(), loadProducts()])
      .then(([m, p]) => {
        if (!alive) return;
        setMovements(m);
        setProducts(p);
      })
      .catch((e) => {
        // eslint-disable-next-line no-console
        console.error('Failed to load stock/products:', e);
      });
    return () => {
      alive = false;
    };
  }, []);

  /* ───────── Compute date range from preset ───────── */
  const dateRange = useMemo<{ from: string | null; to: string | null }>(() => {
    const formatDate = (d: Date, isEnd = false) => {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };
    const today = new Date();
    switch (datePreset) {
      case 'TODAY':
        return { from: formatDate(today), to: formatDate(today) };
      case 'YESTERDAY': {
        const y = new Date(today);
        y.setDate(today.getDate() - 1);
        return { from: formatDate(y), to: formatDate(y) };
      }
      case 'THIS_WEEK': {
        const w = new Date(today);
        const dayOfWeek = (w.getDay() + 6) % 7; // Mon=0
        w.setDate(today.getDate() - dayOfWeek);
        return { from: formatDate(w), to: formatDate(today) };
      }
      case 'THIS_MONTH': {
        const m = new Date(today.getFullYear(), today.getMonth(), 1);
        return { from: formatDate(m), to: formatDate(today) };
      }
      case 'CUSTOM':
        return { from: dateFrom || null, to: dateTo || null };
      case 'ALL':
      default:
        return { from: null, to: null };
    }
  }, [datePreset, dateFrom, dateTo]);

  /* ───────── Build query params for server-side pagination ───────── */
  const billsQuery = useMemo(
    () => {
      // Amount filter — translate the UI's GT / LT / BETWEEN choice into
      // concrete min/max numbers. We auto-swap if the user types min > max
      // for BETWEEN so the range is forgiving instead of silently empty.
      const parseAmount = (raw: string): number | undefined => {
        const trimmed = raw.trim();
        if (!trimmed) return undefined;
        const n = Number(trimmed);
        return Number.isFinite(n) && n >= 0 ? n : undefined;
      };
      let minAmount: number | undefined;
      let maxAmount: number | undefined;
      if (amountFilter === 'GT') {
        minAmount = parseAmount(committedAmountMin);
      } else if (amountFilter === 'LT') {
        maxAmount = parseAmount(committedAmountMax);
      } else if (amountFilter === 'BETWEEN') {
        minAmount = parseAmount(committedAmountMin);
        maxAmount = parseAmount(committedAmountMax);
        if (
          minAmount !== undefined &&
          maxAmount !== undefined &&
          minAmount > maxAmount
        ) {
          [minAmount, maxAmount] = [maxAmount, minAmount];
        }
      }

      return {
        page,
        limit,
        q: debouncedSearch.trim() || undefined,
        from: dateRange.from || undefined,
        to: dateRange.to || undefined,
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        paymentMode: paymentFilter !== 'ALL' ? paymentFilter : undefined,
        minAmount,
        maxAmount,
        _r: refreshKey || undefined,
      };
    },
    [
      page,
      limit,
      debouncedSearch,
      dateRange,
      statusFilter,
      paymentFilter,
      amountFilter,
      committedAmountMin,
      committedAmountMax,
      refreshKey,
    ]
  );

  /* ───────── Fetch paginated bills ───────── */
  const { data: billsPage, loading, error, errorObj } = usePagedResource(
    fetchBillsPage,
    billsQuery
  );

  const bills = billsPage?.items ?? [];
  const totalPages = billsPage?.totalPages ?? 0;
  const totalBills = billsPage?.total ?? 0;

  /* ───────── Summary cards (from current page) ───────── */
  const summary = useMemo(() => {
    let totalSale = 0;
    let totalQty = 0;
    let count = 0;
    for (const b of bills) {
      if (b.status === 'CANCELLED') continue;
      totalSale += b.grandTotal;
      totalQty += b.totalQuantity;
      count += 1;
    }
    const avg = count > 0 ? totalSale / count : 0;
    return { totalSale, totalQty, count, avg };
  }, [bills]);

  /* ───────── Cancel ───────── */
  const cancelBill = async (bill: Bill) => {
    if (bill.status !== 'COMPLETED') return;
    const reason = window.prompt(
      `Cancel bill ${bill.billNumber}? This will return all items to stock.\n\nEnter reason:`,
      ''
    );
    if (reason === null) return;
    const trimmedReason = reason.trim() || 'No reason given';
    try {
      await cancelBillOnServer(bill.id, trimmedReason);
      // Refresh local stock cache from BE — cancel writes IN movements.
      const fresh = await fetchAllStockMovements();
      setMovements(fresh);
      saveStockMovements(fresh);
      if (previewBill?.id === bill.id) setPreviewBill(null);
      // The paginated bills list will refresh on next render via the hook.
      setRefreshKey((k) => k + 1);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Cancel failed');
    }
  };

  /* ───────── Save edited bill ───────── */
  const saveEditedBill = async (
    original: Bill,
    edited: Bill
  ): Promise<void> => {
    if (original.status !== 'COMPLETED') return;
    try {
      // BE re-runs stock corrections atomically.
      const updated = await updateBillOnServer(original.id, {
        billNumber: edited.billNumber,
        date: edited.date,
        customerName: edited.customerName,
        customerMobile: edited.customerMobile,
        isWalkIn: edited.isWalkIn,
        priceTier: edited.priceTier,
        paymentMode: edited.paymentMode,
        status: edited.status,
        items: edited.items,
        subtotal: edited.subtotal,
        totalQuantity: edited.totalQuantity,
        totalDiscount: edited.totalDiscount,
        tax: edited.tax,
        grandTotal: edited.grandTotal,
        paidAmount: edited.paidAmount,
        balance: edited.balance,
      });
      // Refresh stock cache after BE may have written corrections
      const fresh = await fetchAllStockMovements();
      setMovements(fresh);
      saveStockMovements(fresh);
      if (previewBill?.id === updated.id) setPreviewBill(updated);
      setEditingBill(null);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Edit failed');
    }
  };

  /* ───────── Export ───────── */
  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadBillsAsExcel(bills);
    } catch (err) {
      console.error('Export failed:', err);
      alert('Export failed.');
    } finally {
      setExporting(false);
    }
  };

  /* ───────── Helpers ───────── */
  const fmtMoney = (n: number) =>
    n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtDate = (iso: string) => new Date(iso).toLocaleString();
  const fmtShortDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, {
      day: '2-digit',
      month: 'short',
      year: '2-digit',
    });
  };
  const fmtTime = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const resetFilters = () => {
    setDatePreset('TODAY');
    setDateFrom('');
    setDateTo('');
    setPaymentFilter('ALL');
    setStatusFilter('ALL');
    setAmountFilter('ANY');
    setAmountMin('');
    setAmountMax('');
    setCommittedAmountMin('');
    setCommittedAmountMax('');
    setSearch('');
    setPage(1);
  };

  /* Commit the typed amount value into the query. We sanitize the raw
     input here too so a stray "." or empty string doesn't kick off a
     useless re-fetch. Called from onBlur and Enter. */
  const commitAmountMin = () => {
    const cleaned = amountMin.trim();
    if (cleaned !== committedAmountMin) setCommittedAmountMin(cleaned);
  };
  const commitAmountMax = () => {
    const cleaned = amountMax.trim();
    if (cleaned !== committedAmountMax) setCommittedAmountMax(cleaned);
  };

  const datePresetLabels: Array<{ value: DatePreset; label: string }> = [
    { value: 'TODAY', label: 'Today' },
    { value: 'YESTERDAY', label: 'Yesterday' },
    { value: 'THIS_WEEK', label: 'This Week' },
    { value: 'THIS_MONTH', label: 'This Month' },
    { value: 'CUSTOM', label: 'Custom' },
    { value: 'ALL', label: 'All' },
  ];

  const statusLabels: Array<{ value: BillStatus | 'ALL'; label: string }> = [
    { value: 'ALL', label: 'All' },
    { value: 'COMPLETED', label: 'Completed' },
    { value: 'CANCELLED', label: 'Cancelled' },
    { value: 'RETURNED', label: 'Returned' },
  ];

  return (
    <div className="categories transactions-page">
      <div className="categories-header">
        <div className="categories-header-left">
          <div className="categories-header-icon transactions-header-icon">
            <ReceiptText size={32} strokeWidth={2.2} />
          </div>
          <div className="categories-header-text">
            <h1>Transactions</h1>
            <p>All bills, returns and cancellations · search, filter, export</p>
          </div>
        </div>
        <div className="categories-stats">
          <span className="stat-chip">
            Bills <strong>{totalBills}</strong>
          </span>
          {isAdmin && (
            <button
              className="btn-export"
              onClick={handleExport}
              disabled={exporting || bills.length === 0}
            >
              {exporting ? 'Exporting…' : 'Export'}
            </button>
          )}
        </div>
      </div>

      {loading && <div className="categories-status">Loading…</div>}
      {error && (
        <div className="categories-status error">
          {error}
          {errorObj?.requestId && (
            <div style={{ fontSize: '0.85em', marginTop: '0.5em', opacity: 0.7 }}>
              Request ID: {errorObj.requestId}
            </div>
          )}
        </div>
      )}

      {!loading && !error && (
        <>
          {/* ── Summary Cards (sale-value cards hidden from staff) ── */}
          <div className="tx-summary-grid">
            {isAdmin && (
              <div className="tx-summary-card tx-summary-sale">
                <div className="tx-summary-icon">
                  <IndianRupee size={22} />
                </div>
                <div className="tx-summary-body">
                  <span className="tx-summary-label">Total Sale</span>
                  <strong>₹{fmtMoney(summary.totalSale)}</strong>
                </div>
              </div>
            )}
            <div className="tx-summary-card tx-summary-bills">
              <div className="tx-summary-icon">
                <FileText size={22} />
              </div>
              <div className="tx-summary-body">
                <span className="tx-summary-label">Total Bills</span>
                <strong>{summary.count}</strong>
              </div>
            </div>
            <div className="tx-summary-card tx-summary-qty">
              <div className="tx-summary-icon">
                <PackageIcon size={22} />
              </div>
              <div className="tx-summary-body">
                <span className="tx-summary-label">Products Sold</span>
                <strong>{summary.totalQty}</strong>
              </div>
            </div>
            {isAdmin && (
              <div className="tx-summary-card tx-summary-avg">
                <div className="tx-summary-icon">
                  <TrendingUp size={22} />
                </div>
                <div className="tx-summary-body">
                  <span className="tx-summary-label">Avg Bill Value</span>
                  <strong>₹{fmtMoney(summary.avg)}</strong>
                </div>
              </div>
            )}
          </div>

          {/* ── Filters bar ── */}
          <div className="tx-filters">
            <div className="tx-filter-row">
              <div className="search-bar tx-search">
                <Search size={20} />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by bill no, customer, mobile, product or barcode…"
                />
                {search && (
                  <button className="search-clear" onClick={() => setSearch('')}>
                    <X size={16} />
                  </button>
                )}
              </div>

              <button className="tx-reset-btn" onClick={resetFilters} title="Reset all filters">
                <Filter size={14} /> Reset
              </button>
            </div>

            {/* Date presets */}
            <div className="tx-filter-row tx-filter-row-flex">
              <div className="tx-filter-label">
                <CalendarDays size={14} /> Date
              </div>
              <div className="tx-pill-group">
                {datePresetLabels.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    className={`tx-pill ${datePreset === p.value ? 'active' : ''}`}
                    onClick={() => setDatePreset(p.value)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              {datePreset === 'CUSTOM' && (
                <div className="tx-custom-dates">
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    max={dateTo || undefined}
                  />
                  <span>→</span>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    min={dateFrom || undefined}
                  />
                </div>
              )}
            </div>

            {/* Payment + Status */}
            <div className="tx-filter-row tx-filter-row-flex">
              <div className="tx-filter-label">Payment</div>
              <div className="tx-pill-group">
                <button
                  type="button"
                  className={`tx-pill ${paymentFilter === 'ALL' ? 'active' : ''}`}
                  onClick={() => setPaymentFilter('ALL')}
                >
                  All
                </button>
                {PAYMENT_MODES.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    className={`tx-pill ${paymentFilter === m.value ? 'active' : ''}`}
                    onClick={() => setPaymentFilter(m.value)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="tx-filter-label" style={{ marginLeft: 18 }}>Status</div>
              <div className="tx-pill-group">
                {statusLabels.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    className={`tx-pill ${statusFilter === s.value ? 'active' : ''}`}
                    onClick={() => setStatusFilter(s.value)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Amount (admin only — staff can't filter by sale value) */}
            {isAdmin && (
              <div className="tx-filter-row tx-filter-row-flex">
                <div className="tx-filter-label">Amount</div>
                <div className="tx-pill-group">
                  <button
                    type="button"
                    className={`tx-pill ${amountFilter === 'ANY' ? 'active' : ''}`}
                    onClick={() => {
                      setAmountFilter('ANY');
                      setAmountMin('');
                      setAmountMax('');
                      setCommittedAmountMin('');
                      setCommittedAmountMax('');
                    }}
                  >
                    Any
                  </button>
                  <button
                    type="button"
                    className={`tx-pill ${amountFilter === 'GT' ? 'active' : ''}`}
                    onClick={() => setAmountFilter('GT')}
                  >
                    &gt; min
                  </button>
                  <button
                    type="button"
                    className={`tx-pill ${amountFilter === 'LT' ? 'active' : ''}`}
                    onClick={() => setAmountFilter('LT')}
                  >
                    &lt; max
                  </button>
                  <button
                    type="button"
                    className={`tx-pill ${amountFilter === 'BETWEEN' ? 'active' : ''}`}
                    onClick={() => setAmountFilter('BETWEEN')}
                  >
                    Between
                  </button>
                </div>
                {(amountFilter === 'GT' || amountFilter === 'BETWEEN') && (
                  <div className="tx-amount-input">
                    <span>₹</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={amountMin}
                      placeholder="Min"
                      onChange={(e) => setAmountMin(e.target.value.replace(/[^\d.]/g, ''))}
                      onBlur={commitAmountMin}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitAmountMin();
                        }
                      }}
                    />
                  </div>
                )}
                {(amountFilter === 'LT' || amountFilter === 'BETWEEN') && (
                  <div className="tx-amount-input">
                    <span>₹</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={amountMax}
                      placeholder="Max"
                      onChange={(e) => setAmountMax(e.target.value.replace(/[^\d.]/g, ''))}
                      onBlur={commitAmountMax}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitAmountMax();
                        }
                      }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ── Bill table ── */}
          {bills.length === 0 ? (
            <div className="categories-status">No bills match your filters.</div>
          ) : (
            <>
              <div className="table-wrapper">
                <table className="data-table tx-table">
                  <thead>
                    <tr>
                      <th className="col-billno">Bill No</th>
                      <th className="col-date">Date</th>
                      <th className="col-customer">Customer</th>
                      <th className="col-by">Cashier</th>
                      <th className="col-items">Items</th>
                      {isAdmin && <th className="col-amount">Amount</th>}
                      <th className="col-payment">Payment</th>
                      <th className="col-status">Status</th>
                      <th className="col-by">Edited By</th>
                      <th className="col-by">Cancelled By</th>
                      <th className="col-actions">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bills.map((b) => (
                      <tr
                        key={b.id}
                        className={b.status === 'CANCELLED' ? 'tx-row-cancelled' : ''}
                      >
                        <td className="col-billno">
                          <button
                            className="tx-bill-link"
                            onClick={() => setPreviewBill(b)}
                            title="View bill"
                          >
                            {b.billNumber}
                          </button>
                        </td>
                        <td className="col-date">
                          <div className="tx-date-stack">
                            <span>{fmtShortDate(b.date)}</span>
                            <small>{fmtTime(b.date)}</small>
                          </div>
                        </td>
                        <td className="col-customer">
                          <div className="tx-cust-stack">
                            <span>{b.customerName}</span>
                            {b.customerMobile && <small>{b.customerMobile}</small>}
                          </div>
                        </td>
                        <td className="col-by">
                          <div className="tx-by-stack">
                            <span>{b.createdBy || '—'}</span>
                          </div>
                        </td>
                        <td className="col-items">{b.items.length}</td>
                        {isAdmin && (
                          <td className="col-amount">
                            <strong>₹{fmtMoney(b.grandTotal)}</strong>
                          </td>
                        )}
                        <td className="col-payment">
                          <span className={`pay-tag pay-${b.paymentMode.toLowerCase()}`}>
                            {b.paymentMode}
                          </span>
                        </td>
                        <td className="col-status">
                          <span className={`status-tag status-${b.status.toLowerCase()}`}>
                            {b.status}
                          </span>
                        </td>
                        <td className="col-by">
                          {b.lastEditedBy ? (
                            <div className="tx-by-stack">
                              <span>{b.lastEditedBy}</span>
                              {b.lastEditedAt && (
                                <small>{fmtShortDate(b.lastEditedAt)}</small>
                              )}
                            </div>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td className="col-by">
                          {b.status === 'CANCELLED' && b.cancelledBy ? (
                            <div className="tx-by-stack">
                              <span>{b.cancelledBy}</span>
                              {b.cancelledAt && (
                                <small>{fmtShortDate(b.cancelledAt)}</small>
                              )}
                            </div>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td className="col-actions">
                          <div className="row-actions">
                            <button
                              className="action-btn edit"
                              title="View bill"
                              onClick={() => setPreviewBill(b)}
                            >
                              <Eye size={20} strokeWidth={2.4} />
                            </button>
                            {b.status === 'COMPLETED' && (
                              <button
                                className="action-btn edit"
                                title="Edit bill"
                                onClick={() => setEditingBill(b)}
                              >
                                <SquarePen size={20} strokeWidth={2.4} />
                              </button>
                            )}
                            <button
                              className="action-btn print"
                              title="Print bill"
                              onClick={() => setPrintingBill(b)}
                            >
                              <Printer size={20} strokeWidth={2.4} />
                            </button>
                            {b.status === 'COMPLETED' &&
                              billOutstanding(b) > 0 && (
                                <button
                                  className="action-btn print"
                                  title={`Record payment · ₹${billOutstanding(b).toFixed(2)} due`}
                                  onClick={() =>
                                    setPaymentTarget({
                                      refType: 'BILL',
                                      refId: b.id,
                                      refNumber: b.billNumber,
                                      partyName: b.customerName,
                                      grandTotal: b.grandTotal,
                                      alreadyPaid: b.paidAmount,
                                      suggestedMethod:
                                        b.paymentMode === 'MIXED'
                                          ? 'CASH'
                                          : b.paymentMode,
                                    })
                                  }
                                >
                                  <IndianRupee size={20} strokeWidth={2.4} />
                                </button>
                              )}
                            {b.status === 'COMPLETED' && (
                              <button
                                className="action-btn delete"
                                title="Cancel bill"
                                onClick={() => cancelBill(b)}
                              >
                                <Ban size={20} strokeWidth={2.4} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination controls */}
              {totalPages > 1 && (
                <div className="pagination-controls" style={{ marginTop: '1.5em', textAlign: 'center' }}>
                  <button
                    onClick={() => setPage(Math.max(1, page - 1))}
                    disabled={page === 1}
                    style={{ marginRight: '0.5em' }}
                  >
                    ← Previous
                  </button>
                  <span style={{ margin: '0 1em' }}>
                    Page {page} of {totalPages}
                  </span>
                  <button
                    onClick={() => setPage(Math.min(totalPages, page + 1))}
                    disabled={page === totalPages}
                    style={{ marginLeft: '0.5em' }}
                  >
                    Next →
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* ── Bill preview modal ── */}
      {previewBill && (
        <div
          className="modal-backdrop invoice-backdrop"
          onClick={() => setPreviewBill(null)}
        >
          <div
            className="invoice-shell"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="invoice-toolbar">
              <div className="invoice-toolbar-left">
                <ReceiptText size={20} />
                Bill {previewBill.billNumber}
                <span className={`status-tag status-${previewBill.status.toLowerCase()}`}>
                  {previewBill.status}
                </span>
              </div>
              <div className="invoice-toolbar-right">
                {previewBill.status === 'COMPLETED' && (
                  <button
                    className="btn-export"
                    onClick={() => cancelBill(previewBill)}
                    title="Cancel this bill"
                  >
                    <Ban size={16} /> Cancel
                  </button>
                )}
                <button className="btn-add" onClick={() => setPreviewBill(null)}>
                  Close
                </button>
              </div>
            </div>

            <div className="invoice" id="invoice-print-area">
              <div className="invoice-head">
                <h2>INVOICE</h2>
                <div className="invoice-meta">
                  <div>
                    <span>Bill No</span>
                    <strong>{previewBill.billNumber}</strong>
                  </div>
                  <div>
                    <span>Date</span>
                    <strong>{fmtDate(previewBill.date)}</strong>
                  </div>
                  <div>
                    <span>Customer</span>
                    <strong>{previewBill.customerName}</strong>
                  </div>
                  {previewBill.customerMobile && (
                    <div>
                      <span>Mobile</span>
                      <strong>{previewBill.customerMobile}</strong>
                    </div>
                  )}
                  <div>
                    <span>Payment</span>
                    <strong>{previewBill.paymentMode}</strong>
                  </div>
                  <div>
                    <span>Cashier</span>
                    <strong>{previewBill.createdBy}</strong>
                  </div>
                </div>
              </div>

              <table className="invoice-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Product</th>
                    <th>Qty</th>
                    {isAdmin && <th>MRP</th>}
                    {isAdmin && <th>Disc %</th>}
                    {isAdmin && <th>Final</th>}
                    {isAdmin && <th>Line Total</th>}
                  </tr>
                </thead>
                <tbody>
                  {previewBill.items.map((it, idx) => (
                    <tr key={idx}>
                      <td>{idx + 1}</td>
                      <td>{it.productName}</td>
                      <td>{it.quantity}</td>
                      {isAdmin && <td>₹{fmtMoney(it.mrp)}</td>}
                      {isAdmin && <td>{it.percentage}%</td>}
                      {isAdmin && <td>₹{fmtMoney(it.finalPrice)}</td>}
                      {isAdmin && <td>₹{fmtMoney(it.lineTotal)}</td>}
                    </tr>
                  ))}
                </tbody>
                {isAdmin && (
                  <tfoot>
                    <tr>
                      <td colSpan={6} className="ta-right">Subtotal</td>
                      <td>₹{fmtMoney(previewBill.subtotal)}</td>
                    </tr>
                    <tr>
                      <td colSpan={6} className="ta-right">Total Quantity</td>
                      <td>{previewBill.totalQuantity}</td>
                    </tr>
                    <tr>
                      <td colSpan={6} className="ta-right">Total Discount</td>
                      <td>−₹{fmtMoney(previewBill.totalDiscount)}</td>
                    </tr>
                    <tr className="grand-row">
                      <td colSpan={6} className="ta-right">Grand Total</td>
                      <td>₹{fmtMoney(previewBill.grandTotal)}</td>
                    </tr>
                    {previewBill.paidAmount > 0 && (
                      <>
                        <tr>
                          <td colSpan={6} className="ta-right">Paid ({previewBill.paymentMode})</td>
                          <td>₹{fmtMoney(previewBill.paidAmount)}</td>
                        </tr>
                        {previewBill.balance !== 0 && (
                          <tr>
                            <td colSpan={6} className="ta-right">
                              {previewBill.balance > 0 ? 'Change Returned' : 'Balance Due'}
                            </td>
                            <td>₹{fmtMoney(Math.abs(previewBill.balance))}</td>
                          </tr>
                        )}
                      </>
                    )}
                  </tfoot>
                )}
              </table>

              {previewBill.status === 'CANCELLED' && (
                <div className="invoice-cancel-banner">
                  <Ban size={18} />
                  <div>
                    <strong>Cancelled</strong> on {fmtDate(previewBill.cancelledAt)} by {previewBill.cancelledBy}
                    {previewBill.cancelReason && <> · "{previewBill.cancelReason}"</>}
                  </div>
                </div>
              )}

              <div className="invoice-foot">
                <span>Thank you for your business</span>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* ── Printer dialog (paper size + device chooser) ── */}
      {printingBill && (
        <PrinterDialog
          bill={printingBill}
          onClose={() => setPrintingBill(null)}
        />
      )}
      {/* ── Edit bill dialog ── */}
      {editingBill && (
        <EditBillDialog
          bill={editingBill}
          products={products}
          movements={movements}
          onClose={() => setEditingBill(null)}
          onSave={(updated) => saveEditedBill(editingBill, updated)}
        />
      )}

      <RecordPaymentDialog
        target={paymentTarget}
        onClose={() => setPaymentTarget(null)}
        onSaved={() => {
          setPaymentTarget(null);
          // Bills list is paginated server-side; bumping refreshKey forces
          // a refetch so the new outstanding shows up immediately.
          setRefreshKey((k) => k + 1);
        }}
      />
    </div>
  );
};

export default Transactions;

/* ============================================
   EDIT BILL DIALOG
   ============================================ */

interface EditBillDialogProps {
  bill: Bill;
  products: Product[];
  movements: StockMovement[];
  onClose: () => void;
  onSave: (updated: Bill) => Promise<void> | void;
}

interface EditLine extends BillLineItem {
  uid: string;
}

const EditBillDialog: React.FC<EditBillDialogProps> = ({
  bill, products, movements, onClose, onSave,
}) => {
  const scanRef = React.useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<EditLine[]>(() =>
    bill.items.map((it, i) => ({
      ...it,
      uid: `el_${i}_${Math.random().toString(36).slice(2, 7)}`,
    }))
  );
  const [customerName, setCustomerName] = useState(bill.customerName);
  const [customerMobile, setCustomerMobile] = useState(bill.customerMobile);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(bill.paymentMode);
  const [paidAmount, setPaidAmount] = useState(String(bill.paidAmount));
  const [searchTerm, setSearchTerm] = useState('');
  const [scanCode, setScanCode] = useState('');
  const debouncedSearch = useDebounce(searchTerm, 200);
  const [showResults, setShowResults] = useState(false);
  const [saving, setSaving] = useState(false);

  useEscapeKey(onClose);

  const fmt = (n: number) =>
    n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const stockOf = (p: Product) => computeAvailableQuantity(p, movements);

  const addProduct = (p: Product) => {
    setItems((curr) => {
      const existing = curr.find((c) => c.productId === p.id);
      if (existing) {
        const newQty = existing.quantity + 1;
        const calc = computeLine(existing.mrp, existing.percentage, newQty);
        return curr.map((c) =>
          c.uid === existing.uid ? { ...c, quantity: newQty, ...calc } : c
        );
      }
      const pct = getTierPercentage(p, bill.priceTier);
      const calc = computeLine(p.mrp, pct, 1);
      return [
        ...curr,
        {
          uid: `el_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          productId: p.id, productName: p.name, barcode: p.barcode,
          mrp: p.mrp, percentage: pct, quantity: 1, ...calc,
        },
      ];
    });
    setSearchTerm(''); setShowResults(false); setScanCode('');
    setTimeout(() => scanRef.current?.focus(), 50);
  };

  const handleScan = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const code = scanCode.trim();
    if (!code) return;
    const match = products.find(
      (p) => !p.isDeleted && p.barcode && (p.barcode === code || code.includes(p.barcode))
    );
    if (match) { addProduct(match); }
    else { setSearchTerm(code); setShowResults(true); setScanCode(''); }
  };

  const searchResults = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter((p) => !p.isDeleted)
      .filter((p) =>
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [products, debouncedSearch]);

  const updateLine = (uid: string, patch: Partial<EditLine>) => {
    setItems((curr) =>
      curr.map((c) => {
        if (c.uid !== uid) return c;
        const merged: EditLine = { ...c, ...patch };
        const qty = Math.max(0, Number(merged.quantity) || 0);
        const pct = Math.min(100, Math.max(0, Number(merged.percentage) || 0));
        const calc = computeLine(merged.mrp, pct, qty);
        return { ...merged, quantity: qty, percentage: pct, ...calc };
      })
    );
  };

  const removeLine = (uid: string) =>
    setItems((curr) => curr.filter((c) => c.uid !== uid));

  const totals = useMemo(() => {
    const subtotal = items.reduce((s, it) => s + it.mrp * it.quantity, 0);
    const totalDiscount = items.reduce((s, it) => s + (it.mrp - it.finalPrice) * it.quantity, 0);
    const totalQuantity = items.reduce((s, it) => s + it.quantity, 0);
    const grandTotal = items.reduce((s, it) => s + it.lineTotal, 0);
    return { subtotal, totalDiscount, totalQuantity, grandTotal };
  }, [items]);

  const handleSave = async () => {
    if (items.length === 0) { alert('At least one item is required.'); return; }
    const numPaid = paidAmount.trim() === '' ? totals.grandTotal : Math.max(0, Number(paidAmount) || 0);
    const cleanItems: BillLineItem[] = items.map(({ uid: _uid, ...rest }) => rest);
    const updated: Bill = {
      ...bill,
      customerName: customerName.trim() || 'Walk-in',
      customerMobile: customerMobile.trim(),
      paymentMode, items: cleanItems,
      subtotal: totals.subtotal, totalQuantity: totals.totalQuantity,
      totalDiscount: totals.totalDiscount, grandTotal: totals.grandTotal,
      paidAmount: numPaid, balance: numPaid - totals.grandTotal,
    };
    setSaving(true);
    try { await onSave(updated); } finally { setSaving(false); }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="eb-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>

        {/* Header */}
        <div className="eb-header">
          <div>
            <h3>Edit Bill <span className="eb-billno">{bill.billNumber}</span></h3>
            <p>Created by <strong>{bill.createdBy}</strong> · stock syncs on save</p>
          </div>
          <button className="eb-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        {/* Body */}
        <div className="eb-body">

          {/* Meta row */}
          <div className="eb-meta">
            <label className="eb-field">
              <span>Customer</span>
              <input type="text" value={customerName}
                onChange={(e) => setCustomerName(e.target.value)} placeholder="Walk-in" />
            </label>
            <label className="eb-field">
              <span>Mobile</span>
              <input type="text" inputMode="tel" value={customerMobile}
                onChange={(e) => setCustomerMobile(e.target.value.replace(/[^\d+]/g, ''))} placeholder="—" />
            </label>
            <label className="eb-field">
              <span>Payment</span>
              <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}>
                {PAYMENT_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </label>
            <label className="eb-field">
              <span>Paid (₹)</span>
              <input type="text" inputMode="decimal" value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value.replace(/[^\d.]/g, ''))}
                placeholder={fmt(totals.grandTotal)} />
            </label>
          </div>

          {/* Scan + Search */}
          <div className="eb-scan-row">
            <div className="eb-input-box">
              <ScanLine size={15} className="eb-input-icon" />
              <input ref={scanRef} type="text" value={scanCode}
                placeholder="Scan barcode + Enter…"
                onChange={(e) => setScanCode(e.target.value)}
                onKeyDown={handleScan} />
            </div>
            <div className="eb-input-box eb-search-box">
              <Search size={15} className="eb-input-icon" />
              <input type="text" value={searchTerm}
                placeholder="Search product by name, barcode or category…"
                onChange={(e) => { setSearchTerm(e.target.value); setShowResults(true); }}
                onFocus={() => setShowResults(true)} />
              {searchTerm && (
                <button className="eb-clear" onClick={() => { setSearchTerm(''); setShowResults(false); }}>
                  <X size={13} />
                </button>
              )}
              {showResults && searchTerm.trim() && (
                <div className="eb-popover">
                  {searchResults.length === 0
                    ? <div className="eb-popover-empty">No matches</div>
                    : <ul>
                        {searchResults.map((p) => {
                          const stock = stockOf(p);
                          return (
                            <li key={p.id}>
                              <button type="button" onClick={() => addProduct(p)}>
                                <span className="eb-pop-name">
                                  <strong>{p.name}</strong>
                                  <small>{p.categoryName}{p.barcode ? ` · ${p.barcode}` : ''}</small>
                                </span>
                                <span className="eb-pop-right">
                                  <span className="eb-pop-mrp">₹{fmt(p.mrp)}</span>
                                  <span className={`eb-pop-stock${stock <= 0 ? ' oos' : ''}`}>
                                    {stock <= 0 ? 'OOS' : `${stock} left`}
                                  </span>
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                  }
                </div>
              )}
            </div>
          </div>

          {/* Cart table */}
          <div className="eb-cart">
            <div className="eb-cart-head">
              <ReceiptText size={15} />
              <span>Cart · {items.length} {items.length === 1 ? 'item' : 'items'} · {totals.totalQuantity} qty</span>
            </div>
            {items.length === 0
              ? <div className="eb-empty">Scan or search a product to add it.</div>
              : <div className="eb-table-wrap">
                  <table className="eb-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Product</th>
                        <th className="ta-r">MRP</th>
                        <th className="ta-c">Disc %</th>
                        <th className="ta-r">Price</th>
                        <th className="ta-c">Qty</th>
                        <th className="ta-r">Total</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((it, idx) => (
                        <tr key={it.uid}>
                          <td className="eb-td-num">{idx + 1}</td>
                          <td className="eb-td-name">
                            <strong>{it.productName}</strong>
                            {it.barcode && <small>{it.barcode}</small>}
                          </td>
                          <td className="ta-r eb-td-val">₹{fmt(it.mrp)}</td>
                          <td className="ta-c">
                            <input className="eb-num-input" type="number" min={0} max={100}
                              value={it.percentage}
                              onChange={(e) => updateLine(it.uid, { percentage: Number(e.target.value) })} />
                          </td>
                          <td className="ta-r eb-td-val">₹{fmt(it.finalPrice)}</td>
                          <td className="ta-c">
                            <div className="eb-stepper">
                              <button type="button"
                                onClick={() => updateLine(it.uid, { quantity: Math.max(0, it.quantity - 1) })}>−</button>
                              <input className="eb-num-input eb-qty-input" type="number" min={0}
                                value={it.quantity}
                                onChange={(e) => updateLine(it.uid, { quantity: Number(e.target.value) })} />
                              <button type="button"
                                onClick={() => updateLine(it.uid, { quantity: it.quantity + 1 })}>+</button>
                            </div>
                          </td>
                          <td className="ta-r eb-td-total">₹{fmt(it.lineTotal)}</td>
                          <td>
                            <button className="eb-remove" title="Remove" onClick={() => removeLine(it.uid)}>
                              <X size={14} strokeWidth={2.8} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
            }
          </div>
        </div>

        {/* Footer */}
        <div className="eb-footer">
          <div className="eb-summary">
            <div className="eb-sum-row"><span>Subtotal</span><span>₹{fmt(totals.subtotal)}</span></div>
            <div className="eb-sum-row"><span>Discount</span><span className="eb-disc-val">−₹{fmt(totals.totalDiscount)}</span></div>
            <div className="eb-sum-row eb-grand"><span>Grand Total</span><strong>₹{fmt(totals.grandTotal)}</strong></div>
          </div>
          <div className="eb-btns">
            <button className="pd-btn pd-btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
            <button className="pd-btn pd-btn-primary" onClick={handleSave} disabled={saving || items.length === 0}>
              <Save size={15} />{saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
