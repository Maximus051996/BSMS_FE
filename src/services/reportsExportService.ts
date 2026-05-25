/* ===========================================
   Reports export service
   - Excel: styled headers, auto width, totals row, multi-sheet
   - PDF: HTML-rendered into hidden iframe, print to PDF
   =========================================== */

import * as XLSX from 'xlsx';

export type ReportKind =
  | 'productSales'
  | 'categorySales'
  | 'dailySales'
  | 'lowStock'
  | 'currentStock'
  | 'profit'
  | 'customers';

interface ColumnDef {
  key: string;
  label: string;
  width?: number;
  /** if true, included in totals row */
  sum?: boolean;
  /** for currency formatting in PDF */
  money?: boolean;
}

const COLUMNS: Record<ReportKind, ColumnDef[]> = {
  productSales: [
    { key: 'productName', label: 'Product', width: 28 },
    { key: 'barcode', label: 'Barcode', width: 16 },
    { key: 'category', label: 'Category', width: 18 },
    { key: 'qtySold', label: 'Qty Sold', width: 10, sum: true },
    { key: 'revenue', label: 'Revenue', width: 14, sum: true, money: true },
    { key: 'estProfit', label: 'Est. Profit', width: 14, sum: true, money: true },
    { key: 'profitMargin', label: 'Margin %', width: 10 },
    { key: 'currentStock', label: 'Current Stock', width: 12 },
    { key: 'lastSoldDate', label: 'Last Sold', width: 14 },
  ],
  categorySales: [
    { key: 'category', label: 'Category', width: 24 },
    { key: 'productsSold', label: 'Products', width: 10, sum: true },
    { key: 'totalQty', label: 'Qty', width: 10, sum: true },
    { key: 'revenue', label: 'Revenue', width: 14, sum: true, money: true },
    { key: 'estProfit', label: 'Est. Profit', width: 14, sum: true, money: true },
    { key: 'topProductName', label: 'Top Product', width: 22 },
    { key: 'topProductQty', label: 'Top Qty', width: 10 },
    { key: 'lowProductName', label: 'Low Product', width: 22 },
    { key: 'totalBills', label: 'Bills', width: 10, sum: true },
  ],
  dailySales: [
    { key: 'billNumber', label: 'Bill No', width: 18 },
    { key: 'date', label: 'Date', width: 18 },
    { key: 'customerName', label: 'Customer', width: 20 },
    { key: 'productName', label: 'Product', width: 26 },
    { key: 'barcode', label: 'Barcode', width: 14 },
    { key: 'category', label: 'Category', width: 16 },
    { key: 'quantity', label: 'Qty', width: 8, sum: true },
    { key: 'mrp', label: 'MRP', width: 10, money: true },
    { key: 'percentage', label: 'Disc %', width: 8 },
    { key: 'finalPrice', label: 'Final', width: 10, money: true },
    { key: 'lineTotal', label: 'Total', width: 12, sum: true, money: true },
    { key: 'paymentMode', label: 'Payment', width: 10 },
    { key: 'staff', label: 'Staff', width: 14 },
  ],
  lowStock: [
    { key: 'productName', label: 'Product', width: 28 },
    { key: 'barcode', label: 'Barcode', width: 16 },
    { key: 'category', label: 'Category', width: 18 },
    { key: 'currentQty', label: 'Current', width: 10 },
    { key: 'minimumQty', label: 'Minimum', width: 10 },
    { key: 'health', label: 'Status', width: 14 },
    { key: 'stockValue', label: 'Stock Value', width: 14, sum: true, money: true },
    { key: 'lastUpdated', label: 'Last Updated', width: 16 },
  ],
  currentStock: [
    { key: 'productName', label: 'Product', width: 28 },
    { key: 'barcode', label: 'Barcode', width: 16 },
    { key: 'category', label: 'Category', width: 18 },
    { key: 'mrp', label: 'MRP', width: 12, money: true },
    { key: 'retailSelling', label: 'Selling Price', width: 14, money: true },
    { key: 'currentQty', label: 'Qty', width: 10, sum: true },
    { key: 'stockValue', label: 'Stock Value', width: 14, sum: true, money: true },
    { key: 'health', label: 'Status', width: 14 },
    { key: 'lastUpdated', label: 'Last Updated', width: 16 },
  ],
  profit: [
    { key: 'grossRevenue', label: 'Gross Revenue', width: 16, money: true },
    { key: 'totalDiscount', label: 'Total Discount', width: 16, money: true },
    { key: 'netRevenue', label: 'Net Revenue', width: 16, money: true },
    { key: 'estProfit', label: 'Estimated Profit', width: 16, money: true },
    { key: 'profitMargin', label: 'Profit Margin %', width: 14 },
    { key: 'totalBills', label: 'Total Bills', width: 12 },
    { key: 'avgBillValue', label: 'Avg Bill Value', width: 16, money: true },
  ],
  customers: [
    { key: 'customer', label: 'Customer', width: 24 },
    { key: 'mobile', label: 'Mobile', width: 14 },
    { key: 'totalBills', label: 'Bills', width: 8, sum: true },
    { key: 'totalAmount', label: 'Total Spent', width: 16, sum: true, money: true },
    { key: 'lastPurchaseDate', label: 'Last Purchase', width: 16 },
    { key: 'topProductName', label: 'Most Bought', width: 22 },
    { key: 'topProductQty', label: 'Times', width: 8 },
  ],
};

