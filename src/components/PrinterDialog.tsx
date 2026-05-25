import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Printer,
  X,
  Check,
  Usb,
  FileText,
  Monitor,
  RefreshCw,
  AlertTriangle,
  Plus,
  CheckCircle2,
  Zap,
  ExternalLink,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  detectDevices,
  requestUsbPrinter,
  isWebUsbSupported,
  printBill,
  buildBillHtml,
  loadPrinterPreference,
  savePrinterPreference,
  PAPER_PRESETS,
  type DetectedDevice,
  type PaperSize,
} from '../services/printerService';
import {
  connect as qzConnect,
  isConnected as qzIsConnected,
  listPrinters as qzListPrinters,
  getDefaultPrinter as qzGetDefault,
  printHtml as qzPrintHtml,
  classifyPrinter as qzClassify,
  QZ_INSTALL_URL,
} from '../services/qzTrayService';
import type { Bill } from '../services/billingService';
import useEscapeKey from '../hooks/useEscapeKey';

interface Props {
  bill: Bill;
  onClose: () => void;
  /** Optional title shown next to bill number; defaults to "Print Bill" */
  title?: string;
  /** Optional sub-line shown in header */
  subtitle?: React.ReactNode;
}

const PAPER_OPTIONS: PaperSize[] = ['thermal-80', 'thermal-58', 'a4'];

const fmtMoney = (n: number) =>
  n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

type Mode = 'qz' | 'browser';
type QzStatus = 'idle' | 'connecting' | 'connected' | 'unavailable';

const QZ_PREF_KEY = 'bsms_qz_pref_v1';

interface QzPref {
  printerName: string;
  paper: PaperSize;
}

function loadQzPref(): QzPref | null {
  try {
    const raw = localStorage.getItem(QZ_PREF_KEY);
    return raw ? (JSON.parse(raw) as QzPref) : null;
  } catch {
    return null;
  }
}
function saveQzPref(pref: QzPref): void {
  try {
    localStorage.setItem(QZ_PREF_KEY, JSON.stringify(pref));
  } catch {
    /* ignore */
  }
}

