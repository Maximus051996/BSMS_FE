/* ===========================================
   Printer Service
   - Detects platform & connected POS / USB devices
   - Provides paper size presets for printing
   - Renders bill into a dedicated hidden iframe
     with the right layout per paper size
   =========================================== */

import type { Bill } from './billingService';

export type PaperSize = 'thermal-80' | 'thermal-58' | 'a4';

export interface PaperPreset {
  id: PaperSize;
  label: string;
  shortLabel: string;
  description: string;
  widthMm: number;
  heightMm: number | 'auto';
  recommendedFor: ('thermal-pos' | 'inkjet' | 'laser' | 'any')[];
}

export const PAPER_PRESETS: Record<PaperSize, PaperPreset> = {
  'thermal-80': {
    id: 'thermal-80',
    label: '80mm Thermal Roll',
    shortLabel: '80 mm',
    description: 'POS thermal printer (3 inch)',
    widthMm: 80,
    heightMm: 'auto',
    recommendedFor: ['thermal-pos'],
  },
  'thermal-58': {
    id: 'thermal-58',
    label: '58mm Thermal Roll',
    shortLabel: '2 inch',
    description: 'Compact POS / 58mm printer',
    widthMm: 58,
    heightMm: 'auto',
    recommendedFor: ['thermal-pos'],
  },
  a4: {
    id: 'a4',
    label: 'A4 / PDF',
    shortLabel: 'A4',
    description: 'Standard / Save as PDF',
    widthMm: 210,
    heightMm: 297,
    recommendedFor: ['inkjet', 'laser', 'any'],
  },
};

export interface DetectedDevice {
  id: string;
  name: string;
  kind: 'thermal-pos' | 'inkjet' | 'laser' | 'usb-printer' | 'system' | 'pdf';
  source: 'webusb' | 'platform' | 'fallback';
  vendorId?: number;
  productId?: number;
  recommendedPaper: PaperSize;
  isNativeDialog?: boolean;
}

const THERMAL_VENDORS: Record<number, string> = {
  0x0416: 'Winbond / Generic POS',
  0x04b8: 'Epson',
  0x0519: 'Star Micronics',
  0x0fe6: 'ICS Advent',
  0x154f: 'Bixolon',
  0x1504: 'Bixolon',
  0x1659: 'Prolific (POS bridge)',
  0x1fc9: 'NXP / Generic POS',
  0x20d1: 'Senor / Posiflex',
  0x28e9: 'GD32 (Generic POS)',
  0x2730: 'Citizen',
  0x6868: 'POS-58 / Generic 58mm',
  0x067b: 'Prolific (POS bridge)',
  0x0dd4: 'POS thermal (rongta / xprinter)',
};

interface NavigatorWithUsb extends Navigator {
  usb?: {
    getDevices: () => Promise<USBDeviceInfo[]>;
    requestDevice?: (options: { filters: unknown[] }) => Promise<USBDeviceInfo>;
  };
}

interface USBDeviceInfo {
  productName?: string;
  manufacturerName?: string;
  vendorId?: number;
  productId?: number;
  serialNumber?: string;
}

export async function detectDevices(): Promise<DetectedDevice[]> {
  const devices: DetectedDevice[] = [];

  try {
    const nav = navigator as NavigatorWithUsb;
    if (nav.usb && typeof nav.usb.getDevices === 'function') {
      const usbDevices = await nav.usb.getDevices();
      for (const d of usbDevices) {
        const vendorName = d.vendorId ? THERMAL_VENDORS[d.vendorId] : undefined;
        const isThermal = !!vendorName;
        const name =
          d.productName ||
          (vendorName ? `${vendorName} POS Printer` : 'USB Printer');
        devices.push({
          id: `usb_${d.vendorId}_${d.productId}_${d.serialNumber || ''}`,
          name,
          kind: isThermal ? 'thermal-pos' : 'usb-printer',
          source: 'webusb',
          vendorId: d.vendorId,
          productId: d.productId,
          recommendedPaper: isThermal ? 'thermal-80' : 'a4',
        });
      }
    }
  } catch {
    /* ignore */
  }

  const platform = getPlatformLabel();
  devices.push({
    id: 'system_default',
    name: `Default Printer (${platform})`,
    kind: 'system',
    source: 'platform',
    recommendedPaper: 'a4',
    isNativeDialog: true,
  });

  devices.push({
    id: 'save_pdf',
    name: 'Save as PDF',
    kind: 'pdf',
    source: 'fallback',
    recommendedPaper: 'a4',
    isNativeDialog: true,
  });

  return devices;
}

