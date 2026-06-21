import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
} from 'react';
import {
  ScanLine,
  Search,
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  X,
  User,
  Receipt,
  CheckCircle2,
  Printer,
  AlertTriangle,
  Tag,
  ChevronRight,
  Phone,
  Wallet,
  UserCheck,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useDebounce } from '../hooks/useDebounce';
import useEscapeKey from '../hooks/useEscapeKey';
import {
  loadProducts,
  saveProducts,
  type Product,
} from '../services/productsService';
import {
  loadStockMovements,
  saveStockMovements,
  computeAvailableQuantity,
  type StockMovement,
} from '../services/stockService';
import {
  loadBills,
  saveBills,
  computeLine,
  computeBillTotals,
  nextBillNumber,
  createBillOnServer,
  PRICE_TIERS,
  PAYMENT_MODES,
  getTierPercentage,
  type Bill,
  type BillLineItem,
  type PriceTier,
  type PaymentMode,
} from '../services/billingService';
import {
  writeBillsToSeedExcel,
  writeProductsToSeedExcel,
  writeStockMovementsToSeedExcel,
} from '../services/excelService';
import PrinterDialog from '../components/PrinterDialog';
import '../styles/categories.css';
import '../styles/products.css';
import '../styles/billing.css';

interface CartLine extends BillLineItem {
  uid: string; // unique cart line id (one product per line; quantity stacks)
}

/* Custom billing logo: receipt + lightning bolt — used in page header */
const BillingLogo: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="bl-paper" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fffefb" />
        <stop offset="1" stopColor="#f4ecd0" />
      </linearGradient>
      <linearGradient id="bl-bolt" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#ffd166" />
        <stop offset="1" stopColor="#e8a830" />
      </linearGradient>
    </defs>
    {/* receipt body */}
    <path
      d="M12 6h22a2 2 0 0 1 2 2v32l-4.5-2.8-4.5 2.8-4.5-2.8-4.5 2.8-4.5-2.8L12 40V8a2 2 0 0 1 2-2Z"
      fill="url(#bl-paper)"
      stroke="#c08518"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    {/* receipt lines */}
    <rect x="16" y="12" width="14" height="2.4" rx="1" fill="#3a3a3a" />
    <rect x="16" y="18" width="10" height="1.6" rx="0.8" fill="#a0a0a0" />
    <rect x="28" y="18" width="6" height="1.6" rx="0.8" fill="#a0a0a0" />
    <rect x="16" y="22" width="16" height="1.6" rx="0.8" fill="#bdbdbd" />
    <rect x="16" y="26" width="9" height="1.6" rx="0.8" fill="#bdbdbd" />
    {/* lightning bolt */}
    <path
      d="M30 22 24 32h4l-1 6 6-9h-4l1-7Z"
      fill="url(#bl-bolt)"
      stroke="#a76e10"
      strokeWidth="1"
      strokeLinejoin="round"
    />
  </svg>
);