const PrinterDialog: React.FC<Props> = ({ bill, onClose, title, subtitle }) => {
  /* ───────── shared paper selection ───────── */
  const [selectedPaper, setSelectedPaper] = useState<PaperSize>('thermal-80');

  /* ───────── mode + QZ Tray state ───────── */
  const [mode, setMode] = useState<Mode>('qz');
  const [qzStatus, setQzStatus] = useState<QzStatus>('idle');
  const [qzPrinters, setQzPrinters] = useState<string[]>([]);
  const [qzSelected, setQzSelected] = useState<string>('');
  const [qzError, setQzError] = useState<string | null>(null);

  /* ───────── browser/WebUSB fallback state ───────── */
  const [devices, setDevices] = useState<DetectedDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [scanning, setScanning] = useState(false);
  const webUsbAvailable = useMemo(() => isWebUsbSupported(), []);

  const [printing, setPrinting] = useState(false);

  useEscapeKey(onClose);

  /* ───────── QZ Tray bootstrap ───────── */
  const tryConnectQz = useCallback(async () => {
    setQzStatus('connecting');
    setQzError(null);
    const ok = await qzConnect();
    if (!ok) {
      setQzStatus('unavailable');
      setQzPrinters([]);
      return false;
    }
    setQzStatus('connected');
    try {
      const list = await qzListPrinters();
      setQzPrinters(list);
      const pref = loadQzPref();
      const defaultPrinter = await qzGetDefault();
      const chosen =
        (pref && list.includes(pref.printerName) && pref.printerName) ||
        list.find((n) => qzClassify(n) === 'thermal-pos') ||
        defaultPrinter ||
        list[0] ||
        '';
      setQzSelected(chosen);
      if (pref) setSelectedPaper(pref.paper);
      else if (chosen && qzClassify(chosen) === 'thermal-pos')
        setSelectedPaper('thermal-80');
    } catch (e) {
      setQzError(e instanceof Error ? e.message : 'Failed to list printers');
    }
    return true;
  }, []);

  /* ───────── Browser fallback scan ───────── */
  const browserScan = useCallback(async (applyPref = false) => {
    setScanning(true);
    try {
      const list = await detectDevices();
      setDevices(list);

      const pref = loadPrinterPreference();
      const preferredExists = pref && list.some((d) => d.id === pref.deviceId);

      if (applyPref && pref && preferredExists) {
        setSelectedDeviceId(pref.deviceId);
        setSelectedPaper(pref.paper);
      } else {
        const thermal = list.find((d) => d.kind === 'thermal-pos');
        const fallback = list.find((d) => d.kind === 'system') ?? list[0];
        const target = thermal ?? fallback;
        setSelectedDeviceId(target?.id ?? '');
        setSelectedPaper(target?.recommendedPaper ?? 'a4');
      }
    } finally {
      setScanning(false);
    }
  }, []);

  // initial: try QZ Tray first, fall back to browser scan if it's not available
  useEffect(() => {
    let alive = true;
    (async () => {
      const ok = qzIsConnected() ? true : await tryConnectQz();
      if (!alive) return;
      if (!ok) {
        setMode('browser');
        await browserScan(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [tryConnectQz, browserScan]);

  const pairUsb = async () => {
    const device = await requestUsbPrinter();
    if (!device) return;
    await browserScan(false);
    setSelectedDeviceId(device.id);
    setSelectedPaper(device.recommendedPaper);
  };

  /* ───────── Print action ───────── */
  const handlePrint = async () => {
    setPrinting(true);
    try {
      if (mode === 'qz' && qzStatus === 'connected' && qzSelected) {
        saveQzPref({ printerName: qzSelected, paper: selectedPaper });
        const html = buildBillHtml(bill, selectedPaper);
        const widthMm =
          selectedPaper === 'thermal-58'
            ? 58
            : selectedPaper === 'thermal-80'
            ? 80
            : 210;
        await qzPrintHtml({
          printerName: qzSelected,
          html,
          widthMm,
          density: 300,
          rasterize: true,
        });
        onClose();
        return;
      }

      // browser path
      if (!selectedDeviceId) return;
      savePrinterPreference({
        paper: selectedPaper,
        deviceId: selectedDeviceId,
      });
      onClose();
      printBill(bill, selectedPaper);
    } catch (e) {
      setQzError(
        e instanceof Error ? e.message : 'Print failed. Check printer.'
      );
    } finally {
      setPrinting(false);
    }
  };

  const canPrint =
    mode === 'qz'
      ? qzStatus === 'connected' && !!qzSelected
      : !!selectedDeviceId;

  return (
    <div className="modal-backdrop printer-dialog-backdrop" onClick={onClose}>
      <div
        className="printer-dialog-modal"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="printer-dialog-header">
          <div className="printer-dialog-icon">
            <Printer size={28} />
          </div>
          <div className="printer-dialog-heading">
            <h3>{title ?? 'Print Bill'}</h3>
            <p>
              <CheckCircle2 size={13} />
              {subtitle ?? (
                <>
                  Bill <strong>{bill.billNumber}</strong> · ₹
                  {fmtMoney(bill.grandTotal)}
                </>
              )}
            </p>
          </div>
          <button
            className="printer-dialog-close"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Mode toggle */}
        <div className="pd-mode-toggle">
          <button
            type="button"
            className={`pd-mode-btn ${mode === 'qz' ? 'is-active' : ''}`}
            onClick={() => setMode('qz')}
          >
            <Zap size={14} />
            <span>QZ Tray</span>
            <small className="pd-mode-pill">Recommended</small>
          </button>
          <button
            type="button"
            className={`pd-mode-btn ${mode === 'browser' ? 'is-active' : ''}`}
            onClick={() => setMode('browser')}
          >
            <Monitor size={14} />
            <span>Browser print</span>
          </button>
        </div>

        <div className="printer-dialog-body">
          {/* QZ Tray status banner */}
          {mode === 'qz' && (
            <div
              className={`pd-qz-banner status-${qzStatus}`}
              role="status"
              aria-live="polite"
            >
              {qzStatus === 'connecting' && (
                <>
                  <RefreshCw size={14} className="pd-spin" />
                  <span>Connecting to QZ Tray…</span>
                </>
              )}
              {qzStatus === 'connected' && (
                <>
                  <Wifi size={14} />
                  <span>
                    Connected to QZ Tray · {qzPrinters.length} printer
                    {qzPrinters.length === 1 ? '' : 's'} found
                  </span>
                </>
              )}
              {qzStatus === 'unavailable' && (
                <>
                  <WifiOff size={14} />
                  <span>
                    QZ Tray isn't running. Install &amp; launch it for direct
                    printing without browser dialogs.
                  </span>
                  <a
                    className="pd-qz-link"
                    href={QZ_INSTALL_URL}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    Get QZ Tray <ExternalLink size={11} />
                  </a>
                  <button
                    type="button"
                    className="pd-icon-btn"
                    onClick={tryConnectQz}
                    title="Retry"
                  >
                    <RefreshCw size={13} />
                  </button>
                </>
              )}
              {qzStatus === 'idle' && (
                <>
                  <Wifi size={14} />
                  <span>Initializing…</span>
                </>
              )}
            </div>
          )}

          {/* Section 1: Paper size */}
          <div className="pd-section">
            <div className="pd-section-head">
              <span className="pd-section-num">1</span>
              <div>
                <h4>Paper Size</h4>
                <p>Pick the format your printer uses</p>
              </div>
            </div>
            <div className="pd-paper-grid">
              {PAPER_OPTIONS.map((p) => {
                const preset = PAPER_PRESETS[p];
                const active = selectedPaper === p;
                return (
                  <button
                    key={p}
                    type="button"
                    className={`pd-paper-card ${active ? 'is-active' : ''}`}
                    onClick={() => setSelectedPaper(p)}
                  >
                    <div className="pd-paper-visual">
                      <div
                        className={`pd-paper-shape ${
                          p === 'thermal-58'
                            ? 'shape-58'
                            : p === 'thermal-80'
                            ? 'shape-80'
                            : 'shape-a4'
                        }`}
                      >
                        <span className="pd-paper-mm">{preset.shortLabel}</span>
                      </div>
                    </div>
                    <div className="pd-paper-text">
                      <strong>{preset.label}</strong>
                      <span>{preset.description}</span>
                    </div>
                    {active && (
                      <span className="pd-paper-check">
                        <Check size={14} strokeWidth={3} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 2: Device list — QZ Tray */}
          {mode === 'qz' && (
            <div className="pd-section">
              <div className="pd-section-head">
                <span className="pd-section-num">2</span>
                <div>
                  <h4>OS Printers</h4>
                  <p>
                    {qzStatus === 'connected'
                      ? `${qzPrinters.length} system printer${
                          qzPrinters.length === 1 ? '' : 's'
                        } detected via QZ Tray`
                      : 'Connect QZ Tray to see your installed printers'}
                  </p>
                </div>
                <div className="pd-section-actions">
                  <button
                    type="button"
                    className="pd-icon-btn"
                    onClick={tryConnectQz}
                    disabled={qzStatus === 'connecting'}
                    title="Refresh"
                  >
                    <RefreshCw
                      size={14}
                      className={qzStatus === 'connecting' ? 'pd-spin' : ''}
                    />
                  </button>
                </div>
              </div>

              {qzStatus === 'connected' && qzPrinters.length === 0 && (
                <div className="pd-hint">
                  <AlertTriangle size={12} />
                  No printers are installed on this machine. Add a printer in
                  your OS settings, then refresh.
                </div>
              )}

              <ul className="pd-device-list">
                {qzPrinters.map((name) => {
                  const kind = qzClassify(name);
                  const Icon =
                    kind === 'thermal-pos'
                      ? Usb
                      : kind === 'laser' || kind === 'inkjet'
                      ? Printer
                      : Monitor;
                  const active = qzSelected === name;
                  return (
                    <li key={name}>
                      <button
                        type="button"
                        className={`pd-device-row ${active ? 'is-active' : ''}`}
                        onClick={() => {
                          setQzSelected(name);
                          if (kind === 'thermal-pos')
                            setSelectedPaper('thermal-80');
                          else if (kind === 'laser' || kind === 'inkjet')
                            setSelectedPaper('a4');
                        }}
                      >
                        <span className={`pd-device-icon kind-${kind}`}>
                          <Icon size={18} />
                        </span>
                        <span className="pd-device-text">
                          <strong>{name}</strong>
                          <span>
                            {kind === 'thermal-pos' && '🧾 Thermal POS · '}
                            {kind === 'laser' && '🖨 Laser · '}
                            {kind === 'inkjet' && '🖨 Inkjet · '}
                            {kind === 'system' && 'System · '}
                            via QZ Tray
                          </span>
                        </span>
                        {active && (
                          <span className="pd-device-check">
                            <Check size={14} strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Section 2: Device list — Browser fallback */}
          {mode === 'browser' && (
            <div className="pd-section">
              <div className="pd-section-head">
                <span className="pd-section-num">2</span>
                <div>
                  <h4>Available Devices</h4>
                  <p>
                    {scanning
                      ? 'Detecting connected devices…'
                      : `${devices.length} device${
                          devices.length === 1 ? '' : 's'
                        } detected`}
                  </p>
                </div>
                <div className="pd-section-actions">
                  <button
                    type="button"
                    className="pd-icon-btn"
                    onClick={() => browserScan(false)}
                    disabled={scanning}
                    title="Re-scan devices"
                  >
                    <RefreshCw size={14} className={scanning ? 'pd-spin' : ''} />
                  </button>
                </div>
              </div>

              <ul className="pd-device-list">
                {devices.map((d) => {
                  const active = selectedDeviceId === d.id;
                  const Icon =
                    d.kind === 'thermal-pos' || d.kind === 'usb-printer'
                      ? Usb
                      : d.kind === 'pdf'
                      ? FileText
                      : d.kind === 'system'
                      ? Monitor
                      : Printer;

                  return (
                    <li key={d.id}>
                      <button
                        type="button"
                        className={`pd-device-row ${active ? 'is-active' : ''}`}
                        onClick={() => {
                          setSelectedDeviceId(d.id);
                          setSelectedPaper(d.recommendedPaper);
                        }}
                      >
                        <span className={`pd-device-icon kind-${d.kind}`}>
                          <Icon size={18} />
                        </span>
                        <span className="pd-device-text">
                          <strong>{d.name}</strong>
                          <span>
                            {d.kind === 'thermal-pos' && '🧾 Thermal POS · '}
                            {d.kind === 'usb-printer' && 'USB · '}
                            {d.kind === 'system' && 'System · '}
                            {d.kind === 'pdf' && 'Virtual · '}
                            {d.source === 'webusb'
                              ? 'detected via USB'
                              : d.source === 'platform'
                              ? 'opens print dialog'
                              : 'always available'}
                          </span>
                        </span>
                        {active && (
                          <span className="pd-device-check">
                            <Check size={14} strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}

                {webUsbAvailable && (
                  <li>
                    <button
                      type="button"
                      className="pd-device-row pd-pair-row"
                      onClick={pairUsb}
                    >
                      <span className="pd-device-icon kind-pair">
                        <Plus size={18} strokeWidth={2.4} />
                      </span>
                      <span className="pd-device-text">
                        <strong>Pair a new USB printer</strong>
                        <span>Detect 80mm / 58mm thermal POS over USB</span>
                      </span>
                    </button>
                  </li>
                )}
              </ul>

              {!webUsbAvailable && (
                <div className="pd-hint">
                  <AlertTriangle size={12} />
                  USB auto-detection isn't supported by this browser. Use the
                  system print dialog and pick your printer there.
                </div>
              )}
            </div>
          )}

          {qzError && (
            <div className="pd-hint pd-hint-error">
              <AlertTriangle size={12} />
              {qzError}
            </div>
          )}
        </div>

        <div className="printer-dialog-footer">
          <button className="pd-btn pd-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            className="pd-btn pd-btn-primary"
            onClick={handlePrint}
            disabled={!canPrint || printing}
          >
            {printing ? (
              <>
                <RefreshCw size={16} className="pd-spin" />
                Printing…
              </>
            ) : (
              <>
                <Printer size={16} />
                Print on {PAPER_PRESETS[selectedPaper].shortLabel}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default PrinterDialog;
