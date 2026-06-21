/**
 * Purchase Add / Edit — full-page form.
 *
 * Mounted at /purchases/new and /purchases/:id/edit.
 *
 * Workflow improvements over the first cut:
 *   - Prominent barcode scan input at the top of the products section.
 *     - Scan a known barcode → +1 to its existing line, or add a fresh row
 *       with that product preselected.
 *     - Scan an unknown barcode → opens a "Create Product" inline modal
 *       (admin/superadmin only) with the barcode prefilled. After the
 *       product is created on the BE, it's added to the purchase as a new
 *       row automatically.
 *   - Tighter visual hierarchy, better spacing, sticky summary bar.
 *   - Uppercase column heads, monospaced numeric inputs for legibility.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ShoppingCart,
  Plus,
  Trash2,
  Save,
  ArrowLeft,
  AlertCircle,
  ScanLine,
  X,
  PackagePlus,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import SearchableSelect from '../components/SearchableSelect';
import {
  createPurchase,
  updatePurchase,
  fetchPurchase,
  computePurchaseTotals,
  computeLineTotal,
  PAYMENT_TYPE_OPTIONS,
  type PurchasePaymentType,
  type PurchaseLineItem,
} from '../services/purchasesService';
import { fetchActiveDealers, type Dealer } from '../services/dealersService';
import {
  loadProducts,
  createProductOnServer,
  findProductByBarcode,
  type Product,
} from '../services/productsService';
import { loadCategories, type Category } from '../services/categoriesService';
import '../styles/categories.css';
import '../styles/products.css';
import '../styles/billing.css';
import '../styles/purchase-form.css';

interface FormLine {
  uid: string; // local-only React key
  productId: string;
  productName: string;
  qty: string;
  freeQty: string;
  purchasePrice: string;
  mrp: string;
  sellingPrice: string;
  tax: string;
}

const newLine = (overrides: Partial<FormLine> = {}): FormLine => ({
  uid: `ln_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  productId: '',
  productName: '',
  qty: '1',
  freeQty: '0',
  purchasePrice: '0',
  mrp: '0',
  sellingPrice: '0',
  tax: '0',
  ...overrides,
});

const todayISO = (): string => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const PurchaseForm: React.FC = () => {
  const navigate = useNavigate();
  const { id } = useParams<{ id?: string }>();
  const isEdit = Boolean(id);
  const { isAdmin } = useAuth();

  const [dealers, setDealers] = useState<Dealer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  const [dealerId, setDealerId] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(todayISO());
  const [purchaseDate, setPurchaseDate] = useState(todayISO());
  const [paymentType, setPaymentType] = useState<PurchasePaymentType>('CASH');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<FormLine[]>([newLine()]);

  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [purchaseNo, setPurchaseNo] = useState<string>('');

  // ── Barcode scanner state ──
  const [scanInput, setScanInput] = useState('');
  const [scanFlash, setScanFlash] = useState<{ type: 'ok' | 'new'; msg: string } | null>(null);
  const scanInputRef = useRef<HTMLInputElement>(null);

  // ── New product modal ──
  const [newProductModal, setNewProductModal] = useState<{ barcode: string } | null>(null);

  // ── Bootstrap data ──
  useEffect(() => {
    let alive = true;
    Promise.all([fetchActiveDealers(), loadProducts(), loadCategories()])
      .then(([d, p, c]) => {
        if (!alive) return;
        setDealers(d);
        setProducts(p.filter((x) => !x.isDeleted));
        setCategories(c.filter((x) => !x.isDeleted));
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : 'Failed to load');
      });
    return () => {
      alive = false;
    };
  }, []);

  // ── Load purchase for edit ──
  useEffect(() => {
    if (!isEdit || !id) return;
    let alive = true;
    fetchPurchase(id)
      .then((p) => {
        if (!alive) return;
        setPurchaseNo(p.purchaseNo);
        setDealerId(p.dealerId);
        setInvoiceNo(p.invoiceNo);
        setInvoiceDate(p.invoiceDate.slice(0, 10));
        setPurchaseDate(p.purchaseDate.slice(0, 10));
        setPaymentType(p.paymentType);
        setNotes(p.notes);
        setLines(
          p.items.length === 0
            ? [newLine()]
            : p.items.map((it) => ({
                uid: `ln_${Math.random().toString(36).slice(2, 8)}`,
                productId: it.productId,
                productName: it.productName,
                qty: String(it.qty),
                freeQty: String(it.freeQty),
                purchasePrice: String(it.purchasePrice),
                mrp: String(it.mrp),
                sellingPrice: String(it.sellingPrice),
                tax: String(it.tax),
              }))
        );
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : 'Failed to load purchase');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [id, isEdit]);

  // Auto-clear scan flash after 2.5s
  useEffect(() => {
    if (!scanFlash) return;
    const t = setTimeout(() => setScanFlash(null), 2500);
    return () => clearTimeout(t);
  }, [scanFlash]);

  const productOptions = useMemo(
    () =>
      products.map((p) => ({
        value: p.id,
        label: p.name,
        description: p.categoryName,
      })),
    [products]
  );

  const productById = useMemo(() => {
    const m = new Map<string, Product>();
    for (const p of products) m.set(p.id, p);
    return m;
  }, [products]);

  // ── Line ops ──
  const updateLine = (uid: string, patch: Partial<FormLine>) =>
    setLines((arr) => arr.map((ln) => (ln.uid === uid ? { ...ln, ...patch } : ln)));

  const handleProductChange = (uid: string, productId: string) => {
    const prod = productById.get(productId);
    updateLine(uid, {
      productId,
      productName: prod?.name ?? '',
      mrp: prod ? String(prod.mrp) : '0',
      sellingPrice: prod ? String(prod.mrp) : '0',
      purchasePrice: prod ? String(prod.mrp) : '0',
    });
  };

  const addLine = () => setLines((arr) => [...arr, newLine()]);
  const removeLine = (uid: string) =>
    setLines((arr) => (arr.length === 1 ? arr : arr.filter((ln) => ln.uid !== uid)));

  /** Add a product by id — finds first empty row, otherwise appends. Returns line uid. */
  const addProductRow = (productId: string): string => {
    const prod = productById.get(productId);
    if (!prod) return '';
    const filled: FormLine = newLine({
      productId,
      productName: prod.name,
      mrp: String(prod.mrp),
      sellingPrice: String(prod.mrp),
      purchasePrice: String(prod.mrp),
    });
    let appliedUid = filled.uid;
    setLines((arr) => {
      const emptyIdx = arr.findIndex((ln) => !ln.productId);
      if (emptyIdx >= 0) {
        appliedUid = arr[emptyIdx].uid;
        return arr.map((ln, i) =>
          i === emptyIdx
            ? {
                ...ln,
                productId,
                productName: prod.name,
                mrp: String(prod.mrp),
                sellingPrice: String(prod.mrp),
                purchasePrice: String(prod.mrp),
              }
            : ln
        );
      }
      return [...arr, filled];
    });
    return appliedUid;
  };

  // ── Barcode scan ──
  const handleScan = () => {
    const code = scanInput.trim();
    if (!code) return;
    const match = findProductByBarcode(products, code);
    if (match) {
      // Already in the form? Bump qty.
      const existing = lines.find((ln) => ln.productId === match.id);
      if (existing) {
        const newQty = (Number(existing.qty) || 0) + 1;
        updateLine(existing.uid, { qty: String(newQty) });
        setScanFlash({ type: 'ok', msg: `+1 ${match.name} (now ${newQty})` });
      } else {
        addProductRow(match.id);
        setScanFlash({ type: 'ok', msg: `Added ${match.name}` });
      }
    } else {
      // Unknown barcode — offer to create the product. Staff users are not
      // allowed to create products (BE will reject anyway), so just warn.
      if (!isAdmin) {
        setError(
          `No product with barcode "${code}". Ask an admin to register it first.`
        );
      } else {
        setNewProductModal({ barcode: code });
      }
    }
    setScanInput('');
    // Refocus the scanner input so a hardware scanner can keep firing.
    setTimeout(() => scanInputRef.current?.focus(), 0);
  };

  /** Keyboard handler on the scan input — Enter triggers scan, prevents
   *  the outer form from submitting (which would save the whole purchase). */
  const handleScanKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      handleScan();
    }
  };

  const handleProductCreated = (created: Product) => {
    // Push into local product list and add a row
    setProducts((prev) => [...prev, created]);
    setNewProductModal(null);
    // Defer to next tick so productById Map is rebuilt with the new entry
    setTimeout(() => {
      addProductRow(created.id);
      setScanFlash({ type: 'new', msg: `Created & added: ${created.name}` });
      scanInputRef.current?.focus();
    }, 0);
  };

  // ── Totals ──
  const numericLines = useMemo(
    () =>
      lines.map((ln) => ({
        qty: Number(ln.qty) || 0,
        freeQty: Number(ln.freeQty) || 0,
        purchasePrice: Number(ln.purchasePrice) || 0,
        tax: Number(ln.tax) || 0,
      })),
    [lines]
  );
  const totals = useMemo(() => computePurchaseTotals(numericLines), [numericLines]);

  // ── Validation ──
  const validate = (): string | null => {
    if (!dealerId) return 'Please select a dealer';
    if (!invoiceNo.trim()) return 'Invoice number is required';
    if (!invoiceDate) return 'Invoice date is required';
    if (!purchaseDate) return 'Purchase date is required';
    const seen = new Set<string>();
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      if (!ln.productId) return `Line ${i + 1}: select a product`;
      if (seen.has(ln.productId))
        return `Line ${i + 1}: duplicate product "${ln.productName}"`;
      seen.add(ln.productId);
      const qty = Number(ln.qty);
      if (!Number.isFinite(qty) || qty < 1)
        return `Line ${i + 1}: quantity must be at least 1`;
      const price = Number(ln.purchasePrice);
      if (!Number.isFinite(price) || price < 0)
        return `Line ${i + 1}: invalid purchase price`;
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const v = validate();
    if (v) {
      setError(v);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const payload = {
        dealerId,
        invoiceNo: invoiceNo.trim(),
        invoiceDate,
        purchaseDate,
        paymentType,
        notes: notes.trim(),
        items: lines.map<PurchaseLineItem>((ln) => ({
          productId: ln.productId,
          productName: ln.productName,
          qty: Number(ln.qty) || 0,
          freeQty: Number(ln.freeQty) || 0,
          purchasePrice: Number(ln.purchasePrice) || 0,
          mrp: Number(ln.mrp) || 0,
          sellingPrice: Number(ln.sellingPrice) || 0,
          tax: Number(ln.tax) || 0,
          total: computeLineTotal(
            Number(ln.qty) || 0,
            Number(ln.purchasePrice) || 0,
            Number(ln.tax) || 0
          ),
        })),
      };
      if (isEdit && id) {
        await updatePurchase(id, payload);
      } else {
        await createPurchase(payload);
      }
      navigate('/purchases');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSubmitting(false);
    }
  };

  const fmtMoney = (n: number) =>
    n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  if (loading) {
    return <div className="categories-status">Loading purchase…</div>;
  }

  return (
    <div className="categories purchase-form-page">
      <div className="categories-header">
        <div className="categories-header-left">
          <button
            type="button"
            className="purchase-back-btn"
            onClick={() => navigate('/purchases')}
            title="Back to list"
          >
            <ArrowLeft size={20} />
          </button>
          <div className="categories-header-icon transactions-header-icon">
            <ShoppingCart size={32} strokeWidth={2.2} />
          </div>
          <div className="categories-header-text">
            <h1>{isEdit ? `Edit Purchase ${purchaseNo}` : 'New Purchase'}</h1>
            <p>
              {isEdit
                ? 'Editing will reverse old stock and apply the new quantities.'
                : 'Fill dealer info, scan or pick products, save to update stock.'}
            </p>
          </div>
        </div>
      </div>

      <form
        className="purchase-form"
        onSubmit={handleSubmit}
        onKeyDown={(e) => {
          // Block accidental "Enter to submit" from any field. The Save
          // button is the only intentional submission path. Without this
          // guard, hitting Enter inside the scan input or any qty/price
          // field would persist a half-built purchase.
          if (
            e.key === 'Enter' &&
            (e.target as HTMLElement).tagName !== 'TEXTAREA'
          ) {
            e.preventDefault();
          }
        }}
      >
        {/* ── Header section ── */}
        <section className="purchase-card">
          <header className="purchase-card-header">
            <h2>
              <span className="purchase-card-num">1</span>
              Purchase Details
            </h2>
          </header>
          <div className="purchase-grid">
            <label className="field">
              <span>Dealer *</span>
              <SearchableSelect
                options={dealers.map((d) => ({ value: d.id, label: d.name }))}
                value={dealerId}
                onChange={setDealerId}
                placeholder="Select a dealer"
                searchPlaceholder="Search dealers…"
                allowClear
              />
            </label>
            <label className="field">
              <span>Invoice No *</span>
              <input
                type="text"
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                placeholder="e.g. INV-2024-001"
                maxLength={80}
              />
            </label>
            <label className="field">
              <span>Invoice Date *</span>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Purchase Date *</span>
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Payment Type</span>
              <select
                value={paymentType}
                onChange={(e) => setPaymentType(e.target.value as PurchasePaymentType)}
              >
                {PAYMENT_TYPE_OPTIONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field purchase-notes">
              <span>Notes</span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional remarks"
                maxLength={500}
              />
            </label>
          </div>
        </section>

        {/* ── Items section ── */}
        <section className="purchase-card">
          <header className="purchase-card-header">
            <h2>
              <span className="purchase-card-num">2</span>
              Products
              <span className="purchase-card-meta">{lines.length} row(s)</span>
            </h2>
            <button type="button" className="btn-add purchase-add-row" onClick={addLine}>
              <Plus size={18} />
              Add Row
            </button>
          </header>

          {/* Barcode scanner row */}
          <div className="purchase-scan-row">
            <div className="purchase-scan-form">
              <div className="purchase-scan-box">
                <span className="scan-label-tag">Scan</span>
                <div className="scan-icon-wrap">
                  <ScanLine size={20} />
                </div>
                <div className="scan-text-wrap">
                  <input
                    ref={scanInputRef}
                    type="text"
                    placeholder="Scan barcode or type and press Enter…"
                    value={scanInput}
                    onChange={(e) => setScanInput(e.target.value)}
                    onKeyDown={handleScanKeyDown}
                    autoFocus={!isEdit}
                  />
                </div>
                {scanInput && (
                  <button
                    type="button"
                    className="purchase-scan-clear"
                    onClick={() => setScanInput('')}
                    aria-label="Clear"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
              <button
                type="button"
                className="purchase-scan-btn"
                disabled={!scanInput.trim()}
                onClick={handleScan}
              >
                <ScanLine size={16} />
                Add by Scan
              </button>
            </div>
            {scanFlash && (
              <div className={`purchase-scan-flash purchase-scan-flash-${scanFlash.type}`}>
                {scanFlash.type === 'new' ? <PackagePlus size={16} /> : <CheckCircle2 size={16} />}
                <span>{scanFlash.msg}</span>
              </div>
            )}
            <div className="purchase-scan-hint">
              {isAdmin
                ? 'Match → +1 to existing line · Unknown → opens new product form'
                : 'Match → +1 to existing line · Unknown barcodes require an admin'}
            </div>
          </div>

          <div className="table-wrapper">
            <table className="data-table purchase-items-table">
              <thead>
                <tr>
                  <th className="pcol-idx">#</th>
                  <th className="pcol-product">Product *</th>
                  <th className="pcol-num">Qty *</th>
                  <th className="pcol-num">Free Qty</th>
                  <th className="pcol-num">Purchase Price</th>
                  <th className="pcol-num">MRP</th>
                  <th className="pcol-num">Selling Price</th>
                  <th className="pcol-num-narrow">Tax %</th>
                  {isAdmin && <th className="pcol-total">Total</th>}
                  <th className="pcol-action"></th>
                </tr>
              </thead>
              <tbody>
                {lines.map((ln, idx) => {
                  const lineTotal = computeLineTotal(
                    Number(ln.qty) || 0,
                    Number(ln.purchasePrice) || 0,
                    Number(ln.tax) || 0
                  );
                  return (
                    <tr key={ln.uid}>
                      <td className="pcol-idx purchase-row-idx">{idx + 1}</td>
                      <td className="pcol-product">
                        <SearchableSelect
                          options={productOptions}
                          value={ln.productId}
                          onChange={(v) => handleProductChange(ln.uid, v)}
                          placeholder="Pick product"
                          searchPlaceholder="Search products…"
                          allowClear
                          size="sm"
                        />
                      </td>
                      <td className="pcol-num">
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={ln.qty}
                          onChange={(e) => updateLine(ln.uid, { qty: e.target.value })}
                          className="purchase-cell-input"
                        />
                      </td>
                      <td className="pcol-num">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={ln.freeQty}
                          onChange={(e) => updateLine(ln.uid, { freeQty: e.target.value })}
                          className="purchase-cell-input"
                        />
                      </td>
                      <td className="pcol-num">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={ln.purchasePrice}
                          onChange={(e) =>
                            updateLine(ln.uid, { purchasePrice: e.target.value })
                          }
                          className="purchase-cell-input"
                        />
                      </td>
                      <td className="pcol-num">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={ln.mrp}
                          onChange={(e) => updateLine(ln.uid, { mrp: e.target.value })}
                          className="purchase-cell-input"
                        />
                      </td>
                      <td className="pcol-num">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={ln.sellingPrice}
                          onChange={(e) =>
                            updateLine(ln.uid, { sellingPrice: e.target.value })
                          }
                          className="purchase-cell-input"
                        />
                      </td>
                      <td className="pcol-num-narrow">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={ln.tax}
                          onChange={(e) => updateLine(ln.uid, { tax: e.target.value })}
                          className="purchase-cell-input narrow"
                        />
                      </td>
                      {isAdmin && (
                        <td className="pcol-total purchase-line-total">
                          ₹{fmtMoney(lineTotal)}
                        </td>
                      )}
                      <td className="pcol-action">
                        <button
                          type="button"
                          className="action-btn delete"
                          title="Remove row"
                          onClick={() => removeLine(ln.uid)}
                          disabled={lines.length === 1}
                        >
                          <Trash2 size={18} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* ── Sticky Summary + Actions ── */}
        <section className="purchase-sticky-bar">
          {isAdmin && (
            <div className="purchase-summary-inline">
              <div className="purchase-stat">
                <span>Subtotal</span>
                <strong>₹{fmtMoney(totals.subtotal)}</strong>
              </div>
              <div className="purchase-stat">
                <span>Tax</span>
                <strong>₹{fmtMoney(totals.taxAmount)}</strong>
              </div>
              <div className="purchase-stat">
                <span>Items</span>
                <strong>{totals.totalQuantity}</strong>
              </div>
              <div className="purchase-stat purchase-stat-grand">
                <span>Grand Total</span>
                <strong>₹{fmtMoney(totals.grandTotal)}</strong>
              </div>
            </div>
          )}

          <div className="purchase-actions">
            <button
              type="button"
              className="btn-cancel"
              onClick={() => navigate('/purchases')}
              disabled={submitting}
            >
              Cancel
            </button>
            <button type="submit" className="btn-save" disabled={submitting}>
              <Save size={18} />
              {submitting ? 'Saving…' : isEdit ? 'Save Changes' : 'Save Purchase'}
            </button>
          </div>
        </section>

        {error && (
          <div className="form-error purchase-error">
            <AlertCircle size={16} />
            <span>{error}</span>
            <button
              type="button"
              className="purchase-error-close"
              onClick={() => setError(null)}
              aria-label="Dismiss"
            >
              <X size={14} />
            </button>
          </div>
        )}
      </form>

      {/* New product modal — opened when scan misses */}
      {newProductModal && (
        <NewProductModal
          barcode={newProductModal.barcode}
          categories={categories}
          onClose={() => setNewProductModal(null)}
          onCreated={handleProductCreated}
        />
      )}
    </div>
  );
};

/* ============================================================
   Quick "create product" modal triggered from the scan flow.
   Only the minimum fields — full product config still lives in
   the Products page. Defaults to zero stock since the purchase
   itself will increment it on save.
   ============================================================ */

interface NewProductModalProps {
  barcode: string;
  categories: Category[];
  onClose: () => void;
  onCreated: (product: Product) => void;
}

const NewProductModal: React.FC<NewProductModalProps> = ({
  barcode,
  categories,
  onClose,
  onCreated,
}) => {
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [mrp, setMrp] = useState('0');
  const [retailPercentage, setRetailPercentage] = useState('0');
  const [shopPercentage, setShopPercentage] = useState('0');
  const [wholesalePercentage, setWholesalePercentage] = useState('0');
  const [lowQuantityAlert, setLowQuantityAlert] = useState('5');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!name.trim()) {
      setErr('Product name is required');
      return;
    }
    if (!categoryId) {
      setErr('Pick a category');
      return;
    }
    setSubmitting(true);
    setErr(null);
    try {
      const created = await createProductOnServer({
        name: name.trim(),
        barcode,
        mrp: Number(mrp) || 0,
        categoryId,
        beginningQuantity: 0,
        lowQuantityAlert: Number(lowQuantityAlert) || 0,
        retailPercentage: Number(retailPercentage) || 0,
        shopPercentage: Number(shopPercentage) || 0,
        wholesalePercentage: Number(wholesalePercentage) || 0,
        customPercentage: 0,
      });
      onCreated(created);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Failed to create product');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal modal-new-product"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-hero">
          <div className="modal-hero-icon">
            <PackagePlus size={26} />
          </div>
          <div className="modal-hero-text">
            <h2>New Product from Scan</h2>
            <p>Barcode <strong>{barcode}</strong> isn't registered. Add it now to continue.</p>
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <form className="modal-form np-form" onSubmit={submit}>
          <label className="field">
            <span>Product Name *</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              maxLength={150}
            />
          </label>

          <div className="np-row">
            <label className="field">
              <span>Category *</span>
              <SearchableSelect
                options={categories.map((c) => ({ value: c.id, label: c.name }))}
                value={categoryId}
                onChange={setCategoryId}
                placeholder="Pick category"
                searchPlaceholder="Search…"
                allowClear
                size="sm"
              />
            </label>
            <label className="field">
              <span>MRP</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={mrp}
                onChange={(e) => setMrp(e.target.value)}
              />
            </label>
          </div>

          <div className="np-row np-row-4">
            <label className="field">
              <span>Retail %</span>
              <input
                type="number"
                step="0.01"
                value={retailPercentage}
                onChange={(e) => setRetailPercentage(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Shop %</span>
              <input
                type="number"
                step="0.01"
                value={shopPercentage}
                onChange={(e) => setShopPercentage(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Wholesale %</span>
              <input
                type="number"
                step="0.01"
                value={wholesalePercentage}
                onChange={(e) => setWholesalePercentage(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Low Alert</span>
              <input
                type="number"
                min="0"
                step="1"
                value={lowQuantityAlert}
                onChange={(e) => setLowQuantityAlert(e.target.value)}
              />
            </label>
          </div>

          <div className="np-hint">
            Beginning quantity defaults to 0. The current purchase will fill it
            once you save.
          </div>

          {err && <div className="form-error">{err}</div>}

          <div className="modal-actions">
            <button type="button" className="btn-cancel" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className="btn-save" disabled={submitting || !name.trim() || !categoryId}>
              {submitting ? 'Creating…' : 'Create & Add to Purchase'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default PurchaseForm;
