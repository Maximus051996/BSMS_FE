/* ===========================================
   QZ Tray Service (browser-side bridge)

   QZ Tray is a small free desktop app that runs on the user's machine
   and exposes a WebSocket API the browser can talk to. Once connected,
   we can list OS-level printers (no Windows-specific quirks), and send
   print jobs straight to them — including HTML rasterized at 300 DPI,
   which gives thermal receipts crisp, dark text instead of the faded
   anti-aliased output you get from browser print.

   This service:
     - Lazy-loads qz-tray.js from a public CDN (no npm dep, zero bundle cost)
     - Connects in unsigned/dev mode (QZ Tray prompts the user once per site)
     - Exposes high-level helpers: connect, isConnected, listPrinters,
       getDefaultPrinter, printHtml
   =========================================== */

const QZ_CDN_URL =
  'https://cdn.jsdelivr.net/npm/qz-tray@2.2.4/qz-tray.js';

interface QzPrintData {
  type: string;
  format: string;
  flavor?: string;
  data: string;
  options?: Record<string, unknown>;
}

interface QzConfigOptions {
  rasterize?: boolean;
  density?: number;
  size?: { width: number; height?: number | null };
  units?: string;
  scaleContent?: boolean;
  margins?: number | { top: number; right: number; bottom: number; left: number };
  copies?: number;
  orientation?: 'portrait' | 'landscape';
  colorType?: 'color' | 'grayscale' | 'blackwhite';
}

interface QzApi {
  websocket: {
    connect: (opts?: { retries?: number; delay?: number }) => Promise<void>;
    disconnect: () => Promise<void>;
    isActive: () => boolean;
  };
  printers: {
    find: (query?: string) => Promise<string[] | string>;
    getDefault: () => Promise<string>;
  };
  configs: {
    create: (printer: string, options?: QzConfigOptions) => unknown;
  };
  print: (config: unknown, data: QzPrintData[]) => Promise<void>;
  security?: {
    setCertificatePromise?: (
      cb: (resolve: (v: unknown) => void, reject: (e?: unknown) => void) => void
    ) => void;
    setSignaturePromise?: (
      cb: (toSign: string) => (resolve: (v: unknown) => void, reject: (e?: unknown) => void) => void
    ) => void;
  };
  api?: {
    setSha256Promise?: (cb: unknown) => void;
    setPromiseType?: (cb: unknown) => void;
  };
}

declare global {
  interface Window {
    qz?: QzApi;
  }
}

let loadingPromise: Promise<boolean> | null = null;

function loadScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.qz) return Promise.resolve(true);
  if (loadingPromise) return loadingPromise;

  loadingPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[data-qz-tray="1"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(!!window.qz));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = QZ_CDN_URL;
    script.async = true;
    script.dataset.qzTray = '1';
    script.onload = () => resolve(!!window.qz);
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });

  return loadingPromise;
}

function configureUnsignedMode(): void {
  const qz = window.qz;
  if (!qz?.security) return;
  // Unsigned/dev mode — QZ Tray will prompt the user once to allow this site.
  // For production you'd register a certificate + signing endpoint instead.
  try {
    qz.security.setCertificatePromise?.((resolve) => resolve(null));
    qz.security.setSignaturePromise?.(
      () => (resolve) => resolve(null)
    );
  } catch {
    /* ignore */
  }
}

/**
 * Try to connect to QZ Tray. Returns true if connected, false otherwise.
 * Safe to call multiple times — reuses an active connection.
 */
export async function connect(): Promise<boolean> {
  try {
    const ok = await loadScript();
    if (!ok || !window.qz) return false;
    configureUnsignedMode();
    if (window.qz.websocket.isActive()) return true;
    await window.qz.websocket.connect({ retries: 0, delay: 0 });
    return window.qz.websocket.isActive();
  } catch {
    return false;
  }
}

export function isConnected(): boolean {
  return !!window.qz && window.qz.websocket.isActive();
}

export async function listPrinters(): Promise<string[]> {
  if (!isConnected()) return [];
  try {
    const result = await window.qz!.printers.find();
    if (Array.isArray(result)) return result;
    if (typeof result === 'string') return [result];
    return [];
  } catch {
    return [];
  }
}

export async function getDefaultPrinter(): Promise<string | null> {
  if (!isConnected()) return null;
  try {
    return (await window.qz!.printers.getDefault()) ?? null;
  } catch {
    return null;
  }
}

export interface QzPrintHtmlOptions {
  printerName: string;
  html: string;
  /** Width in mm. For thermal printers use 80 or 58. */
  widthMm?: number;
  /** Height in mm. Omit for "auto" (thermal roll). */
  heightMm?: number;
  /** Print resolution; 300 gives crisp dark thermal output. */
  density?: number;
  /** When true (default), the browser HTML is rasterized to a bitmap
   *  before being sent to the printer. This is what produces dark,
   *  uniform thermal output instead of faded browser-rendered text. */
  rasterize?: boolean;
  copies?: number;
}

/**
 * Print an HTML string to a specific printer via QZ Tray.
 * Throws if QZ Tray isn't connected.
 */
export async function printHtml(opts: QzPrintHtmlOptions): Promise<void> {
  if (!isConnected()) {
    throw new Error('QZ Tray is not connected');
  }
  const qz = window.qz!;
  const {
    printerName,
    html,
    widthMm,
    heightMm,
    density = 300,
    rasterize = true,
    copies = 1,
  } = opts;

  const configOptions: QzConfigOptions = {
    rasterize,
    density,
    scaleContent: true,
    margins: 0,
    copies,
    colorType: 'blackwhite',
  };
  if (widthMm) {
    configOptions.size = { width: widthMm, height: heightMm ?? null };
    configOptions.units = 'mm';
  }

  const config = qz.configs.create(printerName, configOptions);
  await qz.print(config, [
    {
      type: 'pixel',
      format: 'html',
      flavor: 'plain',
      data: html,
    },
  ]);
}

export async function disconnect(): Promise<void> {
  if (!window.qz || !window.qz.websocket.isActive()) return;
  try {
    await window.qz.websocket.disconnect();
  } catch {
    /* ignore */
  }
}

/** Heuristic: classify a printer name into a kind for nicer UI. */
export function classifyPrinter(name: string): 'thermal-pos' | 'inkjet' | 'laser' | 'system' {
  const n = name.toLowerCase();
  if (
    n.includes('pos') ||
    n.includes('thermal') ||
    n.includes('receipt') ||
    n.includes('tm-') || // Epson TM-T20 etc.
    n.includes('tsp') || // Star TSP
    n.includes('srp-') || // Bixolon SRP
    n.includes('xprinter') ||
    n.includes('rongta') ||
    n.includes('5890') || // common 58mm
    n.includes('5870') ||
    n.includes('80mm') ||
    n.includes('58mm')
  ) {
    return 'thermal-pos';
  }
  if (n.includes('laser') || n.includes('ljp') || n.includes('hp lj')) return 'laser';
  if (n.includes('inkjet') || n.includes('officejet') || n.includes('deskjet')) return 'inkjet';
  return 'system';
}

export const QZ_INSTALL_URL = 'https://qz.io/download/';
