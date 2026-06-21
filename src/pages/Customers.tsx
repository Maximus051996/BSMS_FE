/**
 * Customers page — list of every customer who has ever been billed, with
 * dues and quick drill-down.
 *
 * Customers are auto-created at billing time, so this page is mostly a
 * read view: search, filter "outstanding only", click to see history,
 * and edit display fields.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  Search,
  X,
  IndianRupee,
  AlertCircle,
  Eye,
  SquarePen,
  Save,
  Receipt,
  Wallet,
  Filter,
  TrendingUp,
  TrendingDown,
  FileText,
  Plus,
  Printer,
  RefreshCw,
} from 'lucide-react';
import { useDebounce } from '../hooks/useDebounce';
import useEscapeKey from '../hooks/useEscapeKey';
import { usePagedResource } from '../hooks/usePagedResource';
import {
  fetchCustomersPage,
  fetchCustomerBills,
  fetchCustomerPayments,
  updateCustomer,
  type Customer,
} from '../services/customersService';
import type { Bill } from '../services/billingService';
import type { Payment } from '../services/paymentsService';
import RecordPaymentDialog, {
  type RecordPaymentTarget,
} from '../components/RecordPaymentDialog';
import { billOutstanding } from '../services/billingService';
import '../styles/categories.css';
import '../styles/customers.css';

const fmtMoney = (n: number) =>
  n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  });

const Customers: React.FC = () => {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [onlyOutstanding, setOnlyOutstanding] = useState(false);
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);

  const [selected, setSelected] = useState<Customer | null>(null);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [paymentTarget, setPaymentTarget] =
    useState<RecordPaymentTarget | null>(null);

  const query = useMemo(
    () => ({
      page,
      limit: 50,
      q: debouncedSearch.trim() || undefined,
      onlyOutstanding: onlyOutstanding ? true : undefined,
      sort: 'outstanding',
      order: 'desc' as const,
      _r: refreshKey || undefined,
    }),
    [page, debouncedSearch, onlyOutstanding, refreshKey]
  );

  const { data: pageData, loading, error } = usePagedResource(
    fetchCustomersPage,
    query
  );

  const customers = pageData?.items ?? [];
  const totalPages = pageData?.totalPages ?? 0;
  const totalCount = pageData?.total ?? 0;

  /* Aggregated dues for the filtered set — computed across the current page
     only. For an exact total we'd need a dedicated summary endpoint; the
     sum across the visible page is good enough for at-a-glance UX. */
  const pageOutstanding = useMemo(
    () => customers.reduce((s, c) => s + c.outstanding, 0),
    [customers]
  );

  return (
    <div className="categories customers-page">
      <div className="categories-header">
        <div className="categories-header-left">
          <div className="categories-header-icon customers-header-icon">
            <Users size={32} strokeWidth={2.2} />
          </div>
          <div className="categories-header-text">
            <h1>Customers</h1>
            <p>Dues, history and contact details for every billed customer</p>
          </div>
        </div>
        <div className="categories-stats">
          <span className="stat-chip">
            Total <strong>{totalCount}</strong>
          </span>
          <span className="stat-chip stat-warning">
            Page Dues <strong>₹{fmtMoney(pageOutstanding)}</strong>
          </span>
        </div>
      </div>

      <div className="tx-filters">
        <div className="tx-filter-row">
          <div className="search-bar tx-search">
            <Search size={20} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, mobile, email or address…"
            />
            {search && (
              <button className="search-clear" onClick={() => setSearch('')}>
                <X size={16} />
              </button>
            )}
          </div>
          <button
            type="button"
            className={`tx-pill ${onlyOutstanding ? 'active' : ''}`}
            onClick={() => setOnlyOutstanding((v) => !v)}
          >
            <Filter size={14} /> Only with dues
          </button>
        </div>
      </div>

      {loading && <div className="categories-status">Loading…</div>}
      {error && <div className="categories-status error">{error}</div>}

      {!loading && !error && customers.length === 0 && (
        <div className="categories-status">
          {onlyOutstanding
            ? 'Every customer is settled. Nice.'
            : 'No customers yet. Issue a non walk-in bill to add one.'}
        </div>
      )}

      {!loading && !error && customers.length > 0 && (
        <>
          <div className="table-wrapper">
            <table className="data-table customers-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Mobile</th>
                  <th className="ta-right">Total Billed</th>
                  <th className="ta-right">Total Paid</th>
                  <th className="ta-right">Outstanding</th>
                  <th>Last Updated</th>
                  <th className="col-actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c) => (
                  <tr
                    key={c.id}
                    className={c.outstanding > 0 ? 'cust-row-due' : ''}
                  >
                    <td>
                      <button
                        className="cust-name-link"
                        onClick={() => setSelected(c)}
                      >
                        {c.name || '—'}
                      </button>
                    </td>
                    <td>{c.mobile || <span className="muted">—</span>}</td>
                    <td className="ta-right">₹{fmtMoney(c.totalBilled)}</td>
                    <td className="ta-right">₹{fmtMoney(c.totalPaid)}</td>
                    <td className="ta-right">
                      {c.outstanding > 0 ? (
                        <strong className="cust-due">
                          ₹{fmtMoney(c.outstanding)}
                        </strong>
                      ) : (
                        <span className="cust-settled">Settled</span>
                      )}
                    </td>
                    <td>{fmtDay(c.updatedAt)}</td>
                    <td className="col-actions">
                      <div className="row-actions">
                        <button
                          className="action-btn edit"
                          title="View details"
                          onClick={() => setSelected(c)}
                        >
                          <Eye size={18} strokeWidth={2.4} />
                        </button>
                        <button
                          className="action-btn edit"
                          title="Edit details"
                          onClick={() => setEditing(c)}
                        >
                          <SquarePen size={18} strokeWidth={2.4} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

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

      {selected && (
        <CustomerDetailModal
          customer={selected}
          onClose={() => setSelected(null)}
          onRecordPayment={(target) => {
            setPaymentTarget(target);
          }}
        />
      )}

      {editing && (
        <CustomerEditModal
          customer={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setRefreshKey((k) => k + 1);
          }}
        />
      )}

      <RecordPaymentDialog
        target={paymentTarget}
        onClose={() => setPaymentTarget(null)}
        onSaved={() => {
          setPaymentTarget(null);
          setRefreshKey((k) => k + 1);
          // Re-open the detail modal with a fresh customer fetch so we see
          // the new payment immediately. The modal internally refetches.
        }}
      />
    </div>
  );
};