export async function requestUsbPrinter(): Promise<DetectedDevice | null> {
  try {
    const nav = navigator as NavigatorWithUsb;
    if (!nav.usb || typeof nav.usb.requestDevice !== 'function') return null;

    const filters = Object.keys(THERMAL_VENDORS).map((v) => ({
      vendorId: Number(v),
    }));

    const device = await nav.usb.requestDevice({ filters });
    if (!device) return null;

    const vendorName = device.vendorId
      ? THERMAL_VENDORS[device.vendorId]
      : undefined;
    return {
      id: `usb_${device.vendorId}_${device.productId}_${device.serialNumber || ''}`,
      name:
        device.productName ||
        (vendorName ? `${vendorName} POS Printer` : 'USB Printer'),
      kind: vendorName ? 'thermal-pos' : 'usb-printer',
      source: 'webusb',
      vendorId: device.vendorId,
      productId: device.productId,
      recommendedPaper: vendorName ? 'thermal-80' : 'a4',
    };
  } catch {
    return null;
  }
}

export function isWebUsbSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'usb' in navigator &&
    typeof (navigator as NavigatorWithUsb).usb?.getDevices === 'function'
  );
}

function getPlatformLabel(): string {
  if (typeof navigator === 'undefined') return 'System';
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('win')) return 'Windows';
  if (ua.includes('mac')) return 'macOS';
  if (ua.includes('android')) return 'Android';
  if (ua.includes('iphone') || ua.includes('ipad')) return 'iOS';
  if (ua.includes('linux')) return 'Linux';
  return 'System';
}

export function recommendPaperSize(devices: DetectedDevice[]): PaperSize {
  const hasThermal = devices.some((d) => d.kind === 'thermal-pos');
  return hasThermal ? 'thermal-80' : 'a4';
}

/* ───────────── Preference persistence ───────────── */
const PREF_KEY = 'bsms_printer_pref_v1';

export interface PrinterPreference {
  paper: PaperSize;
  deviceId: string;
}

export function loadPrinterPreference(): PrinterPreference | null {
  try {
    const raw = localStorage.getItem(PREF_KEY);
    return raw ? (JSON.parse(raw) as PrinterPreference) : null;
  } catch {
    return null;
  }
}

export function savePrinterPreference(pref: PrinterPreference): void {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(pref));
  } catch {
    /* ignore */
  }
}

/* ===========================================
   PRINT TEMPLATES (per paper size)
   Each builds a fully self-contained HTML doc
   that gets injected into a hidden iframe.
   =========================================== */

