import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  SquarePen,
  Search,
  X,
  RotateCcw,
  Trash,
  Trash2,
  FolderPlus,
  Layers,
  CheckCircle2,
  AlertCircle,
  Copy,
  Lightbulb,
  Info,
  ClipboardCheck,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useDebounce } from '../hooks/useDebounce';
import useEscapeKey from '../hooks/useEscapeKey';
import {
  defaultPriority,
  PRIORITY_OPTIONS,
  createCategoryOnServer,
  updateCategoryOnServer,
  toggleCategorySoftDeleteOnServer,
  bulkCreateCategoriesOnServer,
  fetchCategoriesFromServer,
  type Category,
  type Priority,
} from '../services/categoriesService';
import {
  downloadCategoriesAsExcel,
  writeCategoriestoSeedExcel,
} from '../services/excelService';
import '../styles/categories.css';

const PAGE_SIZE_OPTIONS = [25, 50, 100, 200] as const;

interface FormState {
  id?: string;
  name: string;
  priority: Priority;
}

const emptyForm: FormState = {
  name: '',
  priority: defaultPriority(),
};

const Categories: React.FC = () => {
  const { user, isAdmin, isSuperAdmin } = useAuth();
  const actor = user?.name ?? user?.email ?? 'unknown';

  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebounce(searchTerm, 300);

  const [showDeleted, setShowDeleted] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(25);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);

  // Checkbox selection for hard-delete
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Load: always from BE — no local cache. The list is small enough that
  // a single GET per mount is fine, and stale local data after a delete
  // / restore is exactly what we needed to avoid.
  useEffect(() => {
    let alive = true;
    fetchCategoriesFromServer()
      .then((items) => {
        if (alive) setCategories(items);
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : 'Failed to load');
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  // Reset to page 1 + clear selection when filters change
  useEffect(() => {
    setPage(1);
    setSelectedIds(new Set());
  }, [debouncedSearch, showDeleted, pageSize]);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return categories.filter((c) => {
      if (!showDeleted && c.isDeleted) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q);
    });
  }, [categories, debouncedSearch, showDeleted]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * pageSize;
  const visible = filtered.slice(pageStart, pageStart + pageSize);

  // Checkbox helpers
  const visibleIds = visible.map((c) => c.id);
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

  // Sync header checkbox checked/indeterminate imperatively via useEffect
  const headerCheckboxRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const el = headerCheckboxRef.current;
    if (!el) return;
    el.checked = allVisibleSelected;
    el.indeterminate = someVisibleSelected && !allVisibleSelected;
  }, [allVisibleSelected, someVisibleSelected]);

  // The BE is the source of truth. `persist` is just a state setter now —
  // the no-op saveCategories import is left for compat.
  const persist = (next: Category[]) => {
    setCategories(next);
  };

  const openCreate = () => {
    setForm({ ...emptyForm });
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (cat: Category) => {
    setForm({ id: cat.id, name: cat.name, priority: cat.priority });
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
    if (submitting) return; // guard against double-submit (Enter + click, etc.)
    const name = form.name.trim().toUpperCase();
    if (!name) {
      setFormError('Category name is required');
      return;
    }

    // Block re-adding any existing or previously-deleted name
    const conflict = categories.find(
      (c) => c.name.toUpperCase() === name && c.id !== form.id
    );
    if (conflict) {
      setFormError(
        conflict.isDeleted
          ? `"${name}" was previously deleted and cannot be re-added.`
          : `"${name}" already exists.`
      );
      return;
    }

    setSubmitting(true);
    try {
      if (form.id) {
        await updateCategoryOnServer(form.id, { name, priority: form.priority });
        const refreshed = await fetchCategoriesFromServer();
        persist(refreshed);
      } else {
        const created = await createCategoryOnServer({ name, priority: form.priority });
        persist([...categories, created]);
      }
      closeModal();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSubmitting(false);
    }
  };

  // Bulk hard delete — permanently erases all checked rows (superadmin only)
  const hardDeleteSelected = async () => {
    if (!isSuperAdmin || selectedIds.size === 0) return;
    if (
      !window.confirm(
        `Permanently delete ${selectedIds.size} categor${
          selectedIds.size === 1 ? 'y' : 'ies'
        }?`
      )
    )
      return;
    try {
      // Use the BE hard-delete endpoint so the xlsx is the source of truth.
      const ids = [...selectedIds];
      const { apiRequest } = await import('../services/apiClient');
      await apiRequest('/api/categories/hard-delete', {
        method: 'POST',
        json: { ids },
      });
      const refreshed = await fetchCategoriesFromServer();
      persist(refreshed);
      setSelectedIds(new Set());
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Hard delete failed');
    }
  };

  // Soft delete / restore — staff can soft-delete, but only admin/superadmin
  // can RESTORE a deleted row (matches BE; staff can't bring back history).
  const toggleDelete = async (cat: Category) => {
    if (cat.isDeleted && !isAdmin) return; // staff can't restore
    try {
      await toggleCategorySoftDeleteOnServer(cat.id);
      const refreshed = await fetchCategoriesFromServer();
      persist(refreshed);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to update');
    }
  };

  const formatDate = (iso: string) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString();
  };

  const totalActive = categories.filter((c) => !c.isDeleted).length;
  const totalDeleted = categories.length - totalActive;

  const goPrev = () => setPage((p) => Math.max(1, p - 1));
  const goNext = () => setPage((p) => Math.min(totalPages, p + 1));

  const handleExport = async () => {
    setExporting(true);
    try {
      await writeCategoriestoSeedExcel(categories);
      await downloadCategoriesAsExcel(categories);
    } catch (e) {
      console.error('Export failed:', e);
      alert('Export failed. Make sure the backend server is running.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="categories">
      <div className="categories-header">
        <div className="categories-header-left">
          <div className="categories-header-icon">
            <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M3 6h18M3 12h18M3 18h18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              <path d="M8 3v18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.5" />
            </svg>
          </div>
          <div className="categories-header-text">
            <h1>Categories</h1>
            <p>Manage your product brands and companies (e.g. Lakme, Maybelline)</p>
          </div>
        </div>
        <div className="categories-stats">
          <span className="stat-chip">
            Total <strong>{categories.length}</strong>
          </span>
          <span className="stat-chip stat-active">
            Active <strong>{totalActive}</strong>
          </span>
          <span className="stat-chip stat-deleted">
            Deleted <strong>{totalDeleted}</strong>
          </span>
          <button
            className="btn-export"
            onClick={handleExport}
            disabled={exporting || categories.length === 0}
            title="Download as Excel"
          >
            {exporting ? 'Exporting...' : 'Export'}
          </button>
          <button className="btn-add" onClick={openCreate}>
            <Plus size={20} />
            <span>Add</span>
          </button>
          <button className="btn-add btn-bulk" onClick={() => setBulkOpen(true)}>
            <Layers size={18} />
            <span>Bulk Add</span>
          </button>
        </div>
      </div>

      <div className="categories-toolbar">
        <div className="search-bar">
          <Search size={20} />
          <input
            type="text"
            placeholder="Search by brand name..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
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
                        title="Select all on this page"
                      />
                    </th>
                  )}
                  <th className="col-index">#</th>
                  <th className="col-name">Brand / Company</th>
                  <th className="col-priority">Priority</th>
                  <th className="col-created">Created</th>
                  <th className="col-updated">Last Updated</th>
                  <th className="col-status">Status</th>
                  <th className="col-actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 ? (
                  <tr>
                    <td colSpan={isSuperAdmin ? 8 : 7} className="empty-row">
                      No categories found
                    </td>
                  </tr>
                ) : (
                  visible.map((cat, idx) => (
                    <tr
                      key={cat.id}
                      className={[
                        cat.isDeleted ? 'row-deleted' : '',
                        selectedIds.has(cat.id) ? 'row-selected' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      {isSuperAdmin && (
                        <td className="col-check">
                          <input
                            type="checkbox"
                            className="row-checkbox"
                            checked={selectedIds.has(cat.id)}
                            onChange={() => toggleRow(cat.id)}
                          />
                        </td>
                      )}
                      <td className="col-index">{pageStart + idx + 1}</td>
                      <td className="col-name">{cat.name}</td>
                      <td className="col-priority">
                        <span className={`priority-badge priority-${cat.priority.toLowerCase()}`}>
                          {cat.priority}
                        </span>
                      </td>
                      <td className="col-created col-meta">
                        <div className="meta-line">{cat.createdBy}</div>
                        <div className="meta-sub">{formatDate(cat.createdAt)}</div>
                      </td>
                      <td className="col-updated col-meta">
                        <div className="meta-line">{cat.updatedBy}</div>
                        <div className="meta-sub">{formatDate(cat.updatedAt)}</div>
                      </td>
                      <td className="col-status">
                        {cat.isDeleted ? (
                          <span className="status-pill status-inactive">Deleted</span>
                        ) : (
                          <span className="status-pill status-active">Active</span>
                        )}
                      </td>
                      <td className="col-actions">
                        <div className="row-actions">
                          {!cat.isDeleted && (
                            <button
                              className="action-btn edit"
                              title="Edit"
                              onClick={() => openEdit(cat)}
                            >
                              <SquarePen size={22} strokeWidth={2.4} />
                            </button>
                          )}
                          {/* Soft-delete is allowed for everyone; restoring
                              a deleted row is admin/superadmin only. */}
                          {(!cat.isDeleted || isAdmin) && (
                            <button
                              className={`action-btn ${cat.isDeleted ? 'restore' : 'delete'}`}
                              title={cat.isDeleted ? 'Restore' : 'Soft delete'}
                              onClick={() => toggleDelete(cat)}
                            >
                              {cat.isDeleted ? (
                                <RotateCcw size={22} strokeWidth={2.4} />
                              ) : (
                                <Trash size={22} strokeWidth={2.4} />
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
                <button type="button" onClick={goPrev} disabled={currentPage <= 1}>
                  Prev
                </button>
                <span className="page-indicator">
                  Page {currentPage} / {totalPages}
                </span>
                <button type="button" onClick={goNext} disabled={currentPage >= totalPages}>
                  Next
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {modalOpen && (
        <div className="modal-backdrop" onClick={closeModal}>
          <div
            className="modal modal-category"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cat-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-hero">
              <div className="modal-hero-icon">
                <FolderPlus size={28} />
              </div>
              <div className="modal-hero-text">
                <h2 id="cat-modal-title">
                  {form.id ? 'Edit Category' : 'Add New Category'}
                </h2>
                <p>
                  {form.id
                    ? 'Update the brand name and priority for this category.'
                    : 'Register a brand or company (e.g. Lakme, Maybelline) and set its priority.'}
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
              <label className="field">
                <span>Brand / Company Name</span>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, name: e.target.value.toUpperCase() }))
                  }
                  placeholder="e.g. LAKME, MAYBELLINE, L'ORÉAL"
                  autoFocus
                  maxLength={120}
                  style={{ textTransform: 'uppercase' }}
                />
                <small className="field-hint">{form.name.length}/120 characters</small>
              </label>

              <div className="field">
                <span>Priority</span>
                <div className="priority-picker" role="radiogroup" aria-label="Priority">
                  {PRIORITY_OPTIONS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      role="radio"
                      aria-checked={form.priority === p}
                      className={`priority-option priority-${p.toLowerCase()} ${
                        form.priority === p ? 'selected' : ''
                      }`}
                      onClick={() => setForm((f) => ({ ...f, priority: p }))}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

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
                  {submitting
                    ? 'Saving…'
                    : form.id
                      ? 'Save Changes'
                      : 'Create Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {bulkOpen && (
        <BulkAddModal
          existing={categories}
          actor={actor}
          onClose={() => setBulkOpen(false)}
          onAdd={async (newCats) => {
            // newCats already has assigned priority — push names + priority
            // to the BE, then re-pull so the server-issued ids/timestamps
            // win over the client placeholders.
            try {
              if (newCats.length > 0) {
                const priority = newCats[0].priority;
                await bulkCreateCategoriesOnServer(
                  newCats.map((c) => c.name),
                  priority
                );
                const refreshed = await fetchCategoriesFromServer();
                persist(refreshed);
              }
            } catch (err) {
              // Fallback to local-only insert on BE failure
              // eslint-disable-next-line no-console
              console.warn('Bulk BE write failed, falling back to local:', err);
              persist([...categories, ...newCats]);
            }
            setBulkOpen(false);
          }}
        />
      )}
    </div>
  );
};

/* ============================================================
   BULK ADD MODAL
   ============================================================ */

interface BulkAddModalProps {
  existing: Category[];
  actor: string;
  onClose: () => void;
  onAdd: (cats: Category[]) => void | Promise<void>;
}

type ParsedRow = {
  name: string;
  status: 'new' | 'duplicate' | 'exists';
};

const BulkAddModal: React.FC<BulkAddModalProps> = ({
  existing,
  actor,
  onClose,
  onAdd,
}) => {
  const [raw, setRaw] = useState('');
  const [priority, setPriority] = useState<Priority>('Medium');

  useEscapeKey(onClose);

  // Check ALL categories incl. deleted — prevent re-adding a previously deleted name
  const existingNames = useMemo(
    () => new Set(existing.map((c) => c.name.trim().toUpperCase())),
    [existing]
  );

  const parsed: ParsedRow[] = useMemo(() => {
    const lines = raw
      .split('\n')
      .map((l) => l.trim().toUpperCase())
      .filter(Boolean);

    const seen = new Set<string>();
    return lines.map((name) => {
      if (existingNames.has(name)) return { name, status: 'exists' as const };
      if (seen.has(name)) return { name, status: 'duplicate' as const };
      seen.add(name);
      return { name, status: 'new' as const };
    });
  }, [raw, existingNames]);

  const newRows = parsed.filter((r) => r.status === 'new');
  const dupRows = parsed.filter((r) => r.status === 'duplicate');
  const existRows = parsed.filter((r) => r.status === 'exists');

  const handleAdd = () => {
    if (newRows.length === 0) return;
    const now = new Date().toISOString();
    const cats: Category[] = newRows.map((r) => ({
      id: `cat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: r.name,
      priority,
      isDeleted: false,
      createdBy: actor,
      createdAt: now,
      updatedBy: actor,
      updatedAt: now,
      deletedBy: '',
      deletedAt: '',
    }));
    onAdd(cats);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal bulk-modal"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bulk-header">
          <div className="bulk-header-icon">
            <Layers size={22} />
          </div>
          <div className="bulk-header-text">
            <h2>Bulk Add Categories</h2>
            <p>Paste brand / company names — one per line</p>
          </div>
          <span className="bulk-header-sparkle bulk-header-sparkle--1" aria-hidden>
            +
          </span>
          <span className="bulk-header-sparkle bulk-header-sparkle--2" aria-hidden>
            +
          </span>
          <span className="bulk-header-sparkle bulk-header-sparkle--3" aria-hidden>
            +
          </span>
          <span className="bulk-header-wave" aria-hidden />
          <button className="modal-close" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="bulk-body">
          <div className="bulk-left">
            <label className="bulk-label">
              <span className="bulk-step-label">
                <span className="bulk-step-num">1</span>
                Names
                <small>one per line</small>
              </span>
              <textarea
                className="bulk-textarea"
                value={raw}
                onChange={(e) => setRaw(e.target.value.toUpperCase())}
                placeholder={`LAKME\nMAYBELLINE\nL'OREAL\nNIVEA\nPONDS`}
                autoFocus
                spellCheck={false}
                style={{ textTransform: 'uppercase' }}
              />
            </label>

            <div className="bulk-tips" role="note">
              <div className="bulk-tips-icon">
                <Lightbulb size={16} />
              </div>
              <div className="bulk-tips-text">
                <strong>Tips</strong>
                <p>
                  Paste names from Excel, Google Sheets, or any document. Each name will
                  be added as a separate category.
                </p>
              </div>
            </div>

            <div className="bulk-priority">
              <span className="bulk-step-label">
                <span className="bulk-step-num">2</span>
                Priority for all
              </span>
              <div className="priority-picker">
                {PRIORITY_OPTIONS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`priority-option priority-${p.toLowerCase()} ${
                      priority === p ? 'selected' : ''
                    }`}
                    onClick={() => setPriority(p)}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div className="bulk-import">
              <span className="bulk-step-label">
                <span className="bulk-step-num">3</span>
                Import options
              </span>
              <button
                type="button"
                className="bulk-paste-btn"
                onClick={async () => {
                  try {
                    const text = await navigator.clipboard.readText();
                    setRaw((prev) => (prev ? prev + '\n' + text : text));
                  } catch {
                    /* clipboard not available */
                  }
                }}
              >
                <Copy size={14} /> Paste from clipboard
              </button>
            </div>
          </div>

          <div className="bulk-right">
            <div className="bulk-preview-head">
              <span>Preview</span>
              <div className="bulk-stats">
                <span className="bulk-stat new">{newRows.length} new</span>
                {dupRows.length > 0 && (
                  <span className="bulk-stat dup">{dupRows.length} duplicate</span>
                )}
                {existRows.length > 0 && (
                  <span className="bulk-stat exists">
                    {existRows.length} already exist
                  </span>
                )}
              </div>
            </div>

            <div className="bulk-preview-list">
              {parsed.length === 0 ? (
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
                      <ClipboardCheck size={32} />
                    </div>
                  </div>
                  <h3>No preview yet</h3>
                  <p>Start typing names on the left to see a preview here.</p>
                </div>
              ) : (
                parsed.map((row, i) => (
                  <div key={i} className={`bulk-preview-row status-${row.status}`}>
                    <span className="bulk-preview-icon">
                      {row.status === 'new' && <CheckCircle2 size={14} />}
                      {row.status === 'duplicate' && <AlertCircle size={14} />}
                      {row.status === 'exists' && <AlertCircle size={14} />}
                    </span>
                    <span className="bulk-preview-name">{row.name}</span>
                    <span className="bulk-preview-badge">
                      {row.status === 'new' && 'Will add'}
                      {row.status === 'duplicate' && 'Duplicate'}
                      {row.status === 'exists' &&
                        (() => {
                          const match = existing.find(
                            (c) => c.name.toUpperCase() === row.name
                          );
                          return match?.isDeleted ? 'Previously deleted' : 'Already exists';
                        })()}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="bulk-footer">
          <span className="bulk-footer-hint">
            <Info size={14} />
            {newRows.length > 0
              ? `${newRows.length} categor${newRows.length === 1 ? 'y' : 'ies'} will be added`
              : 'No new categories to add'}
          </span>
          <div className="bulk-footer-btns">
            <button className="btn-cancel" onClick={onClose}>
              Cancel
            </button>
            <button
              className="btn-save"
              onClick={handleAdd}
              disabled={newRows.length === 0}
            >
              <Plus size={16} />
              Add {newRows.length > 0 ? `${newRows.length} ` : ''}Categor
              {newRows.length === 1 ? 'y' : 'ies'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Categories;