function fmtMoney(n: number): string {
  return (
    '₹' +
    Number(n || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

function fmtCellForExcel(v: unknown, col: ColumnDef): string | number {
  if (v === null || v === undefined || v === '') return '';
  if (col.money && typeof v === 'number') return Number(v.toFixed(2));
  if (typeof v === 'number') return v;
  if (col.key.toLowerCase().includes('date') && typeof v === 'string') {
    if (!v) return '';
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleString();
    }
  }
  return String(v);
}

function fmtCellForPdf(v: unknown, col: ColumnDef): string {
  if (v === null || v === undefined || v === '') return '—';
  if (col.money && typeof v === 'number') return fmtMoney(v);
  if (col.key === 'profitMargin' && typeof v === 'number')
    return `${v.toFixed(1)}%`;
  if (col.key === 'percentage' && typeof v === 'number') return `${v}%`;
  if (col.key.toLowerCase().includes('date') && typeof v === 'string') {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString(undefined, {
        day: '2-digit',
        month: 'short',
        year: '2-digit',
      });
    }
  }
  if (typeof v === 'number') return v.toLocaleString('en-IN');
  return String(v);
}

/* ──────────────── Excel export ──────────────── */

export function exportToExcel(
  title: string,
  kind: ReportKind,
  rows: Record<string, unknown>[]
): void {
  const cols = COLUMNS[kind];

  // Header row
  const header = cols.map((c) => c.label);

  // Data rows
  const dataRows = rows.map((r) =>
    cols.map((c) => fmtCellForExcel(r[c.key], c))
  );

  // Totals row (only if any column is sum:true)
  const hasTotals = cols.some((c) => c.sum);
  const totalsRow: Array<string | number> | null = hasTotals
    ? cols.map((c, i) => {
        if (i === 0) return 'TOTAL';
        if (!c.sum) return '';
        const sum = rows.reduce((s, r) => {
          const v = r[c.key];
          return typeof v === 'number' ? s + v : s;
        }, 0);
        return c.money ? Number(sum.toFixed(2)) : sum;
      })
    : null;

  // Build sheet
  const aoa: Array<Array<string | number>> = [
    [title],
    [`Generated: ${new Date().toLocaleString()}`],
    [],
    header,
    ...dataRows,
  ];
  if (totalsRow) aoa.push(totalsRow);

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Column widths
  ws['!cols'] = cols.map((c) => ({ wch: c.width ?? 14 }));

  // Auto-filter on header row (row index 4 in aoa → range starts at row 4)
  const lastCol = XLSX.utils.encode_col(cols.length - 1);
  ws['!autofilter'] = { ref: `A4:${lastCol}4` };

  // Freeze header row
  ws['!freeze'] = { xSplit: 0, ySplit: 4 } as unknown;

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(title));

  const filename =
    sanitizeFilename(title) +
    '_' +
    new Date().toISOString().slice(0, 10) +
    '.xlsx';
  XLSX.writeFile(wb, filename);
}

function sanitizeSheetName(name: string): string {
  // Excel sheet names can't contain : \ / ? * [ ] and max 31 chars
  return name.replace(/[:\\/?*[\]]/g, '-').slice(0, 31);
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '');
}

/* ──────────────── PDF export (via print iframe) ──────────────── */

export function exportToPdf(
  title: string,
  kind: ReportKind,
  rows: Record<string, unknown>[]
): void {
  const html = buildPdfHtml(title, kind, rows);

  const prior = document.getElementById('bsms-report-iframe');
  if (prior) prior.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'bsms-report-iframe';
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
    } catch {
      /* ignore */
    }
    setTimeout(() => iframe.remove(), 2000);
  };

  if (doc.readyState === 'complete') {
    setTimeout(triggerPrint, 100);
  } else {
    iframe.addEventListener('load', () => setTimeout(triggerPrint, 100));
  }
}

