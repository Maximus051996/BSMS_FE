/**
 * Modal for recording a partial / full payment against a bill or purchase.
 *
 * Decisions:
 *  - The amount is pre-filled with the outstanding balance, but the user can
 *    type any value (overpayment is allowed; see the BE for handling).
 *  - Method defaults to the bill / purchase's original mode when reasonable.
 *  - We close on Escape and on Save success. The caller is responsible for
 *    refreshing whatever list it's showing.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { X, IndianRupee, Save, AlertCircle } from 'lucide-react';
import useEscapeKey from '../hooks/useEscapeKey';
import {
  recordPayment,
  PAYMENT_METHOD_OPTIONS,
  type PaymentMethod,
} from '../services/paymentsService';

export interface RecordPaymentTarget {
  refType: 'BILL' | 'PURCHASE';
  refId: string;
  refNumber: string;
  partyName: string;
  grandTotal: number;
  alreadyPaid: number;
  /** Hint for which method to default to. */
  suggestedMethod?: PaymentMethod;
}

interface Props {
  target: RecordPaymentTarget | null;
  onClose: () => void;
  onSaved: () => void;
}

const fmtMoney = (n: number) =>
  n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const RecordPaymentDialog: React.FC<Props> = ({ target, onClose, onSaved }) => {
  const remaining = useMemo(
    () =>
      target ? Math.max(0, target.grandTotal - target.alreadyPaid) : 0,
    [target]
  );

  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [date, setDate] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset state every time we open against a new target.
  useEffect(() => {
    if (!target) return;
    setAmount(remaining > 0 ? remaining.toFixed(2) : '');
    setMethod(target.suggestedMethod ?? 'CASH');
    setDate(new Date().toISOString().slice(0, 10));
    setNote('');
    setError(null);
    setSaving(false);
  }, [target, remaining]);

  useEscapeKey(onClose, !!target && !saving);

  if (!target) return null;

  const numericAmount = Number(amount);
  const validAmount = Number.isFinite(numericAmount) && numericAmount > 0;

  const handleSave = async () => {
    if (!validAmount) {
      setError('Enter an amount greater than zero.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await recordPayment({
        refType: target.refType,
        refId: target.refId,
        amount: numericAmount,
        method,
        date: date ? new Date(date).toISOString() : undefined,
        note: note.trim() || undefined,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment');
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        className="modal payment-modal"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="modal-title">
            <IndianRupee size={20} />
            <span>
              Record {target.refType === 'BILL' ? 'Customer' : 'Dealer'} Payment
            </span>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="payment-summary-row">
            <div>
              <span className="payment-label">
                {target.refType === 'BILL' ? 'Bill' : 'Purchase'}
              </span>
              <strong>{target.refNumber}</strong>
            </div>
            <div>
              <span className="payment-label">
                {target.refType === 'BILL' ? 'Customer' : 'Dealer'}
              </span>
              <strong>{target.partyName || '—'}</strong>
            </div>
            <div>
              <span className="payment-label">Total</span>
              <strong>₹{fmtMoney(target.grandTotal)}</strong>
            </div>
            <div>
              <span className="payment-label">Already Paid</span>
              <strong>₹{fmtMoney(target.alreadyPaid)}</strong>
            </div>
            <div className={remaining > 0 ? 'payment-due' : 'payment-settled'}>
              <span className="payment-label">Outstanding</span>
              <strong>₹{fmtMoney(remaining)}</strong>
            </div>
          </div>

          <div className="form-grid">
            <div className="form-field">
              <label>Amount (₹)</label>
              <input
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={(e) =>
                  setAmount(e.target.value.replace(/[^\d.]/g, ''))
                }
                onFocus={(e) => e.target.select()}
                placeholder="0.00"
                autoFocus
              />
              {numericAmount > remaining + 0.001 && remaining > 0 && (
                <small className="payment-hint warning">
                  Overpayment: ₹{fmtMoney(numericAmount - remaining)}
                </small>
              )}
            </div>

            <div className="form-field">
              <label>Method</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
              >
                {PAYMENT_METHOD_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label>Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>

            <div className="form-field full">
              <label>Note (optional)</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Reference no, comments…"
                maxLength={300}
              />
            </div>
          </div>

          {error && (
            <div className="payment-error">
              <AlertCircle size={14} /> {error}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn-secondary"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={handleSave}
            disabled={!validAmount || saving}
          >
            <Save size={16} />
            {saving ? 'Saving…' : 'Record Payment'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default RecordPaymentDialog;
