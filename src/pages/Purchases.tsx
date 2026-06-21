/**
 * Purchases list page.
 *
 * Server-side paginated, mirrors Transactions.tsx layout. Add / Edit are
 * full-page routes (PurchaseForm), not modals — purchases can have many
 * line items so a small dialog is wrong UX.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  Search,
  X,
  Eye,
  SquarePen,
  Trash,
  RotateCcw,
  Trash2,
  CalendarDays,
  Filter,
  ShoppingCart,
  IndianRupee,
  FileText,
  Package as PackageIcon,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useDebounce } from '../hooks/useDebounce';
import { usePagedResource } from '../hooks/usePagedResource';
import SearchableSelect from '../components/SearchableSelect';
import {
  fetchPurchasesPage,
  togglePurchaseSoftDelete,
  hardDeletePurchases,
  type Purchase,
} from '../services/purchasesService';
import { fetchActiveDealers, type Dealer } from '../services/dealersService';
import '../styles/categories.css';
import '../styles/transactions.css';
import '../styles/purchases.css';

const Purchases: React.FC = () => {
  const navigate = useNavigate();
  const { isAdmin, isSuperAdmin } = useAuth();

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [dealerId, setDealerId] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [purchaseNo, setPurchaseNo] = useState('');
  const [createdBy, setCreatedBy] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showDeleted, setShowDeleted] = useState(false);
  const [page, setPage] = useState(1);
  const [limit] = useState(25);
  const [refreshKey, setRefreshKey] = useState(0);

  const [previewPurchase, setPreviewPurchase] = useState<Purchase | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [dealers, setDealers] = useState<Dealer[]>([]);

  // Load dealers once for the filter dropdown.
  useEffect(() => {
    fetchActiveDealers()
      .then(setDealers)
      .catch((err) => {
        // eslint-disable-next-line no-console
        console.warn('Failed to load dealers:', err);
      });
  }, []);

  const query = useMemo(
    () => ({
      page,
      limit,
      q: debouncedSearch.trim() || undefined,
      dealerId: dealerId || undefined,
      invoiceNo: invoiceNo.trim() || undefined,
      purchaseNo: purchaseNo.trim() || undefined,
      createdBy: createdBy.trim() || undefined,
      minAmount: minAmount.trim() ? Number(minAmount) : undefined,
      maxAmount: maxAmount.trim() ? Number(maxAmount) : undefined,
      from: dateFrom || undefined,
      to: dateTo || undefined,
      includeDeleted: showDeleted ? 'true' : undefined,
      _r: refreshKey || undefined,
    }),
    [
      page,
      limit,
      debouncedSearch,
      dealerId,
      invoiceNo,
      purchaseNo,
      createdBy,
      minAmount,
      maxAmount,
      dateFrom,
      dateTo,
      showDeleted,
      refreshKey,
    ]
  );

  const { data, loading, error, errorObj } = usePagedResource(
    fetchPurchasesPage,
    query
  );
  const purchases = data?.items ?? [];
  const totalPages = data?.totalPages ?? 0;
  const totalCount = data?.total ?? 0;

  useEffect(() => {
    setPage(1);
    setSelectedIds(new Set());
  }, [
    debouncedSearch,
    dealerId,
    invoiceNo,
    purchaseNo,
    createdBy,
    minAmount,
    maxAmount,
    dateFrom,
    dateTo,
    showDeleted,
  ]);

  const refresh = () => setRefreshKey((k) => k + 1);

  // ── Selection ──
  const visibleIds = purchases.map((p) => p.id);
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

  const summary = useMemo(() => {
    let totalAmount = 0;
    let totalQty = 0;
    let count = 0;
    for (const p of purchases) {
      if (p.isDeleted) continue;
      totalAmount += p.grandTotal;
      totalQty += p.totalQuantity;
      count += 1;
    }
    return { totalAmount, totalQty, count };
  }, [purchases]);

  const resetFilters = () => {
    setSearch('');
    setDealerId('');
    setInvoiceNo('');
    setPurchaseNo('');
    setCreatedBy('');
    setMinAmount('');
    setMaxAmount('');
    setDateFrom('');
    setDateTo('');
    setShowDeleted(false);
    setPage(1);
  };

  const toggleSoftDelete = async (p: Purchase) => {
    if (p.isDeleted && !isAdmin) return; // staff can't restore
    const action = p.isDeleted ? 'restore' : 'soft-delete';
    if (!window.confirm(`Are you sure you want to ${action} purchase ${p.purchaseNo}?`)) return;
    try {
      await togglePurchaseSoftDelete(p.id);
      refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed');
    }
  };

  const hardDeleteSelected = async () => {
    if (!isSuperAdmin || selectedIds.size === 0) return;
    if (
      !window.confirm(
        `Permanently delete ${selectedIds.size} purchase(s)? Active purchases will reverse stock.`
      )
    )
      return;
    try {
      await hardDeletePurchases([...selectedIds]);
      setSelectedIds(new Set());
      refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Hard delete failed');
    }
  };

  const fmtMoney = (n: number) =>
    n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtShortDate = (iso: string) => {
    if (!iso) return '—';
    const d = new Date(iso);
    return Number.isNaN(d.getTime())
      ? iso
      : d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: '2-digit' });
  };

  return (
    <div className="categories transactions-page purchases-page">
      <div className="categories-header">
        <div className="categories-header-left">
          <div className="categories-header-icon transactions-header-icon">
            <ShoppingCart size={32} strokeWidth={2.2} />
          </div>
          <div className="categories-header-text">
            <h1>Purchases</h1>
            <p>Stock-in entries from dealers · search, filter, audit</p>
          </div>
        </div>
        <div className="categories-stats">
          <span className="stat-chip">
            Total <strong>{totalCount}</strong>
          </span>
          <button className="btn-add" onClick={() => navigate('/purchases/new')}>
            <Plus size={20} />
            <span>Add Purchase</span>
          </button>
        </div>
      </div>

      {!loading && !error && (
        <div className="tx-summary-grid">
          {isAdmin && (
            <div className="tx-summary-card tx-summary-sale">
              <div className="tx-summary-icon">
                <IndianRupee size={22} />
              </div>
              <div className="tx-summary-body">
                <span className="tx-summary-label">Page Total Spend</span>
                <strong>₹{fmtMoney(summary.totalAmount)}</strong>
              </div>
            </div>
          )}
          <div className="tx-summary-card tx-summary-bills">
            <div className="tx-summary-icon">
              <FileText size={22} />
            </div>
            <div className="tx-summary-body">
              <span className="tx-summary-label">Active Purchases</span>
              <strong>{summary.count}</strong>
            </div>
          </div>
          <div className="tx-summary-card tx-summary-qty">
            <div className="tx-summary-icon">
              <PackageIcon size={22} />
            </div>
            <div className="tx-summary-body">
              <span className="tx-summary-label">Items Received</span>
              <strong>{summary.totalQty}</strong>
            </div>
          </div>
        </div>
      )}

      <div className="tx-filters">
        <div className="tx-filter-row">
          <div className="search-bar tx-search">
            <Search size={20} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by purchase no, invoice, dealer, notes…"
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

        <div className="tx-filter-row tx-filter-row-flex">
          <div className="tx-filter-label">Dealer</div>
          <SearchableSelect
            className="toolbar-filter"
            options={dealers.map((d) => ({ value: d.id, label: d.name }))}
            value={dealerId}
            onChange={setDealerId}
            placeholder="All dealers"
            searchPlaceholder="Search dealers…"
            allowClear
            size="sm"
          />
          <input
            className="purchase-filter-input"
            type="text"
            placeholder="Invoice no"
            value={invoiceNo}
            onChange={(e) => setInvoiceNo(e.target.value)}
          />
          <input
            className="purchase-filter-input"
            type="text"
            placeholder="Purchase no"
            value={purchaseNo}
            onChange={(e) => setPurchaseNo(e.target.value)}
          />
          <input
            className="purchase-filter-input"
            type="text"
            placeholder="Created by"
            value={createdBy}
            onChange={(e) => setCreatedBy(e.target.value)}
          />
        </div>

        <div className="tx-filter-row tx-filter-row-flex">
          <div className={`date-range-filter${dateFrom || dateTo ? ' date-active' : ''}`}>
            <div className="date-range-icon-wrap">
              <CalendarDays size={16} />
            </div>
            <div className="date-range-inputs">
              <div className="date-input-slot">
                <label htmlFor="pdate-from">FROM</label>
                <input
                  id="pdate-from"
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  max={dateTo || undefined}
                />
              </div>
              <span className="date-range-arrow">→</span>
              <div className="date-input-slot">
                <label htmlFor="pdate-to">TO</label>
                <input
                  id="pdate-to"
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  min={dateFrom || undefined}
                />
              </div>
            </div>
          </div>
          {isAdmin && (
            <div className="purchase-amount-filter">
              <span>₹</span>
              <input
                type="text"
                inputMode="decimal"
                value={minAmount}
                placeholder="Min"
                onChange={(e) => setMinAmount(e.target.value.replace(/[^\d.]/g, ''))}
              />
              <span>→</span>
              <input
                type="text"
                inputMode="decimal"
                value={maxAmount}
                placeholder="Max"
                onChange={(e) => setMaxAmount(e.target.value.replace(/[^\d.]/g, ''))}
              />
            </div>
          )}
          {isAdmin && (
            <label className="toggle-deleted">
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
            <button className="btn-hard-delete" onClick={hardDeleteSelected}>
              <Trash2 size={16} />
              Hard Delete ({selectedIds.size})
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
          {purchases.length === 0 ? (
            <div className="categories-status">No purchases match your filters.</div>
          ) : (
            <>
              <div className="table-wrapper">
                <table className="data-table tx-table">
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
                      <th>Purchase No</th>
                      <th>Date</th>
                      <th>Dealer</th>
                      <th>Invoice No</th>
                      <th>Items</th>
                      <th>Qty</th>
                      {isAdmin && <th>Grand Total</th>}
                      <th>Created By</th>
                      <th>Last Edited By</th>
                      <th>Status</th>
                      <th className="col-actions">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {purchases.map((p) => (
                      <tr
                        key={p.id}
                        className={[
                          p.isDeleted ? 'row-deleted' : '',
                          selectedIds.has(p.id) ? 'row-selected' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        {isSuperAdmin && (
                          <td className="col-check">
                            <input
                              type="checkbox"
                              className="row-checkbox"
                              checked={selectedIds.has(p.id)}
                              onChange={() => toggleRow(p.id)}
                            />
                          </td>
                        )}
                        <td>
                          <button
                            className="tx-bill-link"
                            onClick={() => setPreviewPurchase(p)}
                            title="View purchase"
                          >
                            {p.purchaseNo}
                          </button>
                        </td>
                        <td>{fmtShortDate(p.purchaseDate)}</td>
                        <td>{p.dealerName}</td>
                        <td>{p.invoiceNo}</td>
                        <td>{p.items.length}</td>
                        <td>{p.totalQuantity}</td>
                        {isAdmin && (
                          <td>
                            <strong>₹{fmtMoney(p.grandTotal)}</strong>
                          </td>
                        )}
                        <td>
                          <div>{p.createdBy}</div>
                          <small className="muted">{fmtShortDate(p.createdAt)}</small>
                        </td>
                        <td>
                          {p.updatedBy && p.updatedAt !== p.createdAt ? (
                            <>
                              <div>{p.updatedBy}</div>
                              <small className="muted">{fmtShortDate(p.updatedAt)}</small>
                            </>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td>
                          {p.isDeleted ? (
                            <span className="status-pill status-inactive">Deleted</span>
                          ) : (
                            <span className="status-pill status-active">Active</span>
                          )}
                        </td>
                        <td className="col-actions">
                          <div className="row-actions">
                            <button
                              className="action-btn edit"
                              title="View"
                              onClick={() => setPreviewPurchase(p)}
                            >
                              <Eye size={20} strokeWidth={2.4} />
                            </button>
                            {!p.isDeleted && (
                              <button
                                className="action-btn edit"
                                title="Edit"
                                onClick={() => navigate(`/purchases/${p.id}/edit`)}
                              >
                                <SquarePen size={20} strokeWidth={2.4} />
                              </button>
                            )}
                            {(isAdmin || !p.isDeleted) && (
                              <button
                                className={`action-btn ${p.isDeleted ? 'restore' : 'delete'}`}
                                title={p.isDeleted ? 'Restore' : 'Soft delete'}
                                onClick={() => toggleSoftDelete(p)}
                              >
                                {p.isDeleted ? (
                                  <RotateCcw size={20} strokeWidth={2.4} />
                                ) : (
                                  <Trash size={20} strokeWidth={2.4} />
                                )}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="pagination">
                  <div className="pagination-info">
                    Page <strong>{page}</strong> of <strong>{totalPages}</strong> · {totalCount} total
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
        </>
      )}

      {previewPurchase && (
        <PurchasePreview
          purchase={previewPurchase}
          onClose={() => setPreviewPurchase(null)}
          onEdit={(id) => {
            setPreviewPurchase(null);
            navigate(`/purchases/${id}/edit`);
          }}
        />
      )}
    </div>
  );
};

/* ============================================================
   Read-only purchase preview modal
   ============================================================ */