function escapeHtml(s: unknown): string {
  if (s === null || s === undefined) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildPdfHtml(
  title: string,
  kind: ReportKind,
  rows: Record<string, unknown>[]
): string {
  const cols = COLUMNS[kind];
  const generated = new Date().toLocaleString();

  const headerRow = cols
    .map(
      (c) =>
        `<th class="${c.money ? 'r' : ''}">${escapeHtml(c.label)}</th>`
    )
    .join('');

  const bodyRows = rows
    .map((r) => {
      const tds = cols
        .map((c) => {
          const v = fmtCellForPdf(r[c.key], c);
          return `<td class="${c.money ? 'r' : ''}">${escapeHtml(v)}</td>`;
        })
        .join('');
      return `<tr>${tds}</tr>`;
    })
    .join('');

  // Totals row
  const hasTotals = cols.some((c) => c.sum);
  let totalsHtml = '';
  if (hasTotals && rows.length > 0) {
    const tds = cols
      .map((c, i) => {
        if (i === 0) return `<td><b>TOTAL</b></td>`;
        if (!c.sum) return `<td></td>`;
        const sum = rows.reduce((s, r) => {
          const v = r[c.key];
          return typeof v === 'number' ? s + v : s;
        }, 0);
        const txt = c.money ? fmtMoney(sum) : sum.toLocaleString('en-IN');
        return `<td class="${c.money ? 'r' : ''}"><b>${escapeHtml(txt)}</b></td>`;
      })
      .join('');
    totalsHtml = `<tr class="totals">${tds}</tr>`;
  }

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
  @page { size: A4 landscape; margin: 14mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    color: #1f1f1f;
    font-size: 10.5px;
    line-height: 1.4;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .header {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    border-bottom: 3px solid #c08518;
    padding-bottom: 10px;
    margin-bottom: 14px;
  }
  .header h1 {
    font-size: 20px;
    font-weight: 900;
    color: #1f1f1f;
    letter-spacing: -0.3px;
  }
  .header .sub {
    font-size: 11px;
    color: #888;
    text-transform: uppercase;
    letter-spacing: 1.5px;
    margin-top: 2px;
    font-weight: 600;
  }
  .header .meta {
    text-align: right;
    font-size: 10px;
    color: #555;
    line-height: 1.6;
  }
  .header .meta strong { color: #c08518; font-weight: 800; }

  .summary-bar {
    display: flex;
    gap: 12px;
    margin-bottom: 14px;
    flex-wrap: wrap;
  }
  .summary-bar .stat {
    flex: 1;
    min-width: 120px;
    background: #fdf7e8;
    border: 1px solid #f0d878;
    border-radius: 6px;
    padding: 8px 12px;
  }
  .summary-bar .stat .k {
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 0.6px;
    color: #888;
    font-weight: 700;
  }
  .summary-bar .stat .v {
    font-size: 13px;
    font-weight: 800;
    color: #1f1f1f;
  }

  table {
    width: 100%;
    border-collapse: collapse;
  }
  thead th {
    background: #1f1f1f;
    color: #fff;
    font-size: 9.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    padding: 8px 6px;
    text-align: left;
  }
  thead th.r { text-align: right; }
  tbody td {
    padding: 6px;
    border-bottom: 1px solid #ececec;
    font-size: 10px;
    vertical-align: top;
  }
  tbody td.r { text-align: right; font-variant-numeric: tabular-nums; }
  tbody tr:nth-child(even) td { background: #fafafa; }
  tr.totals td {
    background: linear-gradient(135deg, #fdf3d8, #fae8b8) !important;
    border-top: 2px solid #c08518;
    border-bottom: 2px solid #c08518;
    font-size: 10.5px;
  }
  .foot {
    margin-top: 16px;
    padding-top: 10px;
    border-top: 1px dashed #d0d4da;
    text-align: center;
    font-size: 9px;
    color: #888;
    letter-spacing: 0.4px;
  }
  @media print {
    thead { display: table-header-group; }
    tfoot { display: table-footer-group; }
  }
</style></head>
<body>
  <div class="header">
    <div>
      <h1>${escapeHtml(title)}</h1>
      <div class="sub">Reports & Analytics</div>
    </div>
    <div class="meta">
      <div>Generated: <strong>${escapeHtml(generated)}</strong></div>
      <div>Records: <strong>${rows.length.toLocaleString('en-IN')}</strong></div>
    </div>
  </div>

  <table>
    <thead><tr>${headerRow}</tr></thead>
    <tbody>${bodyRows || `<tr><td colspan="${cols.length}" style="text-align:center;padding:40px;color:#888">No records to display</td></tr>`}${totalsHtml}</tbody>
  </table>

  <div class="foot">— end of report — page <span class="page-no"></span></div>
</body></html>`;
}

/* ──────────────── Public dispatcher ──────────────── */

export async function exportReport(
  mode: 'excel' | 'pdf',
  title: string,
  kind: ReportKind,
  rows: unknown[]
): Promise<void> {
  const safeRows = rows as Record<string, unknown>[];
  if (mode === 'excel') {
    exportToExcel(title, kind, safeRows);
  } else {
    exportToPdf(title, kind, safeRows);
  }
}