function escapeHtml(s: string | number | undefined | null): string {
  if (s === undefined || s === null) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtMoney(n: number): string {
  return n.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Compact money formatter for narrow thermal columns.
 * Drops decimals when value ≥ 1000 (so "16,000.00" → "16,000"),
 * keeps two decimals on small amounts so prices like 49.50 stay accurate.
 */
function fmtCompact(n: number): string {
  if (Math.abs(n) >= 1000 && Number.isInteger(n)) {
    return n.toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }
  if (Math.abs(n) >= 10000) {
    return n.toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }
  return n.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function shortDate(iso: string): string {
  try {
    const d = new Date(iso);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  } catch {
    return iso;
  }
}

function shortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return '';
  }
}

/* ── 80mm thermal layout ── */
function build80mmHtml(bill: Bill): string {
  // Layout matches a clean POS receipt:
  //   #  Item Name           MRP    Price   Amount
  //          Qty
  //          Disc.(n%)                       -disc
  //          Final Amount                    total
  // Bold dark fonts for proper thermal contrast and tight column control
  // so the value columns never collide.
  const items = bill.items
    .map((it, idx) => {
      const lineGross = it.mrp * it.quantity;
      const lineDiscount = lineGross - it.lineTotal;
      const hasDiscount = it.percentage > 0 && lineDiscount > 0;
      return `
      <tr class="row-name">
        <td class="c-num">${idx + 1}</td>
        <td class="c-name" colspan="4">${escapeHtml(it.productName)}</td>
      </tr>
      <tr class="row-values">
        <td></td>
        <td class="c-name dim">${it.quantity}</td>
        <td class="c-mrp">${fmtMoney(it.mrp)}</td>
        <td class="c-price">${fmtMoney(it.finalPrice)}</td>
        <td class="c-amt">${fmtCompact(lineGross)}</td>
      </tr>
      ${
        hasDiscount
          ? `
      <tr class="row-disc">
        <td></td>
        <td class="c-name" colspan="3">Disc.(${it.percentage}%)</td>
        <td class="c-amt neg">-${fmtCompact(lineDiscount)}</td>
      </tr>
      <tr class="row-final">
        <td></td>
        <td class="c-name" colspan="3">Final Amount</td>
        <td class="c-amt strong">${fmtCompact(it.lineTotal)}</td>
      </tr>`
          : ''
      }`;
    })
    .join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(bill.billNumber)}</title>
<style>
  @page { size: 80mm auto; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 80mm; background: #fff; }
  body {
    /* Mono-feel sans for crisp thermal output. Stack falls back gracefully
       on any printer driver. */
    font-family: 'Inter', 'Segoe UI', 'Helvetica Neue', 'Liberation Sans',
                 'DejaVu Sans', 'Arial', sans-serif;
    color: #000;
    font-size: 11.5px;
    line-height: 1.32;
    padding: 4mm 3mm;
    font-weight: 600;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
    text-rendering: geometricPrecision;
    -webkit-font-smoothing: antialiased;
  }
  .center { text-align: center; }
  .ta-r { text-align: right; }
  hr.dash { border: 0; border-top: 1.2px dashed #000; margin: 4px 0; }
  hr.solid { border: 0; border-top: 1.5px solid #000; margin: 4px 0; }

  .head h1 {
    font-size: 17px;
    font-weight: 900;
    letter-spacing: 4px;
    margin-bottom: 4px;
    text-transform: uppercase;
  }
  .head .sub {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 1px;
    color: #000;
    text-transform: uppercase;
  }

  .meta {
    width: 100%;
    margin-top: 6px;
    font-size: 11px;
    font-weight: 700;
  }
  .meta-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    padding: 1px 0;
    gap: 6px;
  }
  .meta-row .l { white-space: nowrap; }
  .meta-row .r { text-align: right; word-break: break-word; min-width: 0; }

  table.items {
    width: 100%;
    border-collapse: collapse;
    margin-top: 4px;
    font-weight: 700;
    table-layout: fixed;
  }
  table.items thead th {
    text-align: left;
    border-top: 1.2px dashed #000;
    border-bottom: 1.2px dashed #000;
    padding: 4px 0 4px 2px;
    font-size: 9.5px;
    font-weight: 900;
    letter-spacing: 0.4px;
    text-transform: uppercase;
    white-space: nowrap;
  }
  table.items thead th.c-mrp,
  table.items thead th.c-price,
  table.items thead th.c-amt {
    text-align: right;
    padding-right: 1px;
  }

  /* Column widths tuned for 80mm. */
  table.items th.c-num,    table.items td.c-num    { width: 6%;  text-align: left;  padding-left: 1px; }
  table.items th.c-name,   table.items td.c-name   { width: 32%; word-wrap: break-word; padding-right: 4px; }
  table.items th.c-mrp,    table.items td.c-mrp    { width: 18%; text-align: right; padding-left: 4px; padding-right: 2px; }
  table.items th.c-price,  table.items td.c-price  { width: 18%; text-align: right; padding-left: 4px; padding-right: 2px; }
  table.items th.c-amt,    table.items td.c-amt    { width: 26%; text-align: right; padding-left: 4px; padding-right: 1px; }

  /* All numeric cells: smaller, monospaced-friendly, no wrapping. */
  table.items td.c-mrp,
  table.items td.c-price,
  table.items td.c-amt {
    font-size: 10.5px;
    font-weight: 800;
    white-space: nowrap;
    letter-spacing: -0.1px;
    font-variant-numeric: tabular-nums;
  }

  table.items tr.row-name td { padding: 5px 0 1px 0; font-size: 11.5px; font-weight: 800; }
  table.items tr.row-values td { padding: 0 0 2px 0; }
  table.items tr.row-disc td,
  table.items tr.row-final td { padding: 1px 0; font-size: 10.5px; }
  table.items td.dim { font-weight: 700; }
  table.items td.neg { font-weight: 800; }
  table.items td.strong { font-weight: 900; }

  .totals { width: 100%; margin-top: 6px; font-size: 11.5px; font-weight: 700; }
  .totals .row {
    display: flex;
    justify-content: space-between;
    padding: 2px 0;
  }
  .totals .row .v { font-weight: 900; font-variant-numeric: tabular-nums; }

  .grand {
    display: flex;
    justify-content: space-between;
    padding: 7px 0;
    margin-top: 3px;
    font-size: 14.5px;
    font-weight: 900;
    border-top: 1.6px solid #000;
    border-bottom: 1.6px solid #000;
    letter-spacing: 0.5px;
    font-variant-numeric: tabular-nums;
    text-transform: uppercase;
  }

  .pay { width: 100%; margin-top: 5px; font-size: 11px; font-weight: 700; }
  .pay .row { display: flex; justify-content: space-between; padding: 1px 0; }
  .pay .row .v { font-weight: 900; font-variant-numeric: tabular-nums; }

  .foot {
    text-align: center;
    margin-top: 10px;
    font-size: 11px;
    font-weight: 700;
    line-height: 1.5;
  }
  .foot .ty {
    font-weight: 900;
    font-size: 13.5px;
    letter-spacing: 2.5px;
    text-transform: uppercase;
  }
  .foot .terms {
    margin-top: 8px;
    text-align: left;
    font-size: 10px;
    font-weight: 700;
    line-height: 1.45;
  }
  .foot .terms strong { font-weight: 900; }
  .foot .edited {
    margin-top: 6px;
    font-size: 9.5px;
    font-weight: 700;
    color: #000;
    font-style: italic;
  }
</style></head>
<body>
  <div class="head center">
    <h1>Invoice</h1>
    <div class="sub">Tax Invoice</div>
  </div>
  <hr class="dash"/>
  <div class="meta">
    <div class="meta-row">
      <span class="l">Bill: ${escapeHtml(bill.billNumber)}</span>
      <span class="r">Date: ${shortDate(bill.date)}</span>
    </div>
    <div class="meta-row">
      <span class="l">Cashier: ${escapeHtml(bill.createdBy)}</span>
      <span class="r">Time: ${shortTime(bill.date)}</span>
    </div>
    ${
      bill.customerName && bill.customerName.toLowerCase() !== 'walk-in'
        ? `<div class="meta-row"><span class="l">Customer:</span><span class="r">${escapeHtml(bill.customerName)}</span></div>`
        : ''
    }
    ${
      bill.customerMobile
        ? `<div class="meta-row"><span class="l">Ph.No.:</span><span class="r">${escapeHtml(bill.customerMobile)}</span></div>`
        : ''
    }
  </div>

  <table class="items">
    <thead>
      <tr>
        <th class="c-num">#</th>
        <th class="c-name">Item / Qty</th>
        <th class="c-mrp">MRP</th>
        <th class="c-price">Price</th>
        <th class="c-amt">Amount</th>
      </tr>
    </thead>
    <tbody>
      ${items}
    </tbody>
  </table>

  <hr class="dash"/>
  <div class="totals">
    <div class="row"><span>Total Qty: ${bill.totalQuantity}</span><span class="v">${fmtMoney(bill.subtotal)}</span></div>
    <div class="row"><span>Total Disc.</span><span class="v">-${fmtMoney(bill.totalDiscount)}</span></div>
  </div>
  <div class="grand">
    <span>Total</span>
    <span>${fmtMoney(bill.grandTotal)}</span>
  </div>

  <div class="pay">
    <div class="row"><span>Received (${escapeHtml(bill.paymentMode)})</span><span class="v">${fmtMoney(bill.paidAmount)}</span></div>
    <div class="row"><span>Balance</span><span class="v">${fmtMoney(Math.max(0, bill.paidAmount - bill.grandTotal))}</span></div>
  </div>

  <hr class="dash"/>
  <div class="foot">
    <div class="terms">
      <strong>Terms &amp; Conditions</strong><br/>
      Your choice made our day! Thank you for shopping with us.
    </div>
    ${
      bill.lastEditedBy
        ? `<div class="edited">Edited by ${escapeHtml(bill.lastEditedBy)}${bill.lastEditedAt ? ` on ${shortDate(bill.lastEditedAt)}` : ''}</div>`
        : ''
    }
    <div class="ty" style="margin-top:10px;">Thank You</div>
  </div>
</body></html>`;
}

/* ── 58mm / 2-inch thermal layout ── */
function build58mmHtml(bill: Bill): string {
  const items = bill.items
    .map(
      (it, idx) => `
      <div class="item">
        <div class="item-name">${idx + 1}. ${escapeHtml(it.productName)}</div>
        <div class="item-row">
          <span>${it.quantity} × ₹${fmtMoney(it.finalPrice)}</span>
          <span>${it.percentage > 0 ? `−${it.percentage}%` : ''}</span>
          <span class="b">₹${fmtMoney(it.lineTotal)}</span>
        </div>
      </div>`
    )
    .join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(bill.billNumber)}</title>
<style>
  @page { size: 58mm auto; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 58mm; background: #fff; }
  body {
    font-family: 'Courier New', 'Consolas', monospace;
    color: #000;
    font-size: 10px;
    line-height: 1.3;
    padding: 3mm 2mm;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .center { text-align: center; }
  .b { font-weight: 700; }
  hr { border: 0; border-top: 1px dashed #000; margin: 3px 0; }
  .double { border: 0; border-top: 2px solid #000; margin: 3px 0; }
  .head h1 { font-size: 13px; font-weight: 800; letter-spacing: 1px; margin-bottom: 1px; }
  .head .sub { font-size: 9px; }
  .meta { font-size: 9px; }
  .meta div { display: flex; justify-content: space-between; padding: 1px 0; gap: 4px; }
  .meta div b { white-space: nowrap; }
  .meta div span { text-align: right; word-break: break-word; min-width: 0; }
  .items-head {
    display: flex;
    justify-content: space-between;
    border-top: 1px dashed #000;
    border-bottom: 1px dashed #000;
    padding: 2px 0;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.3px;
    text-transform: uppercase;
    margin-top: 3px;
  }
  .item { padding: 2px 0; }
  .item-name { font-weight: 700; font-size: 10px; word-wrap: break-word; }
  .item-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    font-size: 9px;
    margin-top: 1px;
    gap: 3px;
  }
  .totals { font-size: 10px; margin-top: 3px; }
  .totals .row { display: flex; justify-content: space-between; padding: 1px 0; }
  .totals .row .v { font-weight: 700; }
  .grand {
    display: flex;
    justify-content: space-between;
    padding: 4px 0;
    font-size: 12px;
    font-weight: 800;
    border-top: 2px solid #000;
    border-bottom: 2px solid #000;
    margin-top: 2px;
  }
  .pay { font-size: 9px; margin-top: 3px; }
  .pay .row { display: flex; justify-content: space-between; padding: 1px 0; }
  .pay .row .v { font-weight: 700; }
  .foot {
    text-align: center;
    margin-top: 8px;
    font-size: 9px;
    line-height: 1.4;
  }
  .foot .ty { font-weight: 700; font-size: 10px; letter-spacing: 1px; }
  .foot .powered { margin-top: 4px; font-size: 8px; color: #555; }
</style></head>
<body>
  <div class="head center">
    <h1>BILL</h1>
    <div class="sub">Tax Invoice</div>
  </div>
  <hr/>
  <div class="meta">
    <div><b>Bill No</b><span>${escapeHtml(bill.billNumber)}</span></div>
    <div><b>Date</b><span>${fmtDate(bill.date)}</span></div>
    <div><b>Customer</b><span>${escapeHtml(bill.customerName)}</span></div>
    ${bill.customerMobile ? `<div><b>Mobile</b><span>${escapeHtml(bill.customerMobile)}</span></div>` : ''}
    <div><b>Cashier</b><span>${escapeHtml(bill.createdBy)}</span></div>
  </div>

  <div class="items-head">
    <span>Item</span>
    <span>Total</span>
  </div>

  ${items}

  <hr/>
  <div class="totals">
    <div class="row"><span>Items</span><span class="v">${bill.items.length}</span></div>
    <div class="row"><span>Qty</span><span class="v">${bill.totalQuantity}</span></div>
    <div class="row"><span>Subtotal</span><span class="v">₹${fmtMoney(bill.subtotal)}</span></div>
    <div class="row"><span>Discount</span><span class="v">−₹${fmtMoney(bill.totalDiscount)}</span></div>
  </div>

  <div class="grand">
    <span>TOTAL</span>
    <span>₹${fmtMoney(bill.grandTotal)}</span>
  </div>

  <div class="pay">
    <div class="row"><span>Payment</span><span class="v">${escapeHtml(bill.paymentMode)}</span></div>
    <div class="row"><span>Paid</span><span class="v">₹${fmtMoney(bill.paidAmount)}</span></div>
    ${
      bill.balance !== 0
        ? `<div class="row"><span>${bill.balance > 0 ? 'Change' : 'Due'}</span><span class="v">₹${fmtMoney(Math.abs(bill.balance))}</span></div>`
        : ''
    }
  </div>

  <hr/>
  <div class="foot">
    <div class="ty">THANK YOU</div>
    <div>Visit again</div>
    <div class="powered">— end —</div>
  </div>
</body></html>`;
}

/* ── A4 / PDF layout ── */
function buildA4Html(bill: Bill): string {
  const items = bill.items
    .map(
      (it, idx) => `
      <tr>
        <td class="ta-c">${idx + 1}</td>
        <td>
          <div class="prod-name">${escapeHtml(it.productName)}</div>
          ${it.barcode ? `<div class="prod-bar">${escapeHtml(it.barcode)}</div>` : ''}
        </td>
        <td class="ta-r">₹${fmtMoney(it.mrp)}</td>
        <td class="ta-c">${it.quantity}</td>
        <td class="ta-c">${it.percentage}%</td>
        <td class="ta-r">₹${fmtMoney(it.finalPrice)}</td>
        <td class="ta-r"><b>₹${fmtMoney(it.lineTotal)}</b></td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(bill.billNumber)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { background: #fff; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    color: #1f1f1f;
    font-size: 12px;
    line-height: 1.5;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .ta-c { text-align: center; }
  .ta-r { text-align: right; }
  .header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    padding-bottom: 16px;
    border-bottom: 3px solid #c08518;
    margin-bottom: 18px;
  }
  .header-left h1 {
    font-size: 28px;
    font-weight: 900;
    color: #1f1f1f;
    letter-spacing: 4px;
    margin-bottom: 4px;
  }
  .header-left .sub {
    font-size: 12px;
    color: #888;
    text-transform: uppercase;
    letter-spacing: 2px;
    font-weight: 600;
  }
  .header-right {
    text-align: right;
    font-size: 11px;
  }
  .header-right .bn {
    font-size: 16px;
    font-weight: 800;
    color: #c08518;
    letter-spacing: 1px;
    margin-bottom: 4px;
  }
  .header-right .dt { color: #555; font-weight: 600; }

  .meta {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px 24px;
    background: #fdf7e8;
    border: 1px solid #f0d878;
    border-radius: 6px;
    padding: 14px 16px;
    margin-bottom: 18px;
  }
  .meta-block .k {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.8px;
    color: #888;
    margin-bottom: 2px;
  }
  .meta-block .v {
    font-size: 13px;
    font-weight: 700;
    color: #1f1f1f;
  }

  table.items {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 18px;
  }
  table.items thead th {
    background: #1f1f1f;
    color: #fff;
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.6px;
    padding: 10px 8px;
    font-weight: 700;
    text-align: left;
  }
  table.items thead th.ta-r { text-align: right; }
  table.items thead th.ta-c { text-align: center; }
  table.items tbody td {
    padding: 10px 8px;
    border-bottom: 1px solid #ececec;
    font-size: 12px;
    vertical-align: top;
  }
  table.items tbody tr:nth-child(even) td { background: #fafafa; }
  .prod-name { font-weight: 700; color: #1f1f1f; }
  .prod-bar { font-size: 10px; color: #888; font-family: 'Courier New', monospace; margin-top: 2px; }

  .summary-wrap {
    display: flex;
    justify-content: flex-end;
    margin-bottom: 24px;
  }
  .summary {
    width: 280px;
    border: 1px solid #ececec;
    border-radius: 6px;
    overflow: hidden;
  }
  .summary .row {
    display: flex;
    justify-content: space-between;
    padding: 8px 14px;
    font-size: 12px;
  }
  .summary .row + .row { border-top: 1px solid #f4f4f4; }
  .summary .row .k { color: #555; font-weight: 600; }
  .summary .row .v { color: #1f1f1f; font-weight: 700; }
  .summary .grand {
    background: linear-gradient(135deg, #fdf3d8, #fae8b8);
    border-top: 2px solid #c08518;
    padding: 12px 14px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .summary .grand .k { font-size: 12px; font-weight: 800; color: #8a5a00; text-transform: uppercase; letter-spacing: 0.6px; }
  .summary .grand .v { font-size: 18px; font-weight: 900; color: #1f1f1f; }

  .pay-info {
    display: flex;
    gap: 16px;
    margin-bottom: 24px;
  }
  .pay-block {
    flex: 1;
    background: #f8f8f8;
    border: 1px solid #ececec;
    border-radius: 6px;
    padding: 12px 14px;
  }
  .pay-block .k {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.6px;
    color: #888;
    margin-bottom: 4px;
  }
  .pay-block .v { font-size: 14px; font-weight: 800; color: #1f1f1f; }
  .pay-block.balance .v.due { color: #b03a2e; }
  .pay-block.balance .v.change { color: #2e8b52; }

  .foot {
    text-align: center;
    padding-top: 18px;
    border-top: 2px dashed #d0d4da;
    color: #888;
    font-size: 11px;
    letter-spacing: 0.5px;
  }
  .foot .ty {
    font-size: 14px;
    font-weight: 800;
    color: #1f1f1f;
    letter-spacing: 2px;
    margin-bottom: 4px;
  }
</style></head>
<body>
  <div class="header">
    <div class="header-left">
      <h1>INVOICE</h1>
      <div class="sub">Tax Invoice</div>
    </div>
    <div class="header-right">
      <div class="bn">${escapeHtml(bill.billNumber)}</div>
      <div class="dt">${fmtDate(bill.date)}</div>
    </div>
  </div>

  <div class="meta">
    <div class="meta-block">
      <div class="k">Bill To</div>
      <div class="v">${escapeHtml(bill.customerName)}</div>
    </div>
    ${
      bill.customerMobile
        ? `<div class="meta-block"><div class="k">Mobile</div><div class="v">${escapeHtml(bill.customerMobile)}</div></div>`
        : '<div class="meta-block"></div>'
    }
    <div class="meta-block">
      <div class="k">Cashier</div>
      <div class="v">${escapeHtml(bill.createdBy)}</div>
    </div>
    <div class="meta-block">
      <div class="k">Payment Mode</div>
      <div class="v">${escapeHtml(bill.paymentMode)}</div>
    </div>
  </div>

  <table class="items">
    <thead>
      <tr>
        <th class="ta-c" style="width:6%">#</th>
        <th style="width:38%">Product</th>
        <th class="ta-r" style="width:12%">MRP</th>
        <th class="ta-c" style="width:8%">Qty</th>
        <th class="ta-c" style="width:10%">Disc %</th>
        <th class="ta-r" style="width:12%">Final Price</th>
        <th class="ta-r" style="width:14%">Line Total</th>
      </tr>
    </thead>
    <tbody>
      ${items}
    </tbody>
  </table>

  <div class="summary-wrap">
    <div class="summary">
      <div class="row"><span class="k">Items</span><span class="v">${bill.items.length}</span></div>
      <div class="row"><span class="k">Total Quantity</span><span class="v">${bill.totalQuantity}</span></div>
      <div class="row"><span class="k">Subtotal</span><span class="v">₹${fmtMoney(bill.subtotal)}</span></div>
      <div class="row"><span class="k">Discount</span><span class="v">−₹${fmtMoney(bill.totalDiscount)}</span></div>
      <div class="grand">
        <span class="k">Grand Total</span>
        <span class="v">₹${fmtMoney(bill.grandTotal)}</span>
      </div>
    </div>
  </div>

  <div class="pay-info">
    <div class="pay-block">
      <div class="k">Paid Amount</div>
      <div class="v">₹${fmtMoney(bill.paidAmount)}</div>
    </div>
    <div class="pay-block balance">
      <div class="k">${bill.balance > 0 ? 'Change Returned' : bill.balance < 0 ? 'Balance Due' : 'Settled'}</div>
      <div class="v ${bill.balance > 0 ? 'change' : bill.balance < 0 ? 'due' : ''}">₹${fmtMoney(Math.abs(bill.balance))}</div>
    </div>
  </div>

  <div class="foot">
    <div class="ty">THANK YOU</div>
    <div>This is a computer generated invoice.</div>
  </div>
</body></html>`;
}

function buildPrintHtml(bill: Bill, paper: PaperSize): string {
  switch (paper) {
    case 'thermal-58':
      return build58mmHtml(bill);
    case 'thermal-80':
      return build80mmHtml(bill);
    case 'a4':
    default:
      return buildA4Html(bill);
  }
}

/** Public: build the HTML used for printing — exposed so QZ Tray
 *  pipeline can ship the same markup to the daemon. */
export function buildBillHtml(bill: Bill, paper: PaperSize): string {
  return buildPrintHtml(bill, paper);
}

/**
 * Print a bill with the chosen paper size by rendering it
 * into a hidden iframe and triggering print on that iframe.
 * This isolates the print job from the main app's stylesheet.
 */
export function printBill(bill: Bill, paper: PaperSize): void {
  const html = buildPrintHtml(bill, paper);

  // Remove any prior print iframe
  const prior = document.getElementById('bsms-print-iframe');
  if (prior) prior.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'bsms-print-iframe';
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  iframe.setAttribute('aria-hidden', 'true');

  document.body.appendChild(iframe);

  const doc = iframe.contentDocument;
  if (!doc) {
    iframe.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch (e) {
      // eslint-disable-next-line no-console
      console.warn('Print trigger failed', e);
    }
    // Clean up after a delay so the print dialog isn't interrupted
    setTimeout(() => {
      iframe.remove();
    }, 2000);
  };

  // Wait for iframe content to fully load before printing
  if (doc.readyState === 'complete') {
    setTimeout(triggerPrint, 80);
  } else {
    iframe.addEventListener('load', () => {
      setTimeout(triggerPrint, 80);
    });
  }
}