interface PreviewProps {
  purchase: Purchase;
  onClose: () => void;
  onEdit: (id: string) => void;
}

const PurchasePreview: React.FC<PreviewProps> = ({ purchase, onClose, onEdit }) => {
  const { isAdmin } = useAuth();
  const fmtMoney = (n: number) =>
    n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtDate = (iso: string) => {
    if (!iso) return '—';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString();
  };

  return (
    <div className="modal-backdrop invoice-backdrop" onClick={onClose}>
      <div
        className="invoice-shell purchase-preview"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="invoice-toolbar">
          <div className="invoice-toolbar-left">
            <ShoppingCart size={20} />
            <span style={{ marginLeft: 8, fontWeight: 700 }}>{purchase.purchaseNo}</span>
            {purchase.isDeleted && (
              <span className="status-pill status-inactive" style={{ marginLeft: 12 }}>
                Deleted
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {!purchase.isDeleted && (
              <button className="btn-add" onClick={() => onEdit(purchase.id)}>
                <SquarePen size={16} /> Edit
              </button>
            )}
            <button className="modal-close" onClick={onClose} aria-label="Close">
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="purchase-preview-body">
          <div className="purchase-preview-meta">
            <div>
              <span>Dealer</span>
              <strong>{purchase.dealerName}</strong>
            </div>
            <div>
              <span>Invoice</span>
              <strong>{purchase.invoiceNo}</strong>
            </div>
            <div>
              <span>Invoice Date</span>
              <strong>{fmtDate(purchase.invoiceDate)}</strong>
            </div>
            <div>
              <span>Purchase Date</span>
              <strong>{fmtDate(purchase.purchaseDate)}</strong>
            </div>
            <div>
              <span>Payment</span>
              <strong>{purchase.paymentType}</strong>
            </div>
            <div>
              <span>Created By</span>
              <strong>{purchase.createdBy}</strong>
            </div>
          </div>

          {purchase.notes && (
            <div className="purchase-preview-notes">
              <span>Notes</span>
              <p>{purchase.notes}</p>
            </div>
          )}

          <table className="data-table" style={{ marginTop: 16 }}>
            <thead>
              <tr>
                <th>#</th>
                <th>Product</th>
                <th>Qty</th>
                <th>Free</th>
                {isAdmin && <th>Purchase Price</th>}
                <th>MRP</th>
                <th>Selling</th>
                <th>Tax %</th>
                {isAdmin && <th>Total</th>}
              </tr>
            </thead>
            <tbody>
              {purchase.items.map((it, idx) => (
                <tr key={`${it.productId}_${idx}`}>
                  <td>{idx + 1}</td>
                  <td>{it.productName}</td>
                  <td>{it.qty}</td>
                  <td>{it.freeQty}</td>
                  {isAdmin && <td>₹{fmtMoney(it.purchasePrice)}</td>}
                  <td>₹{fmtMoney(it.mrp)}</td>
                  <td>₹{fmtMoney(it.sellingPrice)}</td>
                  <td>{it.tax}%</td>
                  {isAdmin && <td>₹{fmtMoney(it.total)}</td>}
                </tr>
              ))}
            </tbody>
          </table>

          {isAdmin && (
            <div className="purchase-preview-totals">
              <div>
                <span>Subtotal</span>
                <strong>₹{fmtMoney(purchase.subtotal)}</strong>
              </div>
              <div>
                <span>Tax</span>
                <strong>₹{fmtMoney(purchase.taxAmount)}</strong>
              </div>
              <div className="grand">
                <span>Grand Total</span>
                <strong>₹{fmtMoney(purchase.grandTotal)}</strong>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Purchases;
