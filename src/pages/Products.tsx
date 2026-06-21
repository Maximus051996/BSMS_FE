import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  SquarePen,
  Search,
  X,
  RotateCcw,
  Trash,
  Trash2,
  Package,
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  History,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  Download,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useDebounce } from '../hooks/useDebounce';
import useEscapeKey from '../hooks/useEscapeKey';
import SearchableSelect from '../components/SearchableSelect';
import {
  loadCategories,
  type Category,
} from '../services/categoriesService';
import {
  loadProducts,
  saveProducts,
  parseImportRows,
  readWorkbookRows,
  buildImportTemplate,
  fetchProductsFromServer,
  createProductOnServer,
  updateProductOnServer,
  toggleProductSoftDeleteOnServer,
  hardDeleteProductsOnServer,
  type Product,
  type ParsedImportRow,
} from '../services/productsService';
import {
  loadStockMovements,
  saveStockMovements,
  computeAvailableQuantity,
  createStockMovementOnServer,
  fetchAllStockMovements,
  type StockMovement,
  type MovementType,
} from '../services/stockService';
import {
  fetchCategoriesFromServer,
} from '../services/categoriesService';
import {
  downloadProductsAsExcel,
  writeProductsToSeedExcel,
} from '../services/excelService';
import '../styles/categories.css';
import '../styles/products.css';

const PAGE_SIZE_OPTIONS = [25, 50, 100, 200] as const;

interface FormState {
  id?: string;
  name: string;
  barcode: string;
  mrp: string;
  categoryId: string;
  beginningQuantity: string;
  lowQuantityAlert: string;
  retailPercentage: string;
  shopPercentage: string;
  wholesalePercentage: string;
  customPercentage: string;
}

const emptyForm: FormState = {
  name: '',
  barcode: '',
  mrp: '',
  categoryId: '',
  beginningQuantity: '0',
  lowQuantityAlert: '0',
  retailPercentage: '0',
  shopPercentage: '0',
  wholesalePercentage: '0',
  customPercentage: '0',
};

interface StockFormState {
  productId: string;
  type: MovementType;
  quantity: string;
  note: string;
}

const emptyStockForm: StockFormState = {
  productId: '',
  type: 'IN',
  quantity: '',
  note: '',
};

