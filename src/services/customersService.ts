/**
 * Customers service.
 *
 * Customers are derived primarily from bills — we don't have a "create new
 * customer" form. The Customers page is for viewing dues, editing display
 * fields, and drilling into a customer's bill / payment history.
 */
import {
  apiRequest,
  fetchPage,
  type Page,
  type PageQueryParams,
} from './apiClient';
import type { Bill } from './billingService';
import type { Payment } from './paymentsService';

export interface Customer {
  id: string;
  name: string;
  mobile: string;
  email: string;
  address: string;
  notes: string;
  totalBilled: number;
  totalPaid: number;
  outstanding: number;
  isDeleted: boolean;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
}

export interface CustomersPageQuery extends PageQueryParams {
  includeDeleted?: boolean;
  /** When true the BE only returns customers with outstanding > 0. */
  onlyOutstanding?: boolean;
}

export async function fetchCustomersPage(
  query: CustomersPageQuery = {}
): Promise<Page<Customer>> {
  return fetchPage<Customer>('/api/customers', query);
}

export async function fetchCustomer(id: string): Promise<Customer> {
  const res = await apiRequest<{ item: Customer }>(
    `/api/customers/${encodeURIComponent(id)}`
  );
  return res.item;
}

export async function fetchCustomerBills(id: string): Promise<Bill[]> {
  const res = await apiRequest<{ items: Bill[] }>(
    `/api/customers/${encodeURIComponent(id)}/bills`
  );
  return res.items;
}

export async function fetchCustomerPayments(id: string): Promise<Payment[]> {
  const res = await apiRequest<{ items: Payment[] }>(
    `/api/customers/${encodeURIComponent(id)}/payments`
  );
  return res.items;
}

export interface CustomerUpdateInput {
  name?: string;
  mobile?: string;
  email?: string;
  address?: string;
  notes?: string;
}

export async function updateCustomer(
  id: string,
  input: CustomerUpdateInput
): Promise<void> {
  await apiRequest<{ ok: true }>(
    `/api/customers/${encodeURIComponent(id)}`,
    { method: 'PATCH', json: input }
  );
}

export async function recomputeCustomerTotals(id: string): Promise<void> {
  await apiRequest<{ ok: true }>(
    `/api/customers/${encodeURIComponent(id)}/recompute`,
    { method: 'POST' }
  );
}

export async function softDeleteCustomer(id: string): Promise<void> {
  await apiRequest<{ ok: true }>(
    `/api/customers/${encodeURIComponent(id)}/soft-delete`,
    { method: 'POST' }
  );
}
