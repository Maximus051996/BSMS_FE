/**
 * Dealers / Suppliers list page.
 *
 * Mirrors the Categories page UX:
 *   - Search, show-deleted toggle, soft-delete / restore, hard-delete.
 *   - Add / Edit modal.
 *   - Server-side pagination via fetchDealersPage() + usePagedResource.
 *
 * Why a separate module: dealers are a first-class entity (purchases pick
 * one). Keeping them isolated means we can extend later (ledger, payments)
 * without bloating purchases.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  SquarePen,
  Search,
  X,
  RotateCcw,
  Trash,
  Trash2,
  Truck,
  Eye,
  Receipt,
  Wallet,
  AlertCircle,
  IndianRupee,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useDebounce } from '../hooks/useDebounce';
import useEscapeKey from '../hooks/useEscapeKey';
import { usePagedResource } from '../hooks/usePagedResource';
import {
  fetchDealersPage,
  createDealer,
  updateDealer,
  toggleDealerSoftDelete,
  hardDeleteDealers,
  fetchDealerPurchases,
  fetchDealerPayments,
  type Dealer,
} from '../services/dealersService';
import type { Purchase } from '../services/purchasesService';
import type { Payment } from '../services/paymentsService';
import RecordPaymentDialog, {
  type RecordPaymentTarget,
} from '../components/RecordPaymentDialog';
import '../styles/categories.css';
import '../styles/dealers.css';
import '../styles/customers.css';

interface FormState {
  id?: string;
  name: string;
  contactPerson: string;
  mobile: string;
  email: string;
  gstin: string;
  address: string;
  notes: string;
}

const emptyForm: FormState = {
  name: '',
  contactPerson: '',
  mobile: '',
  email: '',
  gstin: '',
  address: '',
  notes: '',
};

const Dealers: React.FC = () => {
  const { isAdmin, isSuperAdmin } = useAuth();

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [showDeleted, setShowDeleted] = useState(false);
  const [page, setPage] = useState(1);
  const [limit] = useState(25);
  const [refreshKey, setRefreshKey] = useState(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Drill-down: detail modal & record-payment dialog.
  const [selected, setSelected] = useState<Dealer | null>(null);
  const [paymentTarget, setPaymentTarget] =
    useState<RecordPaymentTarget | null>(null);

  const query = useMemo(
    () => ({
      page,
      limit,
      q: debouncedSearch.trim() || undefined,
      includeDeleted: showDeleted ? 'true' : undefined,
      // refreshKey forces a re-fetch when included in the deps signature
      _r: refreshKey || undefined,
    }),
    [page, limit, debouncedSearch, showDeleted, refreshKey]
  );

  const { data, loading, error, errorObj } = usePagedResource(
    fetchDealersPage,
    query
  );
  const dealers = data?.items ?? [];
  const totalPages = data?.totalPages ?? 0;
  const total = data?.total ?? 0;

  useEffect(() => {
    setPage(1);
    setSelectedIds(new Set());
  }, [debouncedSearch, showDeleted]);

  const refresh = () => setRefreshKey((k) => k + 1);

  // ── Selection helpers ──
  const visibleIds = dealers.map((d) => d.id);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
  const someVisibleSelected = visibleIds.some((id) => selectedIds.has(id));
  const headerCheckboxRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = headerCheckboxRef.current;
    if (!el) return;
    el.checked = allVisibleSelected;
    el.indeterminate = someVisibleSelected && !allVisibleSelected;
  }, [allVisibleSelected, someVisibleSelected]);

  const toggleRow = (id: string) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleSelectAll = () =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) visibleIds.forEach((id) => next.delete(id));
      else visibleIds.forEach((id) => next.add(id));
      return next;
    });

  // ── Modal ──
  const openCreate = () => {
    setForm({ ...emptyForm });
    setFormError(null);
    setModalOpen(true);
  };
  const openEdit = (d: Dealer) => {
    setForm({
      id: d.id,
      name: d.name,
      contactPerson: d.contactPerson,
      mobile: d.mobile,
      email: d.email,
      gstin: d.gstin,
      address: d.address,
      notes: d.notes,
    });
    setFormError(null);
    setModalOpen(true);
  };
  const closeModal = () => {
    setModalOpen(false);
    setForm(emptyForm);
    setFormError(null);
  };
  useEscapeKey(closeModal, modalOpen);

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!form.name.trim()) {
      setFormError('Dealer name is required');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        name: form.name.trim(),
        contactPerson: form.contactPerson.trim(),
        mobile: form.mobile.trim(),
        email: form.email.trim(),
        gstin: form.gstin.trim().toUpperCase(),
        address: form.address.trim(),
        notes: form.notes.trim(),
      };
      if (form.id) {
        await updateDealer(form.id, payload);
      } else {
        await createDealer(payload);
      }
      closeModal();
      refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save dealer');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Soft delete / restore ──
  const toggleDelete = async (d: Dealer) => {
    if (!isAdmin && d.isDeleted) return; // staff can't restore
    try {
      await toggleDealerSoftDelete(d.id);
      refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed');
    }
  };

  // ── Hard delete (superadmin only) ──
  const hardDeleteSelected = async () => {
    if (!isSuperAdmin || selectedIds.size === 0) return;
    if (!window.confirm(`Permanently delete ${selectedIds.size} dealer(s)?`)) return;
    try {
      await hardDeleteDealers([...selectedIds]);
      setSelectedIds(new Set());
      refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Hard delete failed');
    }
  };

  const fmtDate = (iso: string) => {
    if (!iso) return '—';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
  };

  return (
    <div className="categories">
      <div className="categories-header">
        <div className="categories-header-left">
          <div className="categories-header-icon">
            <Truck size={32} strokeWidth={2.2} />
          </div>
          <div className="categories-header-text">
            <h1>Dealers</h1>
            <p>Manage suppliers / vendors used in purchases</p>
          </div>
        </div>
        <div className="categories-stats">
          <span className="stat-chip">
            Total <strong>{total}</strong>
          </span>
          <button className="btn-add" onClick={openCreate}>
            <Plus size={20} />
            <span>Add Dealer</span>
          </button>
        </div>
      </div>

      <div className="categories-toolbar">
        <div className="search-bar">
          <Search size={20} />
          <input
            type="text"
            placeholder="Search by name, mobile, GSTIN, contact…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button className="search-clear" onClick={() => setSearch('')} title="Clear">
              <X size={16} />
            </button>
          )}
        </div>

        {isAdmin && (
          <label className="toggle-deleted" title="Show soft-deleted records">
            <input
              type="checkbox"
              checked={showDeleted}
              onChange={(e) => setShowDeleted(e.target.checked)}
            />
            <span className="toggle-track">
              <span className="toggle-thumb" />
            </span>
            <span className="toggle-label">Show deleted</span>
          </label>
        )}

        {isSuperAdmin && selectedIds.size > 0 && (
          <button
            className="btn-hard-delete"
            onClick={hardDeleteSelected}
            title="Permanently delete selected"
          >
            <Trash2 size={16} />
            Hard Delete ({selectedIds.size})
          </button>
        )}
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
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  {isSuperAdmin && (
                    <th className="col-check">
                      <input
                        type="checkbox"
                        className="row-checkbox"
                        ref={headerCheckboxRef}
                        onChange={toggleSelectAll}
                      />
                    </th>
                  )}
                  <th>Name</th>
                  <th>Contact</th>
                  <th>Mobile</th>
                  <th>GSTIN</th>
                  <th>Created</th>
                  <th>Status</th>
                  <th className="col-actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                {dealers.length === 0 ? (
                  <tr>
                    <td colSpan={isSuperAdmin ? 8 : 7} className="empty-row">
                      No dealers found
                    </td>
                  </tr>
                ) : (
                  dealers.map((d) => (
                    <tr
                      key={d.id}
                      className={[
                        d.isDeleted ? 'row-deleted' : '',
                        selectedIds.has(d.id) ? 'row-selected' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      {isSuperAdmin && (
                        <td className="col-check">
                          <input
                            type="checkbox"
                            className="row-checkbox"
                            checked={selectedIds.has(d.id)}
                            onChange={() => toggleRow(d.id)}
                          />
                        </td>
                      )}
                      <td className="col-name">
                        <button
                          type="button"
                          className="cust-name-link"
                          onClick={() => setSelected(d)}
                          title="View dealer details"
                        >
                          {d.name}
                        </button>
                        {d.email && <div className="muted small">{d.email}</div>}
                      </td>
                      <td>{d.contactPerson || <span className="muted">—</span>}</td>
                      <td>{d.mobile || <span className="muted">—</span>}</td>
                      <td>{d.gstin || <span className="muted">—</span>}</td>
                      <td>
                        <div className="meta-line">{d.createdBy}</div>
                        <div className="meta-sub">{fmtDate(d.createdAt)}</div>
                      </td>
                      <td>
                        {d.isDeleted ? (
                          <span className="status-pill status-inactive">Deleted</span>
                        ) : (
                          <span className="status-pill status-active">Active</span>
                        )}
                      </td>
                      <td className="col-actions">
                        <div className="row-actions">
                          {!d.isDeleted && (
                            <button
                              className="action-btn edit"
                              title="View details"
                              onClick={() => setSelected(d)}
                            >
                              <Eye size={20} strokeWidth={2.4} />
                            </button>
                          )}
                          {!d.isDeleted && (
                            <button
                              className="action-btn edit"
                              title="Edit"
                              onClick={() => openEdit(d)}
                            >
                              <SquarePen size={20} strokeWidth={2.4} />
                            </button>
                          )}
                          {(isAdmin || !d.isDeleted) && (
                            <button
                              className={`action-btn ${d.isDeleted ? 'restore' : 'delete'}`}
                              title={d.isDeleted ? 'Restore' : 'Soft delete'}
                              onClick={() => toggleDelete(d)}
                            >
                              {d.isDeleted ? (
                                <RotateCcw size={20} strokeWidth={2.4} />
                              ) : (
                                <Trash size={20} strokeWidth={2.4} />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="pagination">
              <div className="pagination-info">
                Page <strong>{page}</strong> of <strong>{totalPages}</strong> · {total} total
              </div>
              <div className="pagination-controls">
                <div className="pagination-buttons">
                  <button onClick={() => setPage(Math.max(1, page - 1))} disabled={page === 1}>
                    Prev
                  </button>
                  <span className="page-indicator">
                    Page {page} / {totalPages}
                  </span>
                  <button
                    onClick={() => setPage(Math.min(totalPages, page + 1))}
                    disabled={page === totalPages}
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {modalOpen && (
        <div className="modal-backdrop" onClick={closeModal}>
          <div
            className="modal modal-dealer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dealer-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-hero">
              <div className="modal-hero-icon">
                <Truck size={26} />
              </div>
              <div className="modal-hero-text">
                <h2 id="dealer-modal-title">{form.id ? 'Edit Dealer' : 'Add Dealer'}</h2>
                <p>{form.id ? 'Update supplier details.' : 'Register a new supplier / vendor.'}</p>
              </div>
              <button type="button" className="modal-close" onClick={closeModal} aria-label="Close">
                <X size={20} />
              </button>
            </div>

            <form className="modal-form dealer-form" onSubmit={submitForm}>
              <label className="field">
                <span>Dealer / Supplier Name *</span>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. ABC Distributors"
                  autoFocus
                  maxLength={150}
                />
              </label>

              <div className="dealer-row">
                <label className="field">
                  <span>Contact Person</span>
                  <input
                    type="text"
                    value={form.contactPerson}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, contactPerson: e.target.value }))
                    }
                    maxLength={120}
                  />
                </label>
                <label className="field">
                  <span>Mobile</span>
                  <input
                    type="text"
                    value={form.mobile}
                    onChange={(e) => setForm((f) => ({ ...f, mobile: e.target.value }))}
                    maxLength={20}
                  />
                </label>
              </div>

              <div className="dealer-row">
                <label className="field">
                  <span>Email</span>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                    maxLength={120}
                  />
                </label>
                <label className="field">
                  <span>GSTIN</span>
                  <input
                    type="text"
                    value={form.gstin}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, gstin: e.target.value.toUpperCase() }))
                    }
                    maxLength={20}
                    style={{ textTransform: 'uppercase' }}
                  />
                </label>
              </div>

              <label className="field">
                <span>Address</span>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                  maxLength={300}
                />
              </label>

              <label className="field">
                <span>Notes</span>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  maxLength={500}
                  rows={2}
                />
              </label>

              {formError && <div className="form-error">{formError}</div>}

              <div className="modal-actions">
                <button type="button" className="btn-cancel" onClick={closeModal}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-save"
                  disabled={submitting || !form.name.trim()}
                >
                  {submitting ? 'Saving…' : form.id ? 'Save Changes' : 'Create Dealer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selected && (
        <DealerDetailModal
          dealer={selected}
          onClose={() => setSelected(null)}
          onRecordPayment={(target) => setPaymentTarget(target)}
        />
      )}

      <RecordPaymentDialog
        target={paymentTarget}
        onClose={() => setPaymentTarget(null)}
        onSaved={() => {
          setPaymentTarget(null);
          // Refresh dealer list totals; the open detail modal refetches
          // its own bills/payments via its internal Refresh button.
          refresh();
        }}
      />
    </div>
  );
};

/* ============================================================
   Detail modal: purchases + payments for one dealer.

   Mirrors the Customers detail modal (same card styles,
   summary KPIs, section dividers, and `cust-stat`-themed grid
   for visual consistency across the two parties).
   ============================================================ */