const Billing: React.FC = () => {
  const { user } = useAuth();
  const actor = user?.name ?? user?.email ?? 'unknown';

  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [isWalkIn, setIsWalkIn] = useState(false);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('CASH');
  const [paidAmount, setPaidAmount] = useState<string>('');
  const [priceTier, setPriceTier] = useState<PriceTier>('retail');
  const [cart, setCart] = useState<CartLine[]>([]);

  // Search / scan
  const [scanInput, setScanInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebounce(searchTerm, 200);
  const [showResults, setShowResults] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);

  const scanRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const lastScannedRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  // After-checkout state
  const [completedBill, setCompletedBill] = useState<Bill | null>(null);
  const [saving, setSaving] = useState(false);
  const [showPrinterDialog, setShowPrinterDialog] = useState(false);

  /* ───────── Load data ───────── */
  useEffect(() => {
    let alive = true;
    Promise.all([loadProducts(), loadStockMovements(), loadBills()])
      .then(([p, s, b]) => {
        if (!alive) return;
        setProducts(p);
        setMovements(s);
        setBills(b);
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : 'Failed to load');
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  /* ───────── Auto-focus barcode input ───────── */
  useEffect(() => {
    scanRef.current?.focus();
  }, []);

  /* ───────── Available quantity helpers ───────── */

  // Available quantity for a product, factoring in items already in this cart
  const availableForProduct = useCallback(
    (productId: string): number => {
      const product = products.find((p) => p.id === productId);
      if (!product) return 0;
      const onHand = computeAvailableQuantity(
        product,
        movements.filter((m) => m.productId === productId)
      );
      const inCart = cart
        .filter((c) => c.productId === productId)
        .reduce((s, c) => s + c.quantity, 0);
      return onHand - inCart;
    },
    [products, movements, cart]
  );

  /* ───────── Search results ───────── */
  const searchResults = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter((p) => !p.isDeleted)
      .filter((p) => {
        return (
          p.name.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q)
        );
      })
      .slice(0, 12);
  }, [products, debouncedSearch]);

  /* ───────── Cart operations ───────── */

  const addProductToCart = useCallback(
    (product: Product, qtyToAdd = 1) => {
      const onHand = computeAvailableQuantity(
        product,
        movements.filter((m) => m.productId === product.id)
      );
      setCart((current) => {
        const inCart = current
          .filter((c) => c.productId === product.id)
          .reduce((s, c) => s + c.quantity, 0);
        if (inCart + qtyToAdd > onHand) {
          // soft block — bump to max available
          const remaining = onHand - inCart;
          if (remaining <= 0) return current; // no stock
          qtyToAdd = remaining;
        }

        const existing = current.find((c) => c.productId === product.id);
        const pct = getTierPercentage(product, priceTier);

        if (existing) {
          const newQty = existing.quantity + qtyToAdd;
          const calc = computeLine(existing.mrp, existing.percentage, newQty);
          return current.map((c) =>
            c.uid === existing.uid
              ? { ...c, quantity: newQty, ...calc }
              : c
          );
        }

        const calc = computeLine(product.mrp, pct, qtyToAdd);
        const line: CartLine = {
          uid: `cl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          productId: product.id,
          productName: product.name,
          barcode: product.barcode,
          mrp: product.mrp,
          percentage: pct,
          quantity: qtyToAdd,
          ...calc,
        };
        return [...current, line];
      });
    },
    [movements, priceTier]
  );

  const updateLine = (uid: string, patch: Partial<Pick<CartLine, 'percentage' | 'quantity'>>) => {
    setCart((current) =>
      current.map((c) => {
        if (c.uid !== uid) return c;
        const next: CartLine = { ...c, ...patch };
        const calc = computeLine(next.mrp, next.percentage, next.quantity);
        return { ...next, ...calc };
      })
    );
  };

  const incrementQty = (uid: string) => {
    const line = cart.find((c) => c.uid === uid);
    if (!line) return;
    if (line.quantity + 1 > line.quantity + availableForProduct(line.productId)) {
      // already at the max
      return;
    }
    updateLine(uid, { quantity: line.quantity + 1 });
  };

  const decrementQty = (uid: string) => {
    const line = cart.find((c) => c.uid === uid);
    if (!line) return;
    if (line.quantity - 1 <= 0) {
      removeLine(uid);
      return;
    }
    updateLine(uid, { quantity: line.quantity - 1 });
  };

  const removeLine = (uid: string) => {
    setCart((current) => current.filter((c) => c.uid !== uid));
  };

  const clearCart = () => {
    if (cart.length === 0) return;
    if (!window.confirm('Clear all items from this bill?')) return;
    setCart([]);
    setCustomerName('');
    setCustomerMobile('');
    setIsWalkIn(false);
    setPaymentMode('CASH');
    setPaidAmount('');
  };

  /* ───────── Re-apply tier when changed ───────── */
  useEffect(() => {
    setCart((current) =>
      current.map((c) => {
        const product = products.find((p) => p.id === c.productId);
        if (!product) return c;
        const pct = getTierPercentage(product, priceTier);
        const calc = computeLine(c.mrp, pct, c.quantity);
        return { ...c, percentage: pct, ...calc };
      })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [priceTier]);

  /* ───────── Barcode scan handler ───────── */

  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = scanInput.trim();
    if (!code) return;

    const match = products.find(
      (p) => !p.isDeleted && p.barcode && p.barcode === code
    );

    if (!match) {
      // try contains match (in case scanner adds prefix/suffix)
      const fallback = products.find(
        (p) => !p.isDeleted && p.barcode && code.includes(p.barcode)
      );
      if (!fallback) {
        flashScanError(`No product with barcode "${code}"`);
        setScanInput('');
        return;
      }
      addProductToCart(fallback);
    } else {
      addProductToCart(match);
    }

    lastScannedRef.current = { code, at: Date.now() };
    setScanInput('');
    // keep focus on the scan field for the next scan
    requestAnimationFrame(() => scanRef.current?.focus());
  };

  const [scanError, setScanError] = useState<string | null>(null);
  const flashScanError = (msg: string) => {
    setScanError(msg);
    window.setTimeout(() => setScanError(null), 2500);
  };

  /* ───────── Search popover keyboard ───────── */

  const handleSearchKey = (e: React.KeyboardEvent) => {
    if (!showResults || searchResults.length === 0) {
      if (e.key === 'ArrowDown') {
        setShowResults(true);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((i) => Math.min(searchResults.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const p = searchResults[highlightedIdx];
      if (p) {
        addProductToCart(p);
        setSearchTerm('');
        setShowResults(false);
        setHighlightedIdx(0);
      }
    } else if (e.key === 'Escape') {
      setShowResults(false);
      setSearchTerm('');
    }
  };

  /* ───────── Totals ───────── */
  const totals = useMemo(() => computeBillTotals(cart), [cart]);

  /* ───────── Stock validation ─────────
     Walk every cart line and confirm there's enough on-hand stock. Returns
     the first offending line so the UI can highlight it. The BE re-checks
     this atomically when the bill is created — this is just user-facing
     friction so they don't even try to submit a doomed bill. */
  const stockShortage = useMemo<{ productId: string; productName: string; available: number; requested: number } | null>(() => {
    for (const line of cart) {
      const product = products.find((p) => p.id === line.productId);
      if (!product) {
        return { productId: line.productId, productName: line.productName, available: 0, requested: line.quantity };
      }
      const onHand = computeAvailableQuantity(
        product,
        movements.filter((m) => m.productId === line.productId)
      );
      if (line.quantity > onHand) {
        return {
          productId: line.productId,
          productName: line.productName,
          available: onHand,
          requested: line.quantity,
        };
      }
    }
    return null;
  }, [cart, products, movements]);

  /* ───────── Checkout ───────── */

  const canCheckout =
    cart.length > 0 &&
    (isWalkIn || customerName.trim().length > 0) &&
    !saving &&
    !stockShortage;

  const handleCheckout = async () => {
    if (!canCheckout) return;
    setSaving(true);

    const items: BillLineItem[] = cart.map((c) => ({
      productId: c.productId,
      productName: c.productName,
      barcode: c.barcode,
      mrp: c.mrp,
      percentage: c.percentage,
      quantity: c.quantity,
      discountAmount: c.discountAmount,
      finalPrice: c.finalPrice,
      lineTotal: c.lineTotal,
    }));

    const numPaid =
      paidAmount.trim() === ''
        ? totals.grandTotal
        : Math.max(0, Number(paidAmount) || 0);

    const finalCustomerName = isWalkIn ? 'Walk-in Customer' : customerName.trim();

    try {
      // The BE creates the bill AND the stock OUT movements atomically inside
      // the xlsx mutex. We never write to /data/*.xlsx from the FE anymore —
      // the legacy excelService calls were the cause of stale cache vs file.
      const bill = await createBillOnServer({
        billNumber: nextBillNumber(),
        date: new Date().toISOString(),
        customerName: finalCustomerName,
        customerMobile: customerMobile.trim(),
        isWalkIn,
        priceTier,
        paymentMode,
        status: 'COMPLETED',
        items,
        ...totals,
        tax: 0,
        paidAmount: numPaid,
        balance: numPaid - totals.grandTotal,
      });

      // Refresh local caches so other pages see the new state.
      const updatedBills = [bill, ...bills];
      setBills(updatedBills);
      saveBills(updatedBills);

      // Pull fresh stock movements (BE wrote OUT entries during create).
      try {
        const fresh = await (await import('../services/stockService')).fetchAllStockMovements();
        setMovements(fresh);
        saveStockMovements(fresh);
      } catch {
        /* ignore — local cache will refresh on next page load */
      }

      setCompletedBill(bill);
      setShowPrinterDialog(true);
      setCart([]);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('Checkout failed:', err);
      alert(err instanceof Error ? err.message : 'Checkout failed');
      setSaving(false);
      return;
    }
    setSaving(false);
    // do not clear customer name yet — invoice modal still shows it
  };

  // touch saveProducts so its import isn't pruned (kept consistent for future)
  void saveProducts;

  const closeInvoice = () => {
    setCompletedBill(null);
    setShowPrinterDialog(false);
    setCustomerName('');
    setCustomerMobile('');
    setIsWalkIn(false);
    setPaymentMode('CASH');
    setPaidAmount('');
    requestAnimationFrame(() => scanRef.current?.focus());
  };

  // Close the invoice preview on Escape (printer dialog has its own ESC handler)
  useEscapeKey(closeInvoice, !!completedBill && !showPrinterDialog);

  const printInvoice = () => {
    // Re-open the printer dialog from the invoice preview
    setShowPrinterDialog(true);
  };

  /* ───────── Helpers for rendering ───────── */
  const fmtMoney = (n: number) =>
    n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtDate = (iso: string) => new Date(iso).toLocaleString();

  /* ───────── Render ───────── */
  return (
    <div className="categories billing-page">
      <div className="categories-header">
        <div className="categories-header-left">
          <div className="categories-header-icon billing-header-icon">
            <BillingLogo size={40} />
          </div>
          <div className="categories-header-text">
            <h1>Billing / POS</h1>
            <p>Scan, search, calculate and print invoices instantly</p>
          </div>
        </div>
        <div className="categories-stats">
          <span className="stat-chip">
            Items <strong>{cart.length}</strong>
          </span>
          <span className="stat-chip stat-active">
            Qty <strong>{totals.totalQuantity}</strong>
          </span>
          <span className="stat-chip stat-warning">
            Disc <strong>₹{fmtMoney(totals.totalDiscount)}</strong>
          </span>
          <span className="stat-chip">
            Total <strong>₹{fmtMoney(totals.grandTotal)}</strong>
          </span>
          <button
            className="btn-export"
            onClick={clearCart}
            disabled={cart.length === 0}
            title="Clear cart"
          >
            <Trash2 size={16} /> Clear
          </button>
        </div>
      </div>

      {loading && <div className="categories-status">Loading…</div>}
      {error && <div className="categories-status error">{error}</div>}

      {!loading && !error && (
        <div className="billing-grid">
          {/* ── LEFT: scan, search, cart ── */}
          <section className="billing-left">
            {/* Scan + search row */}
            <div className="billing-input-row">
              <form onSubmit={handleScanSubmit} className="scan-box" role="search">
                <span className="scan-label-tag">Barcode Scan</span>
                <div className="scan-icon-wrap">
                  <ScanLine size={20} />
                </div>
                <div className="scan-text-wrap">
                  <input
                    id="scan-input"
                    ref={scanRef}
                    type="text"
                    value={scanInput}
                    onChange={(e) => setScanInput(e.target.value)}
                    placeholder="Scan or type barcode and press Enter"
                    autoComplete="off"
                  />
                </div>
                {scanError && (
                  <span className="scan-error">
                    <AlertTriangle size={14} /> {scanError}
                  </span>
                )}
              </form>

              <div className="search-box-wrapper">
                <div className="scan-box search-mode">
                  <span className="scan-label-tag">Search Product</span>
                  <div className="scan-icon-wrap search-icon">
                    <Search size={20} />
                  </div>
                  <div className="scan-text-wrap">
                    <input
                      id="prod-search"
                      ref={searchRef}
                      type="text"
                      value={searchTerm}
                      onChange={(e) => {
                        setSearchTerm(e.target.value);
                        setShowResults(true);
                        setHighlightedIdx(0);
                      }}
                      onFocus={() => setShowResults(true)}
                      onBlur={() => setTimeout(() => setShowResults(false), 150)}
                      onKeyDown={handleSearchKey}
                      placeholder="Search by name, barcode or category…"
                      autoComplete="off"
                    />
                  </div>
                  {searchTerm && (
                    <button
                      type="button"
                      className="search-clear-btn"
                      onClick={() => {
                        setSearchTerm('');
                        setShowResults(false);
                      }}
                      title="Clear"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                {showResults && searchTerm.trim() && (
                  <div className="search-popover">
                    {searchResults.length === 0 ? (
                      <div className="search-popover-empty">No matches</div>
                    ) : (
                      <ul>
                        {searchResults.map((p, idx) => {
                          const stock = computeAvailableQuantity(
                            p,
                            movements.filter((m) => m.productId === p.id)
                          );
                          const inCart = cart
                            .filter((c) => c.productId === p.id)
                            .reduce((s, c) => s + c.quantity, 0);
                          const remaining = stock - inCart;
                          const out = remaining <= 0;
                          return (
                            <li
                              key={p.id}
                              className={`search-popover-item ${
                                idx === highlightedIdx ? 'is-active' : ''
                              } ${out ? 'is-out' : ''}`}
                              onMouseEnter={() => setHighlightedIdx(idx)}
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                if (out) return;
                                addProductToCart(p);
                                setSearchTerm('');
                                setShowResults(false);
                              }}
                            >
                              <div className="spi-main">
                                <span className="spi-name">{p.name}</span>
                                <span className="spi-meta">
                                  <Tag size={11} />
                                  {p.categoryName || '—'}
                                  {p.barcode && (
                                    <>
                                      <span className="spi-dot">•</span>
                                      <span className="spi-barcode">{p.barcode}</span>
                                    </>
                                  )}
                                </span>
                              </div>
                              <div className="spi-aside">
                                <span className="spi-mrp">₹{fmtMoney(p.mrp)}</span>
                                <span
                                  className={`spi-stock ${
                                    out ? 'spi-stock-out' : remaining <= p.lowQuantityAlert ? 'spi-stock-low' : ''
                                  }`}
                                >
                                  {out ? 'Out of stock' : `${remaining} left`}
                                </span>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Cart table / empty state */}
            <div className="cart-card">
              <div className="cart-card-header">
                <div className="cart-title">
                  <ShoppingCart size={18} /> Cart ({cart.length} {cart.length === 1 ? 'item' : 'items'})
                </div>
                <div className="tier-picker">
                  {PRICE_TIERS.map((t) => (
                    <button
                      key={t.value}
                      type="button"
                      className={`tier-btn ${priceTier === t.value ? 'active' : ''}`}
                      onClick={() => setPriceTier(t.value)}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {cart.length === 0 ? (
                <div className="cart-empty">
                  <ScanLine size={48} strokeWidth={1.4} />
                  <h3>Cart is empty</h3>
                  <p>Scan a barcode or search to add the first product.</p>
                </div>
              ) : (
                <div className="table-wrapper cart-scroll">
                  <table className="data-table cart-table">
                    <thead>
                      <tr>
                        <th className="col-index">#</th>
                        <th className="col-name">Product</th>
                        <th className="col-mrp">MRP</th>
                        <th className="col-pct">Disc %</th>
                        <th className="col-final">Price</th>
                        <th className="col-qty">Qty</th>
                        <th className="col-line">Total</th>
                        <th className="col-actions">·</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cart.map((line, idx) => {
                        const remaining = availableForProduct(line.productId);
                        return (
                          <tr key={line.uid}>
                            <td className="col-index">{idx + 1}</td>
                            <td className="col-name">
                              <div className="product-name">{line.productName}</div>
                              {line.barcode && (
                                <div className="product-sub">{line.barcode}</div>
                              )}
                            </td>
                            <td className="col-mrp">
                              <span className="mrp-locked" title="MRP is fixed and not editable">
                                ₹{fmtMoney(line.mrp)}
                              </span>
                            </td>
                            <td className="col-pct">
                              <div className="pct-input-wrap">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={line.percentage === 0 ? '' : String(line.percentage)}
                                  placeholder="0"
                                  onChange={(e) => {
                                    const raw = e.target.value.replace(/[^\d.]/g, '');
                                    if (raw === '' || raw === '.') {
                                      updateLine(line.uid, { percentage: 0 });
                                      return;
                                    }
                                    const n = Number(raw);
                                    if (!Number.isFinite(n)) return;
                                    updateLine(line.uid, {
                                      percentage: Math.max(0, Math.min(100, n)),
                                    });
                                  }}
                                  onFocus={(e) => e.target.select()}
                                />
                                <span>%</span>
                              </div>
                            </td>
                            <td className="col-final">
                              <strong>₹{fmtMoney(line.finalPrice)}</strong>
                            </td>
                            <td className="col-qty">
                              <div className="qty-stepper">
                                <button
                                  type="button"
                                  onClick={() => decrementQty(line.uid)}
                                  className="qty-btn"
                                  title="Decrease"
                                >
                                  <Minus size={14} />
                                </button>
                                <input
                                  type="number"
                                  min={1}
                                  value={line.quantity}
                                  onChange={(e) => {
                                    // Cap at on-hand stock (running balance
                                    // for that product, NOT counting this
                                    // line itself — `remaining` already does).
                                    const product = products.find(
                                      (p) => p.id === line.productId
                                    );
                                    const max = product
                                      ? computeAvailableQuantity(
                                          product,
                                          movements.filter(
                                            (m) => m.productId === line.productId
                                          )
                                        )
                                      : 0;
                                    const requested = Math.max(
                                      1,
                                      Number(e.target.value) || 1
                                    );
                                    const v = Math.min(requested, Math.max(1, max));
                                    updateLine(line.uid, { quantity: v });
                                  }}
                                />
                                <button
                                  type="button"
                                  onClick={() => incrementQty(line.uid)}
                                  className="qty-btn"
                                  title="Increase"
                                  disabled={remaining <= 0}
                                >
                                  <Plus size={14} />
                                </button>
                              </div>
                              {remaining <= 3 && remaining >= 0 && (
                                <div className={`qty-hint ${remaining === 0 ? 'qty-hint-out' : ''}`}>
                                  {remaining === 0 ? 'max reached' : `${remaining} more available`}
                                </div>
                              )}
                            </td>
                            <td className="col-line">
                              <strong>₹{fmtMoney(line.lineTotal)}</strong>
                            </td>
                            <td className="col-actions">
                              <button
                                className="action-btn delete cart-row-delete"
                                onClick={() => removeLine(line.uid)}
                                title="Remove"
                              >
                                <X size={20} strokeWidth={2.4} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>

          {/* ── RIGHT: customer + summary + checkout ── */}
          <aside className="billing-right">
            <div className="summary-card">
              {/* Walk-in toggle */}
              <button
                type="button"
                className={`walkin-toggle ${isWalkIn ? 'is-on' : ''}`}
                onClick={() => setIsWalkIn((v) => !v)}
              >
                <UserCheck size={14} />
                <span>Walk-in customer</span>
                <span className="walkin-pill">{isWalkIn ? 'ON' : 'OFF'}</span>
              </button>

              <div className="summary-section">
                <label className="summary-label">
                  <User size={14} /> Customer Name
                  {!isWalkIn && <span className="req-star">*</span>}
                </label>
                <input
                  className="summary-input"
                  type="text"
                  value={isWalkIn ? 'Walk-in Customer' : customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Enter customer name"
                  disabled={isWalkIn}
                />
                {!isWalkIn && !customerName.trim() && cart.length > 0 && (
                  <div className="summary-hint">
                    <AlertTriangle size={12} /> Required, or enable walk-in
                  </div>
                )}
              </div>

              <div className="summary-section">
                <label className="summary-label">
                  <Phone size={14} /> Mobile <span className="opt-tag">optional</span>
                </label>
                <input
                  className="summary-input"
                  type="tel"
                  value={customerMobile}
                  onChange={(e) =>
                    setCustomerMobile(e.target.value.replace(/[^\d+\-\s]/g, ''))
                  }
                  placeholder="10-digit mobile"
                  maxLength={15}
                  disabled={isWalkIn}
                />
              </div>

              <div className="summary-divider" />

              <div className="summary-section">
                <label className="summary-label">
                  <Wallet size={14} /> Payment Mode
                </label>
                <div className="payment-picker">
                  {PAYMENT_MODES.map((m) => (
                    <button
                      key={m.value}
                      type="button"
                      className={`pay-btn ${paymentMode === m.value ? 'active' : ''}`}
                      onClick={() => setPaymentMode(m.value)}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="summary-rows">
                <div className="summary-row">
                  <span>Items</span>
                  <strong>{cart.length}</strong>
                </div>
                <div className="summary-row">
                  <span>Total Qty</span>
                  <strong>{totals.totalQuantity}</strong>
                </div>
                <div className="summary-row">
                  <span>Subtotal</span>
                  <strong>₹{fmtMoney(totals.subtotal)}</strong>
                </div>
                <div className="summary-row">
                  <span>Discount</span>
                  <strong className="text-discount">−₹{fmtMoney(totals.totalDiscount)}</strong>
                </div>
              </div>

              <div className="summary-grand">
                <span>Grand Total</span>
                <strong>₹{fmtMoney(totals.grandTotal)}</strong>
              </div>

              <div className="summary-section paid-section">
                <label className="summary-label">Paid Amount</label>
                <input
                  className="summary-input"
                  type="text"
                  inputMode="decimal"
                  value={paidAmount}
                  placeholder={`₹${fmtMoney(totals.grandTotal)}`}
                  onChange={(e) =>
                    setPaidAmount(e.target.value.replace(/[^\d.]/g, ''))
                  }
                />
                {paidAmount && Number(paidAmount) >= 0 && (
                  <div
                    className={`balance-line ${
                      Number(paidAmount) - totals.grandTotal >= 0
                        ? 'balance-positive'
                        : 'balance-negative'
                    }`}
                  >
                    {Number(paidAmount) - totals.grandTotal >= 0 ? 'Change to give' : 'Balance due'}:{' '}
                    <strong>
                      ₹{fmtMoney(Math.abs(Number(paidAmount) - totals.grandTotal))}
                    </strong>
                  </div>
                )}
              </div>

              {stockShortage && (
                <div className="checkout-stock-warning" role="alert">
                  <AlertCircle size={16} />
                  <div>
                    <strong>{stockShortage.productName}</strong>: only{' '}
                    <strong>{stockShortage.available}</strong> in stock,
                    but <strong>{stockShortage.requested}</strong> requested.
                    Adjust the cart line to continue.
                  </div>
                </div>
              )}

              <button
                type="button"
                className="checkout-btn"
                disabled={!canCheckout}
                onClick={handleCheckout}
              >
                <Receipt size={20} />
                {saving ? 'Saving…' : 'Generate Bill'}
                <ChevronRight size={20} />
              </button>

              <div className="checkout-shortcuts">
                <kbd>Scan</kbd> auto-adds ·{' '}
                <kbd>↓ / ↑</kbd> nav search ·{' '}
                <kbd>Enter</kbd> pick
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* ───────── INVOICE MODAL ───────── */}
      {completedBill && !showPrinterDialog && (
        <div className="modal-backdrop invoice-backdrop" onClick={closeInvoice}>
          <div
            className="invoice-shell"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="invoice-toolbar">
              <div className="invoice-toolbar-left">
                <CheckCircle2 size={20} /> Bill generated successfully
              </div>
              <div className="invoice-toolbar-right">
                <button className="btn-export" onClick={printInvoice}>
                  <Printer size={16} /> Print
                </button>
                <button className="btn-add" onClick={closeInvoice}>
                  New Bill
                </button>
              </div>
            </div>

            <div className="invoice" id="invoice-print-area">
              <div className="invoice-head">
                <h2>INVOICE</h2>
                <div className="invoice-meta">
                  <div>
                    <span>Bill No</span>
                    <strong>{completedBill.billNumber}</strong>
                  </div>
                  <div>
                    <span>Date</span>
                    <strong>{fmtDate(completedBill.date)}</strong>
                  </div>
                  <div>
                    <span>Customer</span>
                    <strong>{completedBill.customerName}</strong>
                  </div>
                  {completedBill.customerMobile && (
                    <div>
                      <span>Mobile</span>
                      <strong>{completedBill.customerMobile}</strong>
                    </div>
                  )}
                  <div>
                    <span>Payment</span>
                    <strong>{completedBill.paymentMode}</strong>
                  </div>
                  <div>
                    <span>Cashier</span>
                    <strong>{completedBill.createdBy}</strong>
                  </div>
                </div>
              </div>

              <table className="invoice-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Product</th>
                    <th>Qty</th>
                    <th>MRP</th>
                    <th>Disc %</th>
                    <th>Final</th>
                    <th>Line Total</th>
                  </tr>
                </thead>
                <tbody>
                  {completedBill.items.map((it, idx) => (
                    <tr key={idx}>
                      <td>{idx + 1}</td>
                      <td>{it.productName}</td>
                      <td>{it.quantity}</td>
                      <td>₹{fmtMoney(it.mrp)}</td>
                      <td>{it.percentage}%</td>
                      <td>₹{fmtMoney(it.finalPrice)}</td>
                      <td>₹{fmtMoney(it.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={6} className="ta-right">Subtotal</td>
                    <td>₹{fmtMoney(completedBill.subtotal)}</td>
                  </tr>
                  <tr>
                    <td colSpan={6} className="ta-right">Total Quantity</td>
                    <td>{completedBill.totalQuantity}</td>
                  </tr>
                  <tr>
                    <td colSpan={6} className="ta-right">Total Discount</td>
                    <td>−₹{fmtMoney(completedBill.totalDiscount)}</td>
                  </tr>
                  <tr className="grand-row">
                    <td colSpan={6} className="ta-right">Grand Total</td>
                    <td>₹{fmtMoney(completedBill.grandTotal)}</td>
                  </tr>
                  {completedBill.paidAmount > 0 && (
                    <>
                      <tr>
                        <td colSpan={6} className="ta-right">Paid ({completedBill.paymentMode})</td>
                        <td>₹{fmtMoney(completedBill.paidAmount)}</td>
                      </tr>
                      {completedBill.balance !== 0 && (
                        <tr>
                          <td colSpan={6} className="ta-right">
                            {completedBill.balance > 0 ? 'Change Returned' : 'Balance Due'}
                          </td>
                          <td>₹{fmtMoney(Math.abs(completedBill.balance))}</td>
                        </tr>
                      )}
                    </>
                  )}
                </tfoot>
              </table>

              <div className="invoice-foot">
                <span>Thank you for your business</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ───────── PRINTER SELECTION MODAL ───────── */}
      {showPrinterDialog && completedBill && (
        <PrinterDialog
          bill={completedBill}
          onClose={() => setShowPrinterDialog(false)}
        />
      )}
    </div>
  );
};

export default Billing;
