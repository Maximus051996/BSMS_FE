/**
 * Cash Flow page — the unified ledger view.
 *
 * Shows three things:
 *   1. A KPI strip with IN / OUT / NET for the current date range.
 *   2. A filterable table of every payment (debounced search, no per-key
 *      requests).
 *   3. A "Record Payment" entry point. Most payments are recorded from the
 *      Bill / Purchase detail screens, but bookkeepers occasionally need
 *      to log an off-document collection — for now we keep that path inside
 *      the bill / purchase context to avoid creating dangling refs.
 *
 * Admin-only. Staff don't need to see cash totals.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  IndianRupee,
  Search,
  X,
  CalendarDays,
  Filter,
  RefreshCw,
} from 'lucide-react';
import { useDebounce } from '../hooks/useDebounce';
import { usePagedResource } from '../hooks/usePagedResource';
import {
  fetchPaymentsPage,
  fetchPaymentsSummary,
  type Payment,
  type PaymentKind,
  type PaymentRefType,
  type PaymentMethod,
  PAYMENT_METHOD_OPTIONS,
} from '../services/paymentsService';
import '../styles/categories.css';
import '../styles/cash-flow.css';

type DatePreset = 'TODAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'CUSTOM' | 'ALL';

const fmtMoney = (n: number) =>
  n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const fmtDate = (iso: string) => new Date(iso).toLocaleString();
const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  });

const datePresetLabels: Array<{ value: DatePreset; label: string }> = [
  { value: 'TODAY', label: 'Today' },
  { value: 'THIS_WEEK', label: 'This Week' },
  { value: 'THIS_MONTH', label: 'This Month' },
  { value: 'CUSTOM', label: 'Custom' },
  { value: 'ALL', label: 'All' },
];

const CashFlow: React.FC = () => {
  const [datePreset, setDatePreset] = useState<DatePreset>('THIS_MONTH');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [kindFilter, setKindFilter] = useState<PaymentKind | 'ALL'>('ALL');
  const [refTypeFilter, setRefTypeFilter] = useState<PaymentRefType | 'ALL'>('ALL');
  const [methodFilter, setMethodFilter] = useState<PaymentMethod | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);

  /* Compute the date range from the chosen preset. We send YYYY-MM-DD to the
     BE, which compares on the date portion of the timestamp. */
  const dateRange = useMemo<{ from: string | null; to: string | null }>(() => {
    const fmt = (d: Date) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${dd}`;
    };
    const today = new Date();
    switch (datePreset) {
      case 'TODAY':
        return { from: fmt(today), to: fmt(today) };
      case 'THIS_WEEK': {
        const w = new Date(today);
        const dow = (w.getDay() + 6) % 7;
        w.setDate(today.getDate() - dow);
        return { from: fmt(w), to: fmt(today) };
      }
      case 'THIS_MONTH': {
        const m = new Date(today.getFullYear(), today.getMonth(), 1);
        return { from: fmt(m), to: fmt(today) };
      }
      case 'CUSTOM':
        return { from: dateFrom || null, to: dateTo || null };
      case 'ALL':
      default:
        return { from: null, to: null };
    }
  }, [datePreset, dateFrom, dateTo]);

  /* Paginated payment list. */
  const query = useMemo(
    () => ({
      page,
      limit: 50,
      q: debouncedSearch.trim() || undefined,
      from: dateRange.from || undefined,
      to: dateRange.to || undefined,
      kind: kindFilter !== 'ALL' ? kindFilter : undefined,
      refType: refTypeFilter !== 'ALL' ? refTypeFilter : undefined,
      method: methodFilter !== 'ALL' ? methodFilter : undefined,
      _r: refreshKey || undefined,
    }),
    [page, debouncedSearch, dateRange, kindFilter, refTypeFilter, methodFilter, refreshKey]
  );

  const { data: pageData, loading, error } = usePagedResource(
    fetchPaymentsPage,
    query
  );

  /* Aggregate totals come from a separate endpoint so they reflect the full
     filtered range, not just the current page. We refetch when the date
     range or refresh key changes. */
  const [summary, setSummary] = useState<{ totalIn: number; totalOut: number; net: number }>({
    totalIn: 0,
    totalOut: 0,
    net: 0,
  });
  useEffect(() => {
    let alive = true;
    fetchPaymentsSummary({
      from: dateRange.from || undefined,
      to: dateRange.to || undefined,
    })
      .then((s) => {
        if (alive) setSummary(s);
      })
      .catch(() => {
        if (alive) setSummary({ totalIn: 0, totalOut: 0, net: 0 });
      });
    return () => {
      alive = false;
    };
  }, [dateRange, refreshKey]);

  const items: Payment[] = pageData?.items ?? [];
  const totalPages = pageData?.totalPages ?? 0;

  const resetFilters = () => {
    setDatePreset('THIS_MONTH');
    setDateFrom('');
    setDateTo('');
    setKindFilter('ALL');
    setRefTypeFilter('ALL');
    setMethodFilter('ALL');
    setSearch('');
    setPage(1);
  };

  return (
    <div className="categories cash-flow-page">
      <div className="categories-header">
        <div className="categories-header-left">
          <div className="categories-header-icon cf-header-icon">
            <Wallet size={32} strokeWidth={2.2} />
          </div>
          <div className="categories-header-text">
            <h1>Cash Flow</h1>
            <p>Money moving in and out · per-bill and per-purchase ledger</p>
          </div>
        </div>
        <div className="categories-stats">
          <button
            type="button"
            className="btn-export"
            onClick={() => setRefreshKey((k) => k + 1)}
            title="Refresh"
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      {/* KPI strip */}
      <div className="cf-kpi-grid">
        <div className="cf-kpi cf-kpi-in">
          <div className="cf-kpi-icon">
            <TrendingUp size={20} />
          </div>
          <div>
            <span className="cf-kpi-label">Cash In</span>
            <strong>₹{fmtMoney(summary.totalIn)}</strong>
          </div>
        </div>
        <div className="cf-kpi cf-kpi-out">
          <div className="cf-kpi-icon">
            <TrendingDown size={20} />
          </div>
          <div>
            <span className="cf-kpi-label">Cash Out</span>
            <strong>₹{fmtMoney(summary.totalOut)}</strong>
          </div>
        </div>
        <div className={`cf-kpi cf-kpi-net ${summary.net < 0 ? 'is-negative' : ''}`}>
          <div className="cf-kpi-icon">
            <IndianRupee size={20} />
          </div>
          <div>
            <span className="cf-kpi-label">Net Flow</span>
            <strong>
              {summary.net < 0 ? '-' : ''}₹{fmtMoney(Math.abs(summary.net))}
            </strong>
          </div>
        </div>
      </div>

      {/* Filter bar */}
      <div className="tx-filters">
        <div className="tx-filter-row">
          <div className="search-bar tx-search">
            <Search size={20} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by bill/purchase no, party name, note…"
            />
            {search && (
              <button className="search-clear" onClick={() => setSearch('')}>
                <X size={16} />
              </button>
            )}
          </div>
          <button className="tx-reset-btn" onClick={resetFilters}>
            <Filter size={14} /> Reset
          </button>
        </div>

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

        <div className="tx-filter-row tx-filter-row-flex">
          <div className="tx-filter-label">Direction</div>
          <div className="tx-pill-group">
            {(['ALL', 'IN', 'OUT'] as const).map((k) => (
              <button
                key={k}
                type="button"
                className={`tx-pill ${kindFilter === k ? 'active' : ''}`}
                onClick={() => setKindFilter(k as PaymentKind | 'ALL')}
              >
                {k === 'ALL' ? 'All' : k === 'IN' ? 'Cash In' : 'Cash Out'}
              </button>
            ))}
          </div>

          <div className="tx-filter-label" style={{ marginLeft: 18 }}>
            Source
          </div>
          <div className="tx-pill-group">
            {(['ALL', 'BILL', 'PURCHASE'] as const).map((rt) => (
              <button
                key={rt}
                type="button"
                className={`tx-pill ${refTypeFilter === rt ? 'active' : ''}`}
                onClick={() => setRefTypeFilter(rt as PaymentRefType | 'ALL')}
              >
                {rt === 'ALL' ? 'All' : rt === 'BILL' ? 'Bills' : 'Purchases'}
              </button>
            ))}
          </div>

          <div className="tx-filter-label" style={{ marginLeft: 18 }}>
            Method
          </div>
          <div className="tx-pill-group">
            <button
              type="button"
              className={`tx-pill ${methodFilter === 'ALL' ? 'active' : ''}`}
              onClick={() => setMethodFilter('ALL')}
            >
              All
            </button>
            {PAYMENT_METHOD_OPTIONS.map((m) => (
              <button
                key={m.value}
                type="button"
                className={`tx-pill ${methodFilter === m.value ? 'active' : ''}`}
                onClick={() => setMethodFilter(m.value)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading && <div className="categories-status">Loading…</div>}
      {error && <div className="categories-status error">{error}</div>}

      {!loading && !error && (
        <>
          {items.length === 0 ? (
            <div className="categories-status">
              No payments match these filters.
            </div>
          ) : (
            <div className="table-wrapper">
              <table className="data-table cf-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Direction</th>
                    <th>Source</th>
                    <th>Reference</th>
                    <th>Party</th>
                    <th>Method</th>
                    <th className="ta-right">Amount</th>
                    <th>Recorded By</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((p) => (
                    <tr
                      key={p.id}
                      className={p.kind === 'IN' ? 'cf-row-in' : 'cf-row-out'}
                    >
                      <td title={fmtDate(p.date)}>{fmtDay(p.date)}</td>
                      <td>
                        <span
                          className={`cf-pill cf-pill-${p.kind.toLowerCase()}`}
                        >
                          {p.kind === 'IN' ? 'In' : 'Out'}
                        </span>
                      </td>
                      <td>
                        <span className="cf-source">{p.refType}</span>
                      </td>
                      <td className="cf-ref">{p.refNumber || '—'}</td>
                      <td>{p.partyName || '—'}</td>
                      <td>{p.method.replace('_', ' ')}</td>
                      <td className="ta-right">
                        <strong
                          className={p.kind === 'IN' ? 'cf-amt-in' : 'cf-amt-out'}
                        >
                          {p.kind === 'IN' ? '+' : '−'}₹{fmtMoney(p.amount)}
                        </strong>
                      </td>
                      <td>{p.createdBy || '—'}</td>
                      <td className="cf-note">
                        {p.note || <span className="muted">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <div
              className="pagination-controls"
              style={{ marginTop: '1.5em', textAlign: 'center' }}
            >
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
    </div>
  );
};

export default CashFlow;
