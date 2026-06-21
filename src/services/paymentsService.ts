/**
 * Payments / Cash Flow service.
 *
 * The payments ledger is the single source of truth for "money in" and
 * "money out". Every screen that talks about dues, partial payments, or
 * cash flow eventually goes through this service.
 */
import {
  apiRequest,
  fetchPage,
  type Page,
  type PageQueryParams,
} from './apiClient';

export type PaymentKind = 'IN' | 'OUT';
export type PaymentRefType = 'BILL' | 'PURCHASE' | 'OPENING_BALANCE' | 'ADJUSTMENT';
export type PaymentPartyType = 'CUSTOMER' | 'DEALER';
export type PaymentMethod =
  | 'CASH'
  | 'UPI'
  | 'BANK_TRANSFER'
  | 'CHEQUE'
  | 'CARD'
  | 'OTHER';

export interface Payment {
  id: string;
  date: string;
  kind: PaymentKind;
  refType: PaymentRefType;
  refId: string;
  refNumber: string;
  partyType: PaymentPartyType;
  partyId: string;
  partyName: string;
  amount: number;
  method: PaymentMethod;
  note: string;
  createdBy: string;
  createdAt: string;
}

export interface PaymentsPageQuery extends PageQueryParams {
  kind?: PaymentKind;
  refType?: PaymentRefType;
  partyType?: PaymentPartyType;
  partyId?: string;
  refId?: string;
  method?: PaymentMethod;
}

export async function fetchPaymentsPage(
  query: PaymentsPageQuery = {}
): Promise<Page<Payment>> {
  return fetchPage<Payment>('/api/payments', query);
}

export interface PaymentSummary {
  totalIn: number;
  totalOut: number;
  net: number;
}

/** Aggregate IN / OUT / NET for the supplied date range. */
export async function fetchPaymentsSummary(
  range: { from?: string; to?: string } = {}
): Promise<PaymentSummary> {
  const params = new URLSearchParams();
  if (range.from) params.set('from', range.from);
  if (range.to) params.set('to', range.to);
  const qs = params.toString() ? `?${params.toString()}` : '';
  return apiRequest<PaymentSummary>(`/api/payments/summary/totals${qs}`);
}

export interface RecordPaymentInput {
  refType: 'BILL' | 'PURCHASE';
  refId: string;
  amount: number;
  method: PaymentMethod;
  date?: string;
  note?: string;
}

export async function recordPayment(input: RecordPaymentInput): Promise<Payment> {
  const res = await apiRequest<{ item: Payment }>('/api/payments', {
    method: 'POST',
    json: input,
  });
  return res.item;
}

export async function hardDeletePayments(ids: string[]): Promise<number> {
  const res = await apiRequest<{ deleted: number }>('/api/payments/hard-delete', {
    method: 'POST',
    json: { ids },
  });
  return res.deleted;
}

/* ─── UI constants ─── */

export const PAYMENT_METHOD_OPTIONS: Array<{ value: PaymentMethod; label: string }> = [
  { value: 'CASH', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'CARD', label: 'Card' },
  { value: 'OTHER', label: 'Other' },
];