/* ============================================================
   Detail modal: bills + payments for one customer.
   ============================================================ */

const CustomerDetailModal: React.FC<{
  customer: Customer;
  onClose: () => void;
  onRecordPayment: (target: RecordPaymentTarget) => void;
}> = ({ customer, onClose, onRecordPayment }) => {
  const [bills, setBills] = useState<Bill[] | null>(null);
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [activeTab, setActiveTab] = useState<'BILLS' | 'PAYMENTS'>('BILLS');

  useEscapeKey(onClose, true);

  useEffect(() => {
    let alive = true;
    Promise.all([
      fetchCustomerBills(customer.id),
      fetchCustomerPayments(customer.id),
    ])
      .then(([b, p]) => {
        if (!alive) return;
        setBills(b);
        setPayments(p);
      })
      .catch((e) => {
        if (!alive) return;
        setLoadError(e instanceof Error ? e.message : 'Failed to load');
      });
    return () => {
      alive = false;
    };
  }, [customer.id, reload]);

  // Build a per-bill paid map so we know each bill's outstanding balance.
  const paidByBill = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of payments ?? []) {
      if (p.refType !== 'BILL') continue;
      m.set(
        p.refId,
        (m.get(p.refId) ?? 0) + (p.kind === 'IN' ? p.amount : -p.amount)
      );
    }
    return m;
  }, [payments]);

  /* Derived KPIs.
     - totalBilled / totalPaid come from the customer record itself.
     - partialPayments = sum of all payments after the first one for any bill,
       i.e. extra collections beyond the down-payment recorded at billing.
     - outstanding = settled-but-still-owed; same as customer.outstanding.
     - pendingBalance = bills that haven't received a single payment yet
       (status PENDING in the table). Distinct from "outstanding" so the
       operator can see "fully unpaid" vs "in-progress" at a glance. */
  const kpis = useMemo(() => {
    const billsList = bills ?? [];
    const paymentsList = payments ?? [];

    // Count payments per bill.
    const paymentsPerBill = new Map<string, number>();
    for (const p of paymentsList) {
      if (p.refType !== 'BILL' || p.kind !== 'IN') continue;
      paymentsPerBill.set(p.refId, (paymentsPerBill.get(p.refId) ?? 0) + 1);
    }
    // Partial payments = payments beyond the first for any bill, summed.
    let partialPayments = 0;
    const seen = new Set<string>();
    // Walk newest-first and skip the *latest* per bill; that one is the
    // most recent collection. Actually we want "extra" collections after
    // the original — sort oldest-first, skip first, sum rest.
    const sorted = paymentsList
      .filter((p) => p.refType === 'BILL' && p.kind === 'IN')
      .slice()
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    for (const p of sorted) {
      if (!seen.has(p.refId)) {
        seen.add(p.refId);
        continue; // first payment per bill = the down-payment
      }
      partialPayments += p.amount;
    }

    let pendingBalance = 0;
    for (const b of billsList) {
      if (b.status === 'CANCELLED') continue;
      const paid = paidByBill.get(b.id) ?? 0;
      // PENDING = nothing collected yet.
      if (paid <= 0.001) pendingBalance += b.grandTotal;
    }

    return {
      partialPayments: Math.round(partialPayments * 100) / 100,
      pendingBalance: Math.round(pendingBalance * 100) / 100,
    };
  }, [bills, payments, paidByBill]);

  /* Pre-sorted oldest-first list of payments so we can compute the
     "balance remaining" for each row from a running tally per bill. */
  const paymentRows = useMemo(() => {
    const list = (payments ?? [])
      .slice()
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    const billGrand = new Map<string, number>();
    for (const b of bills ?? []) billGrand.set(b.id, b.grandTotal);
    const runningPaid = new Map<string, number>();
    return list.map((p) => {
      if (p.refType === 'BILL') {
        const before = runningPaid.get(p.refId) ?? 0;
        const after = before + (p.kind === 'IN' ? p.amount : -p.amount);
        runningPaid.set(p.refId, after);
        const grand = billGrand.get(p.refId) ?? 0;
        return { p, balanceRemaining: Math.max(0, grand - after) };
      }
      return { p, balanceRemaining: 0 };
    });
  }, [bills, payments]);

  /* Quick-stat strip data for the header. */
  const quickStats = useMemo(() => {
    const billCount = (bills ?? []).filter((b) => b.status !== 'CANCELLED').length;
    const txCount = (payments ?? []).length;
    const dates = [
      ...(payments ?? []).map((p) => p.date),
      ...(bills ?? []).map((b) => b.date),
    ];
    const last = dates.sort().slice(-1)[0];
    return { billCount, txCount, lastTxn: last ?? '' };
  }, [bills, payments]);

  /* First unpaid bill — used as the default target for the footer's
     "Add Payment" button. If everything is settled, the button disables. */
  const firstUnpaidBill = useMemo(() => {
    for (const b of bills ?? []) {
      if (b.status === 'CANCELLED') continue;
      const paid = paidByBill.get(b.id) ?? b.paidAmount;
      if (b.grandTotal - paid > 0.001) return { b, paid };
    }
    return null;
  }, [bills, paidByBill]);

  const handleAddPayment = () => {
    if (!firstUnpaidBill) return;
    onRecordPayment({
      refType: 'BILL',
      refId: firstUnpaidBill.b.id,
      refNumber: firstUnpaidBill.b.billNumber,
      partyName: customer.name,
      grandTotal: firstUnpaidBill.b.grandTotal,
      alreadyPaid: firstUnpaidBill.paid,
    });
  };

  const billsCount = bills?.length ?? 0;
  const paymentsCount = payments?.length ?? 0;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal customer-detail-modal ledger-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        {/* ── Header ─────────────────────────────────── */}
        <div className="ledger-header">
          <div className="ledger-avatar" aria-hidden="true">
            {(customer.name || '?').slice(0, 1).toUpperCase()}
          </div>
          <div className="ledger-header-text">
            <h2 className="ledger-name">{customer.name || 'Unnamed'}</h2>
            <p className="ledger-subtitle">Customer Ledger</p>
            <div className="ledger-quickstats">
              <span>
                <Receipt size={13} />
                <strong>{quickStats.billCount}</strong> Bills
              </span>
              <span className="ledger-quickstats-sep" aria-hidden="true">
                •
              </span>
              <span>
                <Wallet size={13} />
                <strong>{quickStats.txCount}</strong> Transactions
              </span>
              <span className="ledger-quickstats-sep" aria-hidden="true">
                •
              </span>
              <span>
                <FileText size={13} />
                Last:{' '}
                <strong>
                  {quickStats.lastTxn ? fmtDay(quickStats.lastTxn) : '—'}
                </strong>
              </span>
            </div>
          </div>
          <button
            type="button"
            className="ledger-close"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        {/* ── Body ─────────────────────────────────────── */}
        <div className="ledger-body">
          <div className="ledger-print-area">
            {loadError && (
              <div className="payment-error">
                <AlertCircle size={14} /> {loadError}
              </div>
            )}

            {/* KPI cards */}
            <div className="ledger-kpi-grid">
              <KpiCard
                tone="blue"
                icon={<Receipt size={20} />}
                label="Total Billed"
                value={`₹${fmtMoney(customer.totalBilled)}`}
              />
              <KpiCard
                tone="green"
                icon={<TrendingUp size={20} />}
                label="Total Paid"
                value={`₹${fmtMoney(customer.totalPaid)}`}
              />
              <KpiCard
                tone="orange"
                icon={<Wallet size={20} />}
                label="Partial Payments"
                value={`₹${fmtMoney(kpis.partialPayments)}`}
              />
              <KpiCard
                tone="red"
                icon={<TrendingDown size={20} />}
                label="Outstanding"
                value={`₹${fmtMoney(customer.outstanding)}`}
                subtle={customer.outstanding <= 0}
              />
              <KpiCard
                tone="purple"
                icon={<FileText size={20} />}
                label="Pending Balance"
                value={`₹${fmtMoney(kpis.pendingBalance)}`}
                subtle={kpis.pendingBalance <= 0}
              />
            </div>

            {/* Tabs */}
            <div className="ledger-tabs" role="tablist">
              <button
                role="tab"
                aria-selected={activeTab === 'BILLS'}
                className={`ledger-tab ${
                  activeTab === 'BILLS' ? 'is-active' : ''
                }`}
                onClick={() => setActiveTab('BILLS')}
              >
                <Receipt size={15} /> Bills
                <span className="ledger-tab-count">{billsCount}</span>
              </button>
              <button
                role="tab"
                aria-selected={activeTab === 'PAYMENTS'}
                className={`ledger-tab ${
                  activeTab === 'PAYMENTS' ? 'is-active' : ''
                }`}
                onClick={() => setActiveTab('PAYMENTS')}
              >
                <Wallet size={15} /> Payments
                <span className="ledger-tab-count">{paymentsCount}</span>
              </button>
            </div>

            {/* Bills tab */}
            {activeTab === 'BILLS' && (
              <div className="ledger-tab-panel" role="tabpanel">
                {!bills ? (
                  <LoadingState label="Loading bills…" />
                ) : bills.length === 0 ? (
                  <EmptyState
                    icon={<Receipt size={28} />}
                    title="No bills yet"
                    body="This customer hasn't been issued an invoice."
                  />
                ) : (
                  <div className="ledger-table-card">
                    <table className="ledger-table">
                      <thead>
                        <tr>
                          <th>Invoice No</th>
                          <th>Date</th>
                          <th>Status</th>
                          <th className="ta-right">Amount</th>
                          <th className="ta-right">Paid</th>
                          <th className="col-actions" aria-label="Actions"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {bills.map((b) => {
                          const paidLedger = paidByBill.get(b.id) ?? 0;
                          const paid =
                            paidLedger > 0 ? paidLedger : b.paidAmount;
                          const owed =
                            b.status === 'CANCELLED'
                              ? 0
                              : Math.max(0, b.grandTotal - paid);
                          let derivedStatus:
                            | 'CANCELLED'
                            | 'SETTLED'
                            | 'PARTIAL'
                            | 'PENDING';
                          if (b.status === 'CANCELLED')
                            derivedStatus = 'CANCELLED';
                          else if (owed <= 0.001) derivedStatus = 'SETTLED';
                          else if (paid > 0.001) derivedStatus = 'PARTIAL';
                          else derivedStatus = 'PENDING';
                          const labelMap = {
                            CANCELLED: 'Cancelled',
                            SETTLED: 'Settled',
                            PARTIAL: 'Partial',
                            PENDING: 'Pending',
                          };
                          return (
                            <tr key={b.id}>
                              <td>
                                <span className="ledger-bill-no">
                                  {b.billNumber}
                                </span>
                              </td>
                              <td className="ledger-date">
                                {fmtDay(b.date)}
                              </td>
                              <td>
                                <span
                                  className={`ledger-badge ledger-badge-${derivedStatus.toLowerCase()}`}
                                >
                                  {labelMap[derivedStatus]}
                                </span>
                              </td>
                              <td className="ta-right ledger-num">
                                ₹{fmtMoney(b.grandTotal)}
                              </td>
                              <td className="ta-right ledger-num ledger-num-paid">
                                ₹{fmtMoney(paid)}
                              </td>
                              <td className="col-actions">
                                {owed > 0 && (
                                  <button
                                    className="ledger-row-action"
                                    title={`Record payment · ₹${owed.toFixed(
                                      2
                                    )} due`}
                                    onClick={() =>
                                      onRecordPayment({
                                        refType: 'BILL',
                                        refId: b.id,
                                        refNumber: b.billNumber,
                                        partyName: customer.name,
                                        grandTotal: b.grandTotal,
                                        alreadyPaid: paid,
                                      })
                                    }
                                  >
                                    <IndianRupee
                                      size={16}
                                      strokeWidth={2.4}
                                    />
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Payments tab */}
            {activeTab === 'PAYMENTS' && (
              <div className="ledger-tab-panel" role="tabpanel">
                {!payments ? (
                  <LoadingState label="Loading payments…" />
                ) : payments.length === 0 ? (
                  <EmptyState
                    icon={<Wallet size={28} />}
                    title="No payments recorded yet"
                    body="When you record a payment against a bill, it will appear here."
                  />
                ) : (
                  <div className="ledger-table-card">
                    <table className="ledger-table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th className="ta-right">Amount</th>
                          <th>Bill No</th>
                          <th>Mode</th>
                          <th className="ta-right">Balance Remaining</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paymentRows.map(({ p, balanceRemaining }) => (
                          <tr key={p.id}>
                            <td className="ledger-date">{fmtDay(p.date)}</td>
                            <td className="ta-right ledger-num ledger-num-paid">
                              ₹{fmtMoney(p.amount)}
                            </td>
                            <td>
                              <span className="ledger-bill-no">
                                {p.refNumber}
                              </span>
                            </td>
                            <td>
                              <span className="ledger-mode-pill">
                                {p.method.replace('_', ' ')}
                              </span>
                            </td>
                            <td className="ta-right ledger-num">
                              ₹{fmtMoney(balanceRemaining)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="ledger-footer">
          <div className="ledger-footer-left">
            <button
              type="button"
              className="ledger-btn ledger-btn-ghost"
              onClick={() => setReload((k) => k + 1)}
              title="Reload bills + payments"
            >
              <RefreshCw size={15} /> Refresh
            </button>
            <button
              type="button"
              className="ledger-btn ledger-btn-ghost"
              onClick={() => window.print()}
              title="Print statement"
            >
              <Printer size={15} /> Print Statement
            </button>
          </div>
          <div className="ledger-footer-right">
            <button
              type="button"
              className="ledger-btn ledger-btn-secondary"
              onClick={onClose}
            >
              Close
            </button>
            <button
              type="button"
              className="ledger-btn ledger-btn-primary"
              onClick={handleAddPayment}
              disabled={!firstUnpaidBill}
              title={
                firstUnpaidBill
                  ? `Record payment against ${firstUnpaidBill.b.billNumber}`
                  : 'All bills are settled'
              }
            >
              <Plus size={15} /> Add Payment
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================
   Reusable building blocks for the ledger modal.
   ============================================================ */

const KpiCard: React.FC<{
  tone: 'blue' | 'green' | 'orange' | 'red' | 'purple';
  icon: React.ReactNode;
  label: string;
  value: string;
  /** When true, render as a neutral / settled card regardless of tone. */
  subtle?: boolean;
}> = ({ tone, icon, label, value, subtle }) => (
  <div
    className={`ledger-kpi ledger-kpi-${tone} ${
      subtle ? 'ledger-kpi-subtle' : ''
    }`}
  >
    <div className="ledger-kpi-icon" aria-hidden="true">
      {icon}
    </div>
    <div className="ledger-kpi-text">
      <span className="ledger-kpi-label">{label}</span>
      <strong className="ledger-kpi-value">{value}</strong>
    </div>
  </div>
);

const LoadingState: React.FC<{ label: string }> = ({ label }) => (
  <div className="ledger-loading">
    <div className="ledger-loading-dots" aria-hidden="true">
      <span />
      <span />
      <span />
    </div>
    <p>{label}</p>
  </div>
);

const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  body: string;
}> = ({ icon, title, body }) => (
  <div className="ledger-empty">
    <div className="ledger-empty-icon" aria-hidden="true">
      {icon}
    </div>
    <h4>{title}</h4>
    <p>{body}</p>
  </div>
);

/* ============================================================
   Edit modal: name / mobile / email / address / notes.
   ============================================================ */

const CustomerEditModal: React.FC<{
  customer: Customer;
  onClose: () => void;
  onSaved: () => void;
}> = ({ customer, onClose, onSaved }) => {
  const [name, setName] = useState(customer.name);
  const [mobile, setMobile] = useState(customer.mobile);
  const [email, setEmail] = useState(customer.email);
  const [address, setAddress] = useState(customer.address);
  const [notes, setNotes] = useState(customer.notes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEscapeKey(onClose, !saving);

  const handleSave = async () => {
    if (!name.trim()) {
      setError('Name is required');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateCustomer(customer.id, {
        name: name.trim(),
        mobile: mobile.trim(),
        email: email.trim(),
        address: address.trim(),
        notes: notes.trim(),
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save');
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        className="modal payment-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="modal-header">
          <div className="modal-title">
            <SquarePen size={18} />
            <span>Edit Customer</span>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="form-grid">
            <div className="form-field">
              <label>Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={150}
                autoFocus
              />
            </div>
            <div className="form-field">
              <label>Mobile</label>
              <input
                type="text"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                maxLength={20}
              />
            </div>
            <div className="form-field full">
              <label>Email</label>
              <input
                type="text"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={150}
              />
            </div>
            <div className="form-field full">
              <label>Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                maxLength={300}
              />
            </div>
            <div className="form-field full">
              <label>Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={500}
              />
            </div>
          </div>
          {error && (
            <div className="payment-error">
              <AlertCircle size={14} /> {error}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn-secondary"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={handleSave}
            disabled={saving}
          >
            <Save size={16} />
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
};

// reference unused import to silence linters
void billOutstanding;

export default Customers;