const Products: React.FC = () => {
  const navigate = useNavigate();
  const { user, isAdmin, isSuperAdmin } = useAuth();
  const actor = user?.name ?? user?.email ?? 'unknown';

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebounce(searchTerm, 300);

  const [showDeleted, setShowDeleted] = useState(false);
  const [showLowStockOnly, setShowLowStockOnly] = useState(false);
  const [filterCategoryId, setFilterCategoryId] = useState<string>('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(25);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);

  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [stockForm, setStockForm] = useState<StockFormState>(emptyStockForm);
  const [stockFormError, setStockFormError] = useState<string | null>(null);

  const [exporting, setExporting] = useState(false);

  // Checkbox selection for hard-delete
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Import modal state
  const [importOpen, setImportOpen] = useState(false);

  // Initial load — prefer the BE for products / categories / stock so the
  // xlsx is the source of truth. Falls back to the legacy local seed/cache
  // only if the BE is unreachable.
  useEffect(() => {
    let alive = true;
    Promise.all([
      fetchProductsFromServer(),
      fetchCategoriesFromServer(),
      fetchAllStockMovements(),
    ])
      .then(([p, c, m]) => {
        if (!alive) return;
        setProducts(p);
        setCategories(c);
        setMovements(m);
        // refresh local caches so cross-page reads stay coherent
        saveProducts(p);
        saveStockMovements(m);
      })
      .catch(() => {
        if (!alive) return;
        Promise.all([loadProducts(), loadCategories(), loadStockMovements()])
          .then(([p, c, m]) => {
            if (!alive) return;
            setProducts(p);
            setCategories(c);
            setMovements(m);
          })
          .catch((e2: unknown) => {
            if (alive) setError(e2 instanceof Error ? e2.message : 'Failed to load');
          });
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    setPage(1);
    setSelectedIds(new Set());
  }, [debouncedSearch, showDeleted, pageSize, filterCategoryId, showLowStockOnly]);

  // Active categories for the dropdown
  const activeCategories = useMemo(
    () => categories.filter((c) => !c.isDeleted),
    [categories]
  );

  // Movements indexed by productId for fast lookup
  const movementsByProduct = useMemo(() => {
    const map = new Map<string, StockMovement[]>();
    for (const m of movements) {
      if (!map.has(m.productId)) map.set(m.productId, []);
      map.get(m.productId)!.push(m);
    }
    return map;
  }, [movements]);

  const productAvailable = (p: Product) =>
    computeAvailableQuantity(p, movementsByProduct.get(p.id) ?? []);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return products.filter((p) => {
      // When showDeleted is ON → show ONLY deleted products
      // When showDeleted is OFF → show ONLY active products
      if (showDeleted && !p.isDeleted) return false;
      if (!showDeleted && p.isDeleted) return false;
      if (filterCategoryId && p.categoryId !== filterCategoryId) return false;
      if (showLowStockOnly && (p.isDeleted || productAvailable(p) > p.lowQuantityAlert)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
      );
    });
  }, [products, debouncedSearch, showDeleted, filterCategoryId, showLowStockOnly, movementsByProduct]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * pageSize;
  const visible = filtered.slice(pageStart, pageStart + pageSize);

  // Checkbox helpers
  const visibleIds = visible.map((p) => p.id);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
  const someVisibleSelected = visibleIds.some((id) => selectedIds.has(id));

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleIds.forEach((id) => next.delete(id));
      } else {
        visibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  // Sync header checkbox indeterminate state
  const headerCheckboxRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const el = headerCheckboxRef.current;
    if (!el) return;
    el.checked = allVisibleSelected;
    el.indeterminate = someVisibleSelected && !allVisibleSelected;
  }, [allVisibleSelected, someVisibleSelected]);

  const persistProducts = (next: Product[]) => {
    setProducts(next);
    saveProducts(next);
  };

  // Bulk hard delete — permanently erases all checked rows (superadmin only)
  // Bulk hard delete — superadmin only
  const hardDeleteSelected = async () => {
    if (!isSuperAdmin || selectedIds.size === 0) return;
    if (
      !window.confirm(
        `Permanently delete ${selectedIds.size} product${selectedIds.size === 1 ? '' : 's'}?`
      )
    )
      return;
    try {
      await hardDeleteProductsOnServer([...selectedIds]);
      const refreshed = await fetchProductsFromServer();
      persistProducts(refreshed);
      setSelectedIds(new Set());
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Hard delete failed');
    }
  };

  const persistMovements = (next: StockMovement[]) => {
    setMovements(next);
    saveStockMovements(next);
  };

  const openCreate = () => {
    setForm({ ...emptyForm });
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (product: Product) => {
    setForm({
      id: product.id,
      name: product.name,
      barcode: product.barcode,
      mrp: String(product.mrp),
      categoryId: product.categoryId,
      beginningQuantity: String(product.beginningQuantity),
      lowQuantityAlert: String(product.lowQuantityAlert),
      retailPercentage: String(product.retailPercentage),
      shopPercentage: String(product.shopPercentage),
      wholesalePercentage: String(product.wholesalePercentage),
      customPercentage: String(product.customPercentage),
    });
    setFormError(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setForm(emptyForm);
    setFormError(null);
  };

  const num = (s: string) => {
    const n = Number(s);
    return Number.isFinite(n) ? n : 0;
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) {
      setFormError('Product name is required');
      return;
    }
    if (!form.categoryId) {
      setFormError('Please select a category');
      return;
    }
    const cat = categories.find((c) => c.id === form.categoryId);
    if (!cat) {
      setFormError('Selected category not found');
      return;
    }
    if (num(form.mrp) < 0) {
      setFormError('MRP cannot be negative');
      return;
    }
    if (num(form.beginningQuantity) < 0) {
      setFormError('Beginning quantity cannot be negative');
      return;
    }

    const payload = {
      name,
      barcode: form.barcode.trim(),
      mrp: num(form.mrp),
      categoryId: cat.id,
      beginningQuantity: num(form.beginningQuantity),
      lowQuantityAlert: num(form.lowQuantityAlert),
      retailPercentage: num(form.retailPercentage),
      shopPercentage: num(form.shopPercentage),
      wholesalePercentage: num(form.wholesalePercentage),
      customPercentage: num(form.customPercentage),
    };

    try {
      if (form.id) {
        await updateProductOnServer(form.id, payload);
      } else {
        await createProductOnServer(payload);
      }
      const refreshed = await fetchProductsFromServer();
      persistProducts(refreshed);
      closeModal();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save');
    }
  };

  // Soft delete / restore — staff can soft-delete, but only admin/superadmin
  // can RESTORE a deleted row (matches Categories behaviour and BE contract).
  const toggleDelete = async (product: Product) => {
    if (product.isDeleted && !isAdmin) return; // staff can't restore
    try {
      await toggleProductSoftDeleteOnServer(product.id);
      const refreshed = await fetchProductsFromServer();
      persistProducts(refreshed);
      const remainingDeleted = refreshed.filter((p) => p.isDeleted).length;
      if (remainingDeleted === 0) setShowDeleted(false);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to toggle');
    }
  };

  // Removed legacy local toggleDelete body (now server-driven above).
  const _toggleDeleteLegacyUnused = (product: Product) => {
    if (!isAdmin) return;
    const now = new Date().toISOString();
    const next = products.map((p) =>
      p.id === product.id
        ? {
            ...p,
            isDeleted: !p.isDeleted,
            deletedBy: !p.isDeleted ? actor : '',
            deletedAt: !p.isDeleted ? now : '',
            updatedBy: actor,
            updatedAt: now,
          }
        : p
    );
    persistProducts(next);
  };
  void _toggleDeleteLegacyUnused;

  /* ---- Stock movement actions ---- */

  const openStockModal = (product: Product, type: MovementType) => {
    setStockForm({
      productId: product.id,
      type,
      quantity: '',
      note: '',
    });
    setStockFormError(null);
    setStockModalOpen(true);
  };

  const closeStockModal = () => {
    setStockModalOpen(false);
    setStockForm(emptyStockForm);
    setStockFormError(null);
  };

  // Close any open modal on Escape
  useEscapeKey(closeModal, modalOpen);
  useEscapeKey(closeStockModal, stockModalOpen);

  const submitStockForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const product = products.find((p) => p.id === stockForm.productId);
    if (!product) {
      setStockFormError('Product not found');
      return;
    }
    const qty = num(stockForm.quantity);
    if (qty <= 0) {
      setStockFormError('Quantity must be greater than zero');
      return;
    }
    const currentAvailable = productAvailable(product);
    if (stockForm.type === 'OUT' && qty > currentAvailable) {
      setStockFormError(`Not enough stock. Available: ${currentAvailable}`);
      return;
    }

    try {
      await createStockMovementOnServer({
        productId: product.id,
        type: stockForm.type,
        quantity: qty,
        note: stockForm.note.trim(),
      });
      const refreshed = await fetchAllStockMovements();
      persistMovements(refreshed);
      closeStockModal();
    } catch (err) {
      setStockFormError(err instanceof Error ? err.message : 'Failed to save');
    }
  };

  /* ---- Helpers ---- */

  const formatMoney = (n: number) =>
    n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const totalActive = products.filter((p) => !p.isDeleted).length;
  const totalDeleted = products.length - totalActive;
  const lowStockCount = products.filter(
    (p) => !p.isDeleted && productAvailable(p) <= p.lowQuantityAlert
  ).length;

  const goPrev = () => setPage((p) => Math.max(1, p - 1));
  const goNext = () => setPage((p) => Math.min(totalPages, p + 1));

  const handleExport = async () => {
    setExporting(true);
    try {
      await writeProductsToSeedExcel(products);
      await downloadProductsAsExcel(products);
    } catch (err) {
      console.error('Export failed:', err);
      alert('Export failed. Make sure the backend server is running.');
    } finally {
      setExporting(false);
    }
  };

  const stockProduct = stockForm.productId
    ? products.find((p) => p.id === stockForm.productId)
    : null;
  const stockProductAvailable = stockProduct
    ? productAvailable(stockProduct)
    : 0;

  return (
    <div className="categories">
      <div className="categories-header">
        <div className="categories-header-left">
          <div className="categories-header-icon">
            <Package size={32} strokeWidth={2.2} />
          </div>
          <div className="categories-header-text">
            <h1>Products</h1>
            <p>Manage your product master with stock, pricing, and category mapping</p>
          </div>
        </div>
        <div className="categories-stats">
          <span className="stat-chip">
            Total <strong>{products.length}</strong>
          </span>
          <span className="stat-chip stat-active">
            Active <strong>{totalActive}</strong>
          </span>
          <span className="stat-chip stat-deleted">
            Deleted <strong>{totalDeleted}</strong>
          </span>
          {lowStockCount > 0 && (
            <span className="stat-chip stat-warning">
              Low Stock <strong>{lowStockCount}</strong>
            </span>
          )}
          <button
            className="btn-export"
            onClick={() => navigate('/stock')}
            title="View stock history"
          >
            <History size={16} />
            <span>Stock History</span>
          </button>
          <button
            className="btn-export"
            onClick={handleExport}
            disabled={exporting || products.length === 0}
            title="Download as Excel"
          >
            {exporting ? 'Exporting...' : 'Export'}
          </button>
          <button
            className="btn-export btn-import"
            onClick={() => setImportOpen(true)}
            title="Import products from Excel"
          >
            <Upload size={16} />
            <span>Import</span>
          </button>
          <button className="btn-add" onClick={openCreate}>
            <Plus size={20} />
            <span>Add</span>
          </button>
        </div>
      </div>

      <div className="categories-toolbar">
        <div className="search-bar">
          <Search size={18} />
          <input
            type="text"
            placeholder="Search by name, barcode or category..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          {searchTerm && (
            <button className="search-clear" onClick={() => setSearchTerm('')} title="Clear search">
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
          onChange={setFilterCategoryId}
          placeholder="All categories"
          searchPlaceholder="Search categories..."
          allowClear
          size="sm"
        />

        <div className="toolbar-toggles">
          <label className="filter-toggle filter-toggle-warning" title="Show only low stock products">
            <input
              type="checkbox"
              checked={showLowStockOnly}
              onChange={(e) => setShowLowStockOnly(e.target.checked)}
            />
            <span className="toggle-track toggle-track-warning">
              <span className="toggle-thumb" />
            </span>
            <span className="filter-toggle-label">
              <AlertTriangle size={13} />
              Low stock only
            </span>
          </label>

          {isAdmin && totalDeleted > 0 && (
            <label className="filter-toggle filter-toggle-deleted" title="Show soft-deleted records">
              <input
                type="checkbox"
                checked={showDeleted}
                onChange={(e) => setShowDeleted(e.target.checked)}
              />
              <span className="toggle-track toggle-track-deleted">
                <span className="toggle-thumb" />
              </span>
              <span className="filter-toggle-label">
                <Trash size={13} />
                Show deleted ({totalDeleted})
              </span>
            </label>
          )}
        </div>

        {/* Hard-delete button — superadmin only, visible only when rows are checked */}
        {isSuperAdmin && selectedIds.size > 0 && (
          <button
            className="btn-hard-delete"
            onClick={hardDeleteSelected}
            title="Permanently delete selected rows"
          >
            <Trash2 size={16} />
            Hard Delete ({selectedIds.size})
          </button>
        )}
      </div>

      {loading && <div className="categories-status">Loading…</div>}
      {error && <div className="categories-status error">{error}</div>}

      {!loading && !error && (
        <>
          <div className="table-wrapper">
            <table className="data-table products-table">
              <thead>
                <tr>
                  {isSuperAdmin && (
                    <th className="col-check">
                      <input
                        type="checkbox"
                        className="row-checkbox"
                        ref={headerCheckboxRef}
                        onChange={toggleSelectAll}
                        title="Select all on this page"
                      />
                    </th>
                  )}
                  <th className="col-index">#</th>
                  <th className="col-name">Product</th>
                  <th className="col-barcode">Barcode</th>
                  <th className="col-category">Category</th>
                  <th className="col-mrp">MRP</th>
                  <th className="col-qty">Available</th>
                  <th className="col-percent">Pricing %</th>
                  <th className="col-status">Status</th>
                  <th className="col-actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 ? (
                  <tr>
                    <td colSpan={isSuperAdmin ? 10 : 9} className="empty-row">
                      No products found
                    </td>
                  </tr>
                ) : (
                  visible.map((product, idx) => {
                    const available = productAvailable(product);
                    const isLow =
                      !product.isDeleted &&
                      available <= product.lowQuantityAlert;
                    return (
                      <tr
                        key={product.id}
                        className={[
                          product.isDeleted ? 'row-deleted' : '',
                          selectedIds.has(product.id) ? 'row-selected' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        {isSuperAdmin && (
                          <td className="col-check">
                            <input
                              type="checkbox"
                              className="row-checkbox"
                              checked={selectedIds.has(product.id)}
                              onChange={() => toggleRow(product.id)}
                            />
                          </td>
                        )}
                        <td className="col-index">{pageStart + idx + 1}</td>
                        <td className="col-name">
                          <div className="product-name">{product.name}</div>
                          <div className="product-sub">
                            Low alert ≤ {product.lowQuantityAlert}
                          </div>
                        </td>
                        <td className="col-barcode">
                          {product.barcode || <span className="muted">—</span>}
                        </td>
                        <td className="col-category">{product.categoryName}</td>
                        <td className="col-mrp">₹ {formatMoney(product.mrp)}</td>
                        <td className="col-qty">
                          <div
                            className={`qty-cell ${isLow ? 'qty-low' : ''}`}
                          >
                            <span className="qty-value">{available}</span>
                            {isLow && (
                              <span className="qty-warning" title="Low stock">
                                <AlertTriangle size={14} />
                              </span>
                            )}
                          </div>
                          <div className="product-sub">
                            Begin {product.beginningQuantity}
                          </div>
                        </td>
                        <td className="col-percent">
                          <div className="percent-grid">
                            <span title="Retail">R {product.retailPercentage}%</span>
                            <span title="Shop">S {product.shopPercentage}%</span>
                            <span title="Wholesale">W {product.wholesalePercentage}%</span>
                            <span title="Custom">C {product.customPercentage}%</span>
                          </div>
                        </td>
                        <td className="col-status">
                          {product.isDeleted ? (
                            <span className="status-pill status-inactive">
                              Deleted
                            </span>
                          ) : (
                            <span className="status-pill status-active">
                              Active
                            </span>
                          )}
                        </td>
                        <td className="col-actions">
                          <div className="row-actions">
                            {!product.isDeleted && (
                              <div className="stock-action-group">
                                <button
                                  className="action-btn-stock stock-in"
                                  title="Stock In"
                                  onClick={() => openStockModal(product, 'IN')}
                                >
                                  <ArrowDownToLine size={18} />
                                  <span>In</span>
                                </button>
                                <button
                                  className="action-btn-stock stock-out"
                                  title="Stock Out"
                                  onClick={() => openStockModal(product, 'OUT')}
                                >
                                  <ArrowUpFromLine size={18} />
                                  <span>Out</span>
                                </button>
                              </div>
                            )}
                            <button
                              className="action-btn edit"
                              title="Edit"
                              onClick={() => openEdit(product)}
                            >
                              <SquarePen size={22} strokeWidth={2.4} />
                            </button>
                            {/* Soft-delete is allowed for everyone; restoring
                                a deleted row is admin/superadmin only. */}
                            {(!product.isDeleted || isAdmin) && (
                              <button
                                className={`action-btn ${
                                  product.isDeleted ? 'restore' : 'delete'
                                }`}
                                title={product.isDeleted ? 'Restore' : 'Soft delete'}
                                onClick={() => toggleDelete(product)}
                              >
                                {product.isDeleted ? (
                                  <RotateCcw size={22} strokeWidth={2.4} />
                                ) : (
                                  <Trash size={22} strokeWidth={2.4} />
                                )}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="pagination">
            <div className="pagination-info">
              Showing{' '}
              <strong>
                {filtered.length === 0 ? 0 : pageStart + 1}–
                {Math.min(pageStart + pageSize, filtered.length)}
              </strong>{' '}
              of <strong>{filtered.length}</strong>
              {selectedIds.size > 0 && (
                <span className="selection-hint"> · {selectedIds.size} selected</span>
              )}
            </div>

            <div className="pagination-controls">
              <label className="page-size">
                Rows per page
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                >
                  {PAGE_SIZE_OPTIONS.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>

              <div className="pagination-buttons">
                <button
                  type="button"
                  onClick={goPrev}
                  disabled={currentPage <= 1}
                >
                  Prev
                </button>
                <span className="page-indicator">
                  Page {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  onClick={goNext}
                  disabled={currentPage >= totalPages}
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Product Modal */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={closeModal}>
          <div
            className="modal modal-product"
            role="dialog"
            aria-modal="true"
            aria-labelledby="prd-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-hero">
              <div className="modal-hero-icon">
                <Package size={28} />
              </div>
              <div className="modal-hero-text">
                <h2 id="prd-modal-title">
                  {form.id ? 'Edit Product' : 'Add New Product'}
                </h2>
                <p>
                  {form.id
                    ? 'Update product details, pricing percentages, and stock thresholds.'
                    : 'Register a product under a category with pricing tiers and stock alerts.'}
                </p>
              </div>
              <button
                type="button"
                className="modal-close"
                onClick={closeModal}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            <form className="modal-form" onSubmit={submitForm}>
              <div className="field-grid">
                <label className="field">
                  <span>Product Name *</span>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, name: e.target.value }))
                    }
                    placeholder="e.g. Lakme Lipstick - 9 to 5 Matte"
                    autoFocus
                    maxLength={150}
                  />
                </label>

                <label className="field">
                  <span>Barcode</span>
                  <input
                    type="text"
                    value={form.barcode}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, barcode: e.target.value }))
                    }
                    placeholder="e.g. 8901030712345"
                  />
                </label>

                <label className="field">
                  <span>Category *</span>
                  <SearchableSelect
                    options={activeCategories.map((c) => ({
                      value: c.id,
                      label: c.name,
                      description: `Priority: ${c.priority}`,
                    }))}
                    value={form.categoryId}
                    onChange={(v) =>
                      setForm((f) => ({ ...f, categoryId: v }))
                    }
                    placeholder="Select a category"
                    searchPlaceholder="Search categories..."
                    emptyMessage="No matching category"
                  />
                  {activeCategories.length === 0 && (
                    <small className="field-hint warn">
                      No active categories. Create a category first.
                    </small>
                  )}
                </label>

                <label className="field">
                  <span>MRP (₹)</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.mrp}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, mrp: e.target.value }))
                    }
                    placeholder="0.00"
                  />
                </label>

                <label className="field">
                  <span>Beginning Quantity</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={form.beginningQuantity}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        beginningQuantity: e.target.value,
                      }))
                    }
                    disabled={!!form.id}
                  />
                  {form.id && (
                    <small className="field-hint">
                      Beginning quantity cannot be edited. Use Stock In/Out to adjust.
                    </small>
                  )}
                </label>

                <label className="field">
                  <span>Low Quantity Alert</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={form.lowQuantityAlert}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        lowQuantityAlert: e.target.value,
                      }))
                    }
                    placeholder="0"
                  />
                </label>
              </div>

              <div className="field-section">
                <span className="field-section-title">Pricing Percentages</span>
                <div className="field-grid field-grid-4">
                  <label className="field">
                    <span>Retail %</span>
                    <input
                      type="number"
                      step="0.01"
                      value={form.retailPercentage}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          retailPercentage: e.target.value,
                        }))
                      }
                    />
                  </label>
                  <label className="field">
                    <span>Shop %</span>
                    <input
                      type="number"
                      step="0.01"
                      value={form.shopPercentage}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          shopPercentage: e.target.value,
                        }))
                      }
                    />
                  </label>
                  <label className="field">
                    <span>Wholesale %</span>
                    <input
                      type="number"
                      step="0.01"
                      value={form.wholesalePercentage}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          wholesalePercentage: e.target.value,
                        }))
                      }
                    />
                  </label>
                  <label className="field">
                    <span>Custom %</span>
                    <input
                      type="number"
                      step="0.01"
                      value={form.customPercentage}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          customPercentage: e.target.value,
                        }))
                      }
                    />
                  </label>
                </div>
              </div>

              {formError && <div className="form-error">{formError}</div>}

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-cancel"
                  onClick={closeModal}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-save"
                  disabled={!form.name.trim() || !form.categoryId}
                >
                  {form.id ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock In/Out Modal */}
      {stockModalOpen && stockProduct && (
        <div className="modal-backdrop" onClick={closeStockModal}>
          <div
            className="modal modal-stock"
            role="dialog"
            aria-modal="true"
            aria-labelledby="stk-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`modal-hero ${
                stockForm.type === 'IN' ? 'hero-in' : 'hero-out'
              }`}
            >
              <div className="modal-hero-icon">
                {stockForm.type === 'IN' ? (
                  <ArrowDownToLine size={28} />
                ) : (
                  <ArrowUpFromLine size={28} />
                )}
              </div>
              <div className="modal-hero-text">
                <h2 id="stk-modal-title">
                  {stockForm.type === 'IN' ? 'Stock In' : 'Stock Out'}
                </h2>
                <p>
                  {stockProduct.name} · Available:{' '}
                  <strong>{stockProductAvailable}</strong>
                </p>
              </div>
              <button
                type="button"
                className="modal-close"
                onClick={closeStockModal}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            <form className="modal-form" onSubmit={submitStockForm}>
              <label className="field">
                <span>Quantity *</span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={stockForm.quantity}
                  onChange={(e) =>
                    setStockForm((f) => ({ ...f, quantity: e.target.value }))
                  }
                  placeholder="Enter quantity"
                  autoFocus
                />
              </label>

              <label className="field">
                <span>Note (optional)</span>
                <input
                  type="text"
                  value={stockForm.note}
                  onChange={(e) =>
                    setStockForm((f) => ({ ...f, note: e.target.value }))
                  }
                  placeholder="e.g. Purchase invoice #1234"
                  maxLength={200}
                />
              </label>

              <div className="stock-preview">
                <div className="stock-preview-row">
                  <span>Current balance</span>
                  <strong>{stockProductAvailable}</strong>
                </div>
                <div className="stock-preview-row">
                  <span>{stockForm.type === 'IN' ? 'Adding' : 'Removing'}</span>
                  <strong
                    className={
                      stockForm.type === 'IN' ? 'text-in' : 'text-out'
                    }
                  >
                    {stockForm.type === 'IN' ? '+' : '−'}
                    {num(stockForm.quantity) || 0}
                  </strong>
                </div>
                <div className="stock-preview-row total">
                  <span>New balance</span>
                  <strong>
                    {stockForm.type === 'IN'
                      ? stockProductAvailable + (num(stockForm.quantity) || 0)
                      : stockProductAvailable - (num(stockForm.quantity) || 0)}
                  </strong>
                </div>
              </div>

              {stockFormError && (
                <div className="form-error">{stockFormError}</div>
              )}

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-cancel"
                  onClick={closeStockModal}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`btn-save ${
                    stockForm.type === 'IN' ? 'btn-save-in' : 'btn-save-out'
                  }`}
                  disabled={num(stockForm.quantity) <= 0}
                >
                  Confirm {stockForm.type === 'IN' ? 'Stock In' : 'Stock Out'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import Modal */}
      {importOpen && (
        <ImportProductsModal
          existing={products}
          categories={categories}
          actor={actor}
          onClose={() => setImportOpen(false)}
          onImport={async (newProducts) => {
            // Push each parsed product through the BE so the xlsx is the
            // source of truth. We do this serially to surface errors per row.
            const failures: string[] = [];
            for (const np of newProducts) {
              try {
                await createProductOnServer({
                  name: np.name,
                  barcode: np.barcode,
                  mrp: np.mrp,
                  categoryId: np.categoryId,
                  beginningQuantity: np.beginningQuantity,
                  lowQuantityAlert: np.lowQuantityAlert,
                  retailPercentage: np.retailPercentage,
                  shopPercentage: np.shopPercentage,
                  wholesalePercentage: np.wholesalePercentage,
                  customPercentage: np.customPercentage,
                });
              } catch (err) {
                failures.push(
                  `${np.name}: ${err instanceof Error ? err.message : 'failed'}`
                );
              }
            }
            const refreshed = await fetchProductsFromServer();
            persistProducts(refreshed);
            setImportOpen(false);
            if (failures.length > 0) {
              alert(
                `${newProducts.length - failures.length} added, ${failures.length} failed:\n` +
                  failures.slice(0, 10).join('\n') +
                  (failures.length > 10 ? `\n…and ${failures.length - 10} more` : '')
              );
            }
          }}
        />
      )}
    </div>
  );
};

/* ============================================================
   IMPORT PRODUCTS MODAL
   ============================================================ */

interface ImportProductsModalProps {
  existing: Product[];
  categories: Category[];
  actor: string;
  onClose: () => void;
  onImport: (products: Product[]) => void | Promise<void>;
}

const ImportProductsModal: React.FC<ImportProductsModalProps> = ({
  existing,
  categories,
  actor,
  onClose,
  onImport,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<ParsedImportRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  useEscapeKey(onClose);

  const handleFile = async (f: File) => {
    setFile(f);
    setParseError(null);
    setParsing(true);
    setParsed([]);
    try {
      const rows = await readWorkbookRows(f);
      if (rows.length === 0) {
        setParseError('The file is empty or has no data rows.');
        return;
      }
      const out = parseImportRows(rows, {
        existing,
        categories,
        actor,
      });
      setParsed(out);
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Could not read the file'
      );
    } finally {
      setParsing(false);
    }
  };

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) void handleFile(f);
    e.target.value = '';
  };

  const onDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void handleFile(f);
  };

  const downloadTemplate = () => {
    const blob = buildImportTemplate();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'products_import_template.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const newRows = parsed.filter((r) => r.status === 'new');
  const dupRows = parsed.filter((r) => r.status === 'duplicate');
  const existRows = parsed.filter((r) => r.status === 'exists');
  const invalidRows = parsed.filter((r) => r.status === 'invalid');

  const reset = () => {
    setFile(null);
    setParsed([]);
    setParseError(null);
  };

  const handleImport = () => {
    const products = newRows
      .map((r) => r.product)
      .filter((p): p is Product => Boolean(p));
    if (products.length === 0) return;
    onImport(products);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal bulk-modal import-modal"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bulk-header">
          <div className="bulk-header-icon">
            <Upload size={22} />
          </div>
          <div className="bulk-header-text">
            <h2>Import Products</h2>
            <p>Upload an Excel file to bulk-add products</p>
          </div>
          <span className="bulk-header-sparkle bulk-header-sparkle--1" aria-hidden>
            +
          </span>
          <span className="bulk-header-sparkle bulk-header-sparkle--2" aria-hidden>
            +
          </span>
          <span className="bulk-header-wave" aria-hidden />
          <button className="modal-close" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="bulk-body">
          <div className="bulk-left">
            <div className="bulk-step-label">
              <span className="bulk-step-num">1</span>
              Choose file
              <small>.xlsx / .xls</small>
            </div>

            <label
              className={`import-drop ${dragOver ? 'is-over' : ''} ${
                file ? 'has-file' : ''
              }`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
            >
              <input
                type="file"
                accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                onChange={onPick}
                hidden
              />
              <div className="import-drop-icon">
                <FileSpreadsheet size={28} />
              </div>
              {file ? (
                <>
                  <strong className="import-drop-filename">{file.name}</strong>
                  <span className="import-drop-hint">
                    {(file.size / 1024).toFixed(1)} KB · click to change
                  </span>
                </>
              ) : (
                <>
                  <strong>Drop file here or click to browse</strong>
                  <span className="import-drop-hint">
                    Excel workbook with product rows
                  </span>
                </>
              )}
            </label>

            <div className="bulk-tips" role="note">
              <div className="bulk-tips-icon">
                <FileSpreadsheet size={16} />
              </div>
              <div className="bulk-tips-text">
                <strong>Required columns</strong>
                <p>
                  <code>name</code>, <code>categoryName</code> (or
                  <code> categoryId</code>). Optional:{' '}
                  <code>barcode, mrp, beginningQuantity, lowQuantityAlert,
                  retailPercentage, shopPercentage, wholesalePercentage,
                  customPercentage</code>.
                </p>
              </div>
            </div>

            <div className="bulk-import">
              <span className="bulk-step-label">
                <span className="bulk-step-num">2</span>
                Need a starting point?
              </span>
              <button
                type="button"
                className="bulk-paste-btn"
                onClick={downloadTemplate}
              >
                <Download size={14} /> Download template
              </button>
            </div>

            {file && (
              <button type="button" className="bulk-paste-btn" onClick={reset}>
                <X size={14} /> Clear file
              </button>
            )}
          </div>

          <div className="bulk-right">
            <div className="bulk-preview-head">
              <span>Preview</span>
              <div className="bulk-stats">
                <span className="bulk-stat new">{newRows.length} new</span>
                {dupRows.length > 0 && (
                  <span className="bulk-stat dup">
                    {dupRows.length} duplicate
                  </span>
                )}
                {existRows.length > 0 && (
                  <span className="bulk-stat exists">
                    {existRows.length} already exist
                  </span>
                )}
                {invalidRows.length > 0 && (
                  <span className="bulk-stat exists">
                    {invalidRows.length} invalid
                  </span>
                )}
              </div>
            </div>

            <div className="bulk-preview-list">
              {parseError ? (
                <div className="bulk-preview-empty">
                  <div className="bulk-preview-empty-art" aria-hidden>
                    <div className="bulk-preview-empty-icon">
                      <AlertCircle size={32} />
                    </div>
                  </div>
                  <h3>Couldn't read file</h3>
                  <p>{parseError}</p>
                </div>
              ) : parsing ? (
                <div className="bulk-preview-empty">
                  <h3>Parsing…</h3>
                  <p>Reading rows from your spreadsheet.</p>
                </div>
              ) : parsed.length === 0 ? (
                <div className="bulk-preview-empty">
                  <div className="bulk-preview-empty-art" aria-hidden>
                    <span className="bulk-preview-empty-sparkle bulk-preview-empty-sparkle--a">
                      +
                    </span>
                    <span className="bulk-preview-empty-sparkle bulk-preview-empty-sparkle--b">
                      +
                    </span>
                    <span className="bulk-preview-empty-dot" />
                    <div className="bulk-preview-empty-icon">
                      <FileSpreadsheet size={32} />
                    </div>
                  </div>
                  <h3>No file selected</h3>
                  <p>
                    Drop an Excel file on the left to see a preview of products
                    that will be imported.
                  </p>
                </div>
              ) : (
                parsed.map((row) => (
                  <div
                    key={row.rowNumber}
                    className={`bulk-preview-row status-${
                      row.status === 'invalid' ? 'exists' : row.status
                    }`}
                  >
                    <span className="bulk-preview-icon">
                      {row.status === 'new' && <CheckCircle2 size={14} />}
                      {row.status !== 'new' && <AlertCircle size={14} />}
                    </span>
                    <span className="bulk-preview-name">
                      <span className="import-row-num">#{row.rowNumber}</span>
                      {row.name || '(no name)'}
                      {row.categoryName && (
                        <span className="import-row-meta">
                          · {row.categoryName}
                        </span>
                      )}
                    </span>
                    <span className="bulk-preview-badge">
                      {row.status === 'new' && 'Will add'}
                      {row.status === 'duplicate' && 'Duplicate in file'}
                      {row.status === 'exists' && 'Already exists'}
                      {row.status === 'invalid' && (row.reason ?? 'Invalid')}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="bulk-footer">
          <span className="bulk-footer-hint">
            <FileSpreadsheet size={14} />
            {newRows.length > 0
              ? `${newRows.length} product${
                  newRows.length === 1 ? '' : 's'
                } will be imported`
              : file
              ? 'No new products to import'
              : 'Choose a file to begin'}
          </span>
          <div className="bulk-footer-btns">
            <button className="btn-cancel" onClick={onClose}>
              Cancel
            </button>
            <button
              className="btn-save"
              onClick={handleImport}
              disabled={newRows.length === 0}
            >
              <Upload size={16} />
              Import {newRows.length > 0 ? `(${newRows.length})` : ''}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Products;