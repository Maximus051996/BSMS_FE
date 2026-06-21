import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  History,
  ArrowDownToLine,
  ArrowUpFromLine,
  SquarePen,
  Trash,
  X,
  CalendarDays,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useDebounce } from '../hooks/useDebounce';
import useEscapeKey from '../hooks/useEscapeKey';
import { usePagedResource } from '../hooks/usePagedResource';
import SearchableSelect from '../components/SearchableSelect';
import {
  loadStockMovements,
  saveStockMovements,
  computeAvailableQuantity,
  groupMovementsByDay,
  fetchStockPage,
  type StockMovement,
  type MovementType,
} from '../services/stockService';
import {
  fetchProductsFromServer,
  loadProducts,
  type Product,
} from '../services/productsService';
import {
  fetchCategoriesFromServer,
  loadCategories,
  type Category,
} from '../services/categoriesService';
import {
  downloadStockMovementsAsExcel,
  writeStockMovementsToSeedExcel,
} from '../services/excelService';
import '../styles/categories.css';
import '../styles/products.css';

type FilterType = 'ALL' | 'IN' | 'OUT';

interface EditState {
  id: string;
  productId: string;
  productName: string;
  type: MovementType;
  quantity: string;
  note: string;
}

const StockHistory: React.FC = () => {
  const { user, isAdmin } = useAuth();
  const actor = user?.name ?? user?.email ?? 'unknown';

  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebounce(searchTerm, 300);

  const [filterType, setFilterType] = useState<FilterType>('ALL');
  const [filterCategoryId, setFilterCategoryId] = useState<string>('');
  const [filterProductId, setFilterProductId] = useState<string>('');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [exporting, setExporting] = useState(false);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);

  const [editState, setEditState] = useState<EditState | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  // Initial load — prefer the BE so the FE shows what's persisted.
  // The stock page is now read-only audit log; mutations happen via
  // Products (manual IN/OUT) or Bills/Purchases (automatic).
  useEffect(() => {
    let alive = true;
    Promise.all([fetchProductsFromServer(), fetchCategoriesFromServer()])
      .then(([p, c]) => {
        if (!alive) return;
        setProducts(p);
        setCategories(c);
      })
      .catch(() => {
        if (!alive) return;
        Promise.all([loadProducts(), loadCategories()])
          .then(([p, c]) => {
            if (!alive) return;
            setProducts(p);
            setCategories(c);
          })
          .catch((e: unknown) => {
            // eslint-disable-next-line no-console
            console.error('Failed to load reference data:', e);
          });
      });
    // load full movements list as well so the read-only cards stay populated
    // when the user navigates back from another page.
    loadStockMovements()
      .then((m) => alive && setMovements(m))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Build a productId set when a category filter is active
  const productsInCategory = useMemo(() => {
    if (!filterCategoryId) return null;
    return new Set(
      products
        .filter((p) => p.categoryId === filterCategoryId)
        .map((p) => p.id)
    );
  }, [products, filterCategoryId]);

  /* ───────── Build query params for server-side pagination ───────── */
  const stockQuery = useMemo(
    () => ({
      page,
      limit,
      q: debouncedSearch.trim() || undefined,
      from: dateFrom || undefined,
      to: dateTo || undefined,
      type: filterType !== 'ALL' ? filterType : undefined,
      productId: filterProductId || undefined,
    }),
    [page, limit, debouncedSearch, dateFrom, dateTo, filterType, filterProductId]
  );

  /* ───────── Fetch paginated stock movements ───────── */
  const { data: stockPage, loading, error, errorObj } = usePagedResource(
    fetchStockPage,
    stockQuery
  );

  const pageMovements = stockPage?.items ?? [];
  const totalPages = stockPage?.totalPages ?? 0;
  const totalMovements = stockPage?.total ?? 0;

  // For local filtering by category (since server doesn't filter by category)
  const filtered = useMemo(() => {
    if (!productsInCategory) return pageMovements;
    return pageMovements.filter((m) => productsInCategory.has(m.productId));
  }, [pageMovements, productsInCategory]);

  const grouped = useMemo(() => groupMovementsByDay(filtered), [filtered]);

  const totals = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    for (const m of filtered) {
      if (m.type === 'IN') totalIn += m.quantity;
      else totalOut += m.quantity;
    }
    return { totalIn, totalOut, count: filtered.length };
  }, [filtered]);

  /**
   * Recompute balanceAfter for ALL movements of a given product, in chronological order.
   * Returns a new movements array.
   */
  const recomputeBalances = (
    list: StockMovement[],
    productId: string,
    product: Product | undefined
  ): StockMovement[] => {
    if (!product) return list;
    // Sort movements for this product by date ascending
    const productMovements = list
      .filter((m) => m.productId === productId)
      .sort((a, b) => (a.date < b.date ? -1 : 1));

    let running = product.beginningQuantity;
    const newBalances = new Map<string, number>();
    for (const m of productMovements) {
      running = m.type === 'IN' ? running + m.quantity : running - m.quantity;
      newBalances.set(m.id, running);
    }
    return list.map((m) =>
      newBalances.has(m.id)
        ? { ...m, balanceAfter: newBalances.get(m.id)! }
        : m
    );
  };

  const persist = (next: StockMovement[]) => {
    setMovements(next);
    saveStockMovements(next);
  };

  const openEdit = (m: StockMovement) => {
    setEditState({
      id: m.id,
      productId: m.productId,
      productName: m.productName,
      type: m.type,
      quantity: String(m.quantity),
      note: m.note,
    });
    setEditError(null);
  };

  const closeEdit = () => {
    setEditState(null);
    setEditError(null);
  };

  // Close edit modal on Escape
  useEscapeKey(closeEdit, !!editState);

  const num = (s: string) => {
    const n = Number(s);
    return Number.isFinite(n) ? n : 0;
  };

  const submitEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editState) return;
    const qty = num(editState.quantity);
    if (qty <= 0) {
      setEditError('Quantity must be greater than zero');
      return;
    }
    const product = products.find((p) => p.id === editState.productId);

    // Update the movement first (without balance), then recompute balances for that product
    const now = new Date().toISOString();
    const updated = movements.map((m) =>
      m.id === editState.id
        ? {
            ...m,
            type: editState.type,
            quantity: qty,
            note: editState.note.trim(),
            createdBy: actor,
            createdAt: now,
          }
        : m
    );

    // Validate: check that no OUT goes negative after recompute
    if (product) {
      const productMovements = updated
        .filter((m) => m.productId === editState.productId)
        .sort((a, b) => (a.date < b.date ? -1 : 1));
      let running = product.beginningQuantity;
      for (const m of productMovements) {
        running = m.type === 'IN' ? running + m.quantity : running - m.quantity;
        if (running < 0) {
          setEditError(
            'This change would make stock negative for this product at some point in history.'
          );
          return;
        }
      }
    }

    const recomputed = recomputeBalances(updated, editState.productId, product);
    persist(recomputed);
    closeEdit();
  };

  const handleDelete = (m: StockMovement) => {
    if (!isAdmin) return; // staff cannot delete movements
    const product = products.find((p) => p.id === m.productId);
    const filtered = movements.filter((x) => x.id !== m.id);

    // Validate that removing this movement won't make stock negative
    if (product) {
      const productMovements = filtered
        .filter((x) => x.productId === m.productId)
        .sort((a, b) => (a.date < b.date ? -1 : 1));
      let running = product.beginningQuantity;
      for (const x of productMovements) {
        running = x.type === 'IN' ? running + x.quantity : running - x.quantity;
        if (running < 0) {
          alert(
            'Cannot delete: removing this entry would make stock go negative at some point in history.'
          );
          return;
        }
      }
    }

    if (!window.confirm('Delete this stock movement permanently?')) return;
    const recomputed = recomputeBalances(filtered, m.productId, product);
    persist(recomputed);
  };

  const formatTime = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleTimeString();
  };

  const formatDay = (day: string) => {
    if (!day) return 'Unknown';
    const d = new Date(day);
    if (Number.isNaN(d.getTime())) return day;
    return d.toLocaleDateString(undefined, {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await writeStockMovementsToSeedExcel(movements);
      await downloadStockMovementsAsExcel(movements);
    } catch (err) {
      console.error('Export failed:', err);
      alert('Export failed. Make sure the backend server is running.');
    } finally {
      setExporting(false);
    }
  };

  // Live preview of new balance during edit
  const editPreviewBalance = useMemo(() => {
    if (!editState) return 0;
    const product = products.find((p) => p.id === editState.productId);
    if (!product) return 0;
    // Replace the edited movement and recompute up to it (but show end-of-history balance for simplicity)
    const updated = movements.map((m) =>
      m.id === editState.id
        ? {
            ...m,
            type: editState.type,
            quantity: num(editState.quantity),
          }
        : m
    );
    return computeAvailableQuantity(
      product,
      updated.filter((x) => x.productId === editState.productId)
    );
  }, [editState, movements, products]);

  return (
    <div className="categories">
      <div className="categories-header">
        <div className="categories-header-left">
          <div className="categories-header-icon">
            <History size={32} strokeWidth={2.2} />
          </div>
          <div className="categories-header-text">
            <h1>Stock History</h1>
            <p>Day-wise audit trail of all stock movements (Stock In and Stock Out)</p>
          </div>
        </div>
        <div className="categories-stats">
          <span className="stat-chip">
            Records <strong>{totals.count}</strong>
          </span>
          <span className="stat-chip stat-active">
            In <strong>+{totals.totalIn}</strong>
          </span>
          <span className="stat-chip stat-deleted">
            Out <strong>−{totals.totalOut}</strong>
          </span>
          <button
            className="btn-export"
            onClick={handleExport}
            disabled={exporting || movements.length === 0}
          >
            {exporting ? 'Exporting...' : 'Export'}
          </button>
        </div>
      </div>

      <div className="categories-toolbar">
        <div className="search-bar">
          <Search size={20} />
          <input
            type="text"
            placeholder="Search by product, note or user..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          {searchTerm && (
            <button className="search-clear" onClick={() => setSearchTerm('')} title="Clear">
              <X size={16} />
            </button>
          )}
        </div>

        <SearchableSelect
          className="toolbar-filter"
          options={categories
            .filter((c) => !c.isDeleted)
            .map((c) => ({ value: c.id, label: c.name }))}
          value={filterCategoryId}
          onChange={(v) => {
            setFilterCategoryId(v);
            setFilterProductId('');
          }}
          placeholder="All categories"
          searchPlaceholder="Search categories..."
          allowClear
          size="sm"
        />

        <SearchableSelect
          className="toolbar-filter"
          options={products
            .filter(
              (p) =>
                !p.isDeleted &&
                (!filterCategoryId || p.categoryId === filterCategoryId)
            )
            .map((p) => ({
              value: p.id,
              label: p.name,
              description: p.categoryName,
            }))}
          value={filterProductId}
          onChange={setFilterProductId}
          placeholder="All products"
          searchPlaceholder="Search products..."
          allowClear
          size="sm"
        />

        {/* Date range filter */}
        <div className={`date-range-filter${(dateFrom || dateTo) ? ' date-active' : ''}`}>
          <div className="date-range-icon-wrap">
            <CalendarDays size={16} />
          </div>
          <div className="date-range-inputs">
            <div className="date-input-slot">
              <label htmlFor="date-from">FROM</label>
              <input
                id="date-from"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                max={dateTo || undefined}
              />
            </div>
            <span className="date-range-arrow">→</span>
            <div className="date-input-slot">
              <label htmlFor="date-to">TO</label>
              <input
                id="date-to"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                min={dateFrom || undefined}
              />
            </div>
          </div>
          {(dateFrom || dateTo) && (
            <button
              type="button"
              className="date-range-clear"
              title="Clear date filter"
              onClick={() => { setDateFrom(''); setDateTo(''); }}
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="movement-filter">
          <button
            type="button"
            className={`filter-btn ${filterType === 'ALL' ? 'active' : ''}`}
            onClick={() => setFilterType('ALL')}
          >
            All
          </button>
          <button
            type="button"
            className={`filter-btn filter-in ${filterType === 'IN' ? 'active' : ''}`}
            onClick={() => setFilterType('IN')}
          >
            <ArrowDownToLine size={14} /> Stock In
          </button>
          <button
            type="button"
            className={`filter-btn filter-out ${filterType === 'OUT' ? 'active' : ''}`}
            onClick={() => setFilterType('OUT')}
          >
            <ArrowUpFromLine size={14} /> Stock Out
          </button>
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
          {grouped.length === 0 ? (
            <div className="categories-status">No stock movements found.</div>
          ) : (
            <div className="stock-day-list">
              {grouped.map((g) => {
                const dayIn = g.items
                  .filter((i) => i.type === 'IN')
                  .reduce((s, i) => s + i.quantity, 0);
                const dayOut = g.items
                  .filter((i) => i.type === 'OUT')
                  .reduce((s, i) => s + i.quantity, 0);
                return (
                  <section key={g.day} className="stock-day">
                    <header className="stock-day-header">
                      <h3>{formatDay(g.day)}</h3>
                      <div className="stock-day-totals">
                        <span className="day-total day-in">+{dayIn}</span>
                        <span className="day-total day-out">−{dayOut}</span>
                        <span className="day-total day-net">
                          Net {dayIn - dayOut >= 0 ? '+' : ''}
                          {dayIn - dayOut}
                        </span>
                      </div>
                    </header>

                    <div className="table-wrapper">
                      <table className="data-table stock-table">
                        <thead>
                          <tr>
                            <th className="col-time">Time</th>
                            <th className="col-name">Product</th>
                            <th className="col-type">Type</th>
                            <th className="col-qty">Qty</th>
                            <th className="col-balance">Balance After</th>
                            <th className="col-note">Note</th>
                            <th className="col-by">By</th>
                            <th className="col-actions">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {g.items.map((m) => (
                            <tr key={m.id}>
                              <td className="col-time">{formatTime(m.date)}</td>
                              <td className="col-name">{m.productName}</td>
                              <td className="col-type">
                                {m.type === 'IN' ? (
                                  <span className="movement-pill movement-in">
                                    <ArrowDownToLine size={14} />
                                    Stock In
                                  </span>
                                ) : (
                                  <span className="movement-pill movement-out">
                                    <ArrowUpFromLine size={14} />
                                    Stock Out
                                  </span>
                                )}
                              </td>
                              <td className="col-qty">
                                <strong
                                  className={
                                    m.type === 'IN' ? 'text-in' : 'text-out'
                                  }
                                >
                                  {m.type === 'IN' ? '+' : '−'}
                                  {m.quantity}
                                </strong>
                              </td>
                              <td className="col-balance">{m.balanceAfter}</td>
                              <td className="col-note">
                                {m.note || <span className="muted">—</span>}
                              </td>
                              <td className="col-by">{m.createdBy}</td>
                              <td className="col-actions">
                                <span className="muted small" title="Stock history is an audit log. Mutations happen via Products / Bills / Purchases.">
                                  —
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                );
              })}
            </div>
          )}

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

      {/* Edit Movement Modal */}
      {editState && (
        <div className="modal-backdrop" onClick={closeEdit}>
          <div
            className="modal modal-stock"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mov-edit-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`modal-hero ${
                editState.type === 'IN' ? 'hero-in' : 'hero-out'
              }`}
            >
              <div className="modal-hero-icon">
                <SquarePen size={26} />
              </div>
              <div className="modal-hero-text">
                <h2 id="mov-edit-title">Edit Stock Movement</h2>
                <p>{editState.productName}</p>
              </div>
              <button
                type="button"
                className="modal-close"
                onClick={closeEdit}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            <form className="modal-form" onSubmit={submitEdit}>
              <div className="field">
                <span>Movement Type</span>
                <div className="priority-picker" role="radiogroup">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={editState.type === 'IN'}
                    className={`priority-option priority-low ${
                      editState.type === 'IN' ? 'selected' : ''
                    }`}
                    onClick={() =>
                      setEditState((s) => (s ? { ...s, type: 'IN' } : s))
                    }
                  >
                    Stock In
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={editState.type === 'OUT'}
                    className={`priority-option priority-high ${
                      editState.type === 'OUT' ? 'selected' : ''
                    }`}
                    onClick={() =>
                      setEditState((s) => (s ? { ...s, type: 'OUT' } : s))
                    }
                  >
                    Stock Out
                  </button>
                </div>
              </div>

              <label className="field">
                <span>Quantity *</span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={editState.quantity}
                  onChange={(e) =>
                    setEditState((s) =>
                      s ? { ...s, quantity: e.target.value } : s
                    )
                  }
                  autoFocus
                />
              </label>

              <label className="field">
                <span>Note</span>
                <input
                  type="text"
                  value={editState.note}
                  onChange={(e) =>
                    setEditState((s) =>
                      s ? { ...s, note: e.target.value } : s
                    )
                  }
                  placeholder="e.g. Purchase invoice #1234"
                  maxLength={200}
                />
              </label>

              <div className="stock-preview">
                <div className="stock-preview-row total">
                  <span>Product final balance after edit</span>
                  <strong>{editPreviewBalance}</strong>
                </div>
              </div>

              {editError && <div className="form-error">{editError}</div>}

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-cancel"
                  onClick={closeEdit}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`btn-save ${
                    editState.type === 'IN' ? 'btn-save-in' : 'btn-save-out'
                  }`}
                  disabled={num(editState.quantity) <= 0}
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default StockHistory;