const fmtMoney = (n: number) =>
  n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const fmtDay = (iso: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  });
};

const DealerDetailModal: React.FC<{
  dealer: Dealer;
  onClose: () => void;
  onRecordPayment: (target: RecordPaymentTarget) => void;
}> = ({ dealer, onClose, onRecordPayment }) => {
  const [purchases, setPurchases] = useState<Purchase[] | null>(null);
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEscapeKey(onClose, true);

  useEffect(() => {
    let alive = true;
    Promise.all([fetchDealerPurchases(dealer.id), fetchDealerPayments(dealer.id)])
      .then(([prs, pays]) => {
        if (!alive) return;
        setPurchases(prs);
        setPayments(pays);
      })
      .catch((e) => {
        if (!alive) return;
        setLoadError(e instanceof Error ? e.message : 'Failed to load');
      });
    return () => {
      alive = false;
    };
  }, [dealer.id, reload]);

  // Per-purchase running paid total, computed from the live ledger so we
  // never trust a stale `purchase.paidAmount` during this dialog session.
  const paidByPurchase = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of payments ?? []) {
      if (p.refType !== 'PURCHASE') continue;
      m.set(
        p.refId,
        (m.get(p.refId) ?? 0) + (p.kind === 'OUT' ? p.amount : -p.amount)
      );
    }
    return m;
  }, [payments]);

  // Aggregate KPIs.
  //   totalBilled   = sum(grandTotal of non-cancelled purchases)
  //   totalPaid     = sum(OUT payments to this dealer)
  //   partialPayments = OUT payments after the first per purchase
  //                     (i.e. extra collections beyond the original
  //                      down-payment recorded at purchase time)
  //   outstanding   = totalBilled - totalPaid (>=0)
  //   pendingBalance = sum of grandTotal for purchases that haven't
  //                    received any payment yet
  const kpis = useMemo(() => {
    const purchasesList = purchases ?? [];
    const paymentsList = payments ?? [];

    let totalBilled = 0;
    for (const pr of purchasesList) {
      if (pr.isDeleted) continue;
      totalBilled += pr.grandTotal;
    }

    let totalPaid = 0;
    for (const p of paymentsList) {
      if (p.kind === 'OUT') totalPaid += p.amount;
      else if (p.kind === 'IN') totalPaid -= p.amount; // refund-style
    }

    // Partial payments — sort oldest-first per ref, skip first, sum rest.
    const sorted = paymentsList
      .filter((p) => p.refType === 'PURCHASE' && p.kind === 'OUT')
      .slice()
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    const seen = new Set<string>();
    let partialPayments = 0;
    for (const p of sorted) {
      if (!seen.has(p.refId)) {
        seen.add(p.refId);
        continue;
      }
      partialPayments += p.amount;
    }

    let pendingBalance = 0;
    for (const pr of purchasesList) {
      if (pr.isDeleted) continue;
      const paid = paidByPurchase.get(pr.id) ?? 0;
      if (paid <= 0.001) pendingBalance += pr.grandTotal;
    }

    const round2 = (n: number) => Math.round(n * 100) / 100;
    return {
      totalBilled: round2(totalBilled),
      totalPaid: round2(totalPaid),
      partialPayments: round2(partialPayments),
      outstanding: round2(Math.max(0, totalBilled - totalPaid)),
      pendingBalance: round2(pendingBalance),
    };
  }, [purchases, payments, paidByPurchase]);

  // Pre-sorted oldest-first list of payments → row + running balance.
  const paymentRows = useMemo(() => {
    const list = (payments ?? []).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
    const grandByRef = new Map<string, number>();
    for (const pr of purchases ?? []) grandByRef.set(pr.id, pr.grandTotal);
    const runningPaid = new Map<string, number>();
    return list.map((p) => {
      if (p.refType === 'PURCHASE') {
        const before = runningPaid.get(p.refId) ?? 0;
        const after = before + (p.kind === 'OUT' ? p.amount : -p.amount);
        runningPaid.set(p.refId, after);
        const grand = grandByRef.get(p.refId) ?? 0;
        return { p, balanceRemaining: Math.max(0, grand - after) };
      }
      return { p, balanceRemaining: 0 };
    });
  }, [purchases, payments]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal customer-detail-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="modal-header">
          <div className="modal-title">
            <Truck size={20} />
            <span>{dealer.name || 'Unnamed'}</span>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <h4 className="cust-section-title cust-summary-title">Summary</h4>
          <div className="cust-stat-grid cust-stat-grid-5">
            <div className="cust-stat">
              <span>Total Billed</span>
              <strong>₹{fmtMoney(kpis.totalBilled)}</strong>
            </div>
            <div className="cust-stat">
              <span>Total Paid</span>
              <strong>₹{fmtMoney(kpis.totalPaid)}</strong>
            </div>
            <div className="cust-stat">
              <span>Partial Payments</span>
              <strong>₹{fmtMoney(kpis.partialPayments)}</strong>
            </div>
            <div
              className={`cust-stat ${
                kpis.outstanding > 0 ? 'cust-stat-due' : 'cust-stat-settled'
              }`}
            >
              <span>Outstanding</span>
              <strong>₹{fmtMoney(kpis.outstanding)}</strong>
            </div>
            <div
              className={`cust-stat ${
                kpis.pendingBalance > 0
                  ? 'cust-stat-pending'
                  : 'cust-stat-settled'
              }`}
            >
              <span>Pending Balance</span>
              <strong>₹{fmtMoney(kpis.pendingBalance)}</strong>
            </div>
          </div>

          {loadError && (
            <div className="payment-error">
              <AlertCircle size={14} /> {loadError}
            </div>
          )}

          <h4 className="cust-section-title">
            <Receipt size={16} /> Bills
          </h4>
          {!purchases ? (
            <div className="categories-status">Loading…</div>
          ) : purchases.length === 0 ? (
            <div className="categories-status">No purchases yet.</div>
          ) : (
            <div className="table-wrapper">
              <table className="data-table customers-bills-table">
                <thead>
                  <tr>
                    <th>Bill No</th>
                    <th>Date</th>
                    <th>Status</th>
                    <th className="ta-right">Total Amount</th>
                    <th className="ta-right">Amount Paid</th>
                    <th className="col-actions">·</th>
                  </tr>
                </thead>
                <tbody>
                  {purchases.map((pr) => {
                    const paidLedger = paidByPurchase.get(pr.id) ?? 0;
                    const paid = paidLedger > 0 ? paidLedger : pr.paidAmount;
                    const owed = Math.max(0, pr.grandTotal - paid);
                    let derivedStatus: 'SETTLED' | 'PARTIAL' | 'PENDING';
                    if (owed <= 0.001) derivedStatus = 'SETTLED';
                    else if (paid > 0.001) derivedStatus = 'PARTIAL';
                    else derivedStatus = 'PENDING';
                    return (
                      <tr key={pr.id} className={owed > 0 ? 'cust-row-due' : ''}>
                        <td className="cust-bill-no">
                          {pr.invoiceNo || pr.purchaseNo}
                        </td>
                        <td>{fmtDay(pr.purchaseDate || pr.invoiceDate)}</td>
                        <td>
                          <span
                            className={`pay-status pay-status-${derivedStatus.toLowerCase()}`}
                          >
                            {derivedStatus === 'PARTIAL'
                              ? 'Partially Paid'
                              : derivedStatus === 'PENDING'
                              ? 'Pending'
                              : 'Settled'}
                          </span>
                        </td>
                        <td className="ta-right">₹{fmtMoney(pr.grandTotal)}</td>
                        <td className="ta-right">
                          <strong>₹{fmtMoney(paid)}</strong>
                        </td>
                        <td className="col-actions">
                          {owed > 0 && (
                            <button
                              className="action-btn print"
                              title={`Record payment · ₹${owed.toFixed(2)} due`}
                              onClick={() =>
                                onRecordPayment({
                                  refType: 'PURCHASE',
                                  refId: pr.id,
                                  refNumber: pr.invoiceNo || pr.purchaseNo,
                                  partyName: dealer.name,
                                  grandTotal: pr.grandTotal,
                                  alreadyPaid: paid,
                                })
                              }
                            >
                              <IndianRupee size={18} strokeWidth={2.4} />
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

          <h4 className="cust-section-title">
            <Wallet size={16} /> Payments
          </h4>
          {!payments ? (
            <div className="categories-status">Loading…</div>
          ) : payments.length === 0 ? (
            <div className="categories-status">No payments recorded yet.</div>
          ) : (
            <div className="table-wrapper">
              <table className="data-table customers-bills-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th className="ta-right">Amount</th>
                    <th>Bill No</th>
                    <th className="ta-right">Balance Remaining</th>
                  </tr>
                </thead>
                <tbody>
                  {paymentRows.map(({ p, balanceRemaining }) => (
                    <tr
                      key={p.id}
                      title={`${p.method.replace('_', ' ')}${
                        p.note ? ` · ${p.note}` : ''
                      }`}
                    >
                      <td>{fmtDay(p.date)}</td>
                      <td className="ta-right">
                        <strong className="cf-amt-in">
                          ₹{fmtMoney(p.amount)}
                        </strong>
                      </td>
                      <td className="cust-bill-no">{p.refNumber}</td>
                      <td className="ta-right">
                        <strong>₹{fmtMoney(balanceRemaining)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setReload((k) => k + 1)}
          >
            Refresh
          </button>
          <button type="button" className="btn-primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default Dealers;
