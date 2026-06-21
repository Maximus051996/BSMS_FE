# Design Document — Purchase Module

## Overview

The Purchase Module extends BSMS with two new sections: **Dealers** (supplier directory) and **Purchases** (stock purchase records). It follows the existing React + TypeScript frontend and Node.js + Express + xlsx-backed backend patterns already established by the billing, products, and stock modules.

All data is persisted in xlsx files. The frontend communicates with the backend via the existing `apiRequest` / `fetchPage` helpers in `apiClient.ts`. Role-based access is enforced both in the UI (via `useAuth`) and on the backend (via `authRequired` + `roleGate` middleware).

---

## Architecture

```
Frontend (React + Vite)                Backend (Express + TypeScript)
─────────────────────────────          ──────────────────────────────────
pages/Dealers.tsx                      routes/dealers.ts
pages/Purchases.tsx                    routes/purchases.ts
pages/PurchaseForm.tsx                 store/dealersStore  (xlsx)
services/dealersService.ts             store/purchasesStore (xlsx)
services/purchasesService.ts           store/purchaseAuditLogsStore (xlsx)
                                       store/stockStore (existing, extended)
```

Data flow for a purchase save:
1. `PurchaseForm` → `POST /api/purchases` → `purchasesStore.create()`
2. Backend atomically: persist purchase → write stock movements → write audit log
3. Response returns the created purchase; frontend navigates to `/purchases`

---

## Data Models

### Dealer

```typescript
interface Dealer {
  id: string;               // "dlr_<timestamp>"
  name: string;
  contactNumber: string;
  email: string;
  address: string;
  isDeleted: boolean;
  createdBy: string;
  createdAt: string;        // ISO 8601
  updatedBy: string;
  updatedAt: string;
  deletedBy: string;
  deletedAt: string;
}
```

xlsx columns (dealers.xlsx): `id, name, contactNumber, email, address, isDeleted, createdBy, createdAt, updatedBy, updatedAt, deletedBy, deletedAt`

### PurchaseLineItem

```typescript
interface PurchaseLineItem {
  productId: string;
  productName: string;    // denormalized
  quantity: number;       // positive integer
  unitCost: number;       // overridable, defaults to product MRP
  lineTotal: number;      // quantity * unitCost (computed, stored)
}
```

### Purchase

```typescript
type PaymentMode = 'CASH' | 'UPI' | 'MIXED';

interface Purchase {
  id: string;               // "pur_<timestamp>"
  purchaseNo: string;       // "PUR-YYYYMMDD-NNNN"
  date: string;             // ISO 8601 (purchase date chosen by actor)
  dealerId: string;
  dealerName: string;       // denormalized for display after soft-delete
  paymentMode: PaymentMode;
  notes: string;
  items: PurchaseLineItem[]; // serialized as JSON in itemsJson column
  totalItems: number;        // sum of item quantities
  grandTotal: number;        // sum of lineTotals, 2 decimal places
  isDeleted: boolean;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
  deletedBy: string;
  deletedAt: string;
}
```

xlsx columns (purchases.xlsx): `id, purchaseNo, date, dealerId, dealerName, paymentMode, notes, totalItems, grandTotal, itemsJson, isDeleted, createdBy, createdAt, updatedBy, updatedAt, deletedBy, deletedAt`

### PurchaseAuditLog

```typescript
type AuditRecordType = 'PURCHASE' | 'DEALER';
type AuditAction = 'CREATE' | 'EDIT' | 'SOFT_DELETE' | 'RESTORE' | 'HARD_DELETE';

interface PurchaseAuditLog {
  id: string;
  recordType: AuditRecordType;
  recordId: string;
  action: AuditAction;
  actorId: string;
  actorName: string;
  timestamp: string;          // ISO 8601
  changedFieldsJson: string;  // JSON snapshot of changed fields
}
```

xlsx columns (purchase_audit_logs.xlsx): `id, recordType, recordId, action, actorId, actorName, timestamp, changedFieldsJson`

---

## Components and Interfaces

See the detailed breakdown in the sections below. The key interfaces are:

- **`Dealer`** — supplier entity persisted in `dealers.xlsx`
- **`Purchase`** — purchase record with embedded line items persisted in `purchases.xlsx`
- **`PurchaseLineItem`** — embedded line item within a purchase
- **`PurchaseAuditLog`** — immutable audit entry persisted in `purchase_audit_logs.xlsx`
- **`dealersService`** — frontend HTTP client for dealer CRUD
- **`purchasesService`** — frontend HTTP client for purchase CRUD + computation helpers
- **`routes/dealers.ts`** — Express router for dealer endpoints
- **`routes/purchases.ts`** — Express router for purchase endpoints (includes stock + audit side-effects)

---

## Backend Components

### Store Layer (`store/`)

**Extending `store/specs.ts`** — add three new sheet specs following the existing `SheetSpec` pattern:

```typescript
export const DEALER_SPEC: SheetSpec<Dealer> = {
  sheetName: 'dealers',
  fileName: 'dealers.xlsx',
  headers: ['id','name','contactNumber','email','address','isDeleted',
            'createdBy','createdAt','updatedBy','updatedAt','deletedBy','deletedAt'],
  normalize: normalizeDealerRow,
};

export const PURCHASE_SPEC: SheetSpec<Purchase> = {
  sheetName: 'purchases',
  fileName: 'purchases.xlsx',
  headers: ['id','purchaseNo','date','dealerId','dealerName','paymentMode',
            'notes','totalItems','grandTotal','itemsJson','isDeleted',
            'createdBy','createdAt','updatedBy','updatedAt','deletedBy','deletedAt'],
  normalize: normalizePurchaseRow,
};

export const PURCHASE_AUDIT_LOG_SPEC: SheetSpec<PurchaseAuditLog> = {
  sheetName: 'purchase_audit_logs',
  fileName: 'purchase_audit_logs.xlsx',
  headers: ['id','recordType','recordId','action','actorId','actorName',
            'timestamp','changedFieldsJson'],
  normalize: normalizeAuditLogRow,
};
```

**Extending `store/index.ts`** — export three new store instances:

```typescript
export const dealersStore = new XlsxStore(DEALER_SPEC);
export const purchasesStore = new XlsxStore(PURCHASE_SPEC);
export const purchaseAuditLogsStore = new XlsxStore(PURCHASE_AUDIT_LOG_SPEC);
```

### Purchase No Generation

The daily sequence counter is maintained in memory (reset on server restart) and falls back to counting existing records for the given date on startup. This mirrors the `nextBillNumber` pattern in `billingService.ts`.

```typescript
// Pseudocode — lives in routes/purchases.ts or a shared helper
function nextPurchaseNo(date: string): string {
  // date: "YYYY-MM-DD"
  const datePart = date.replace(/-/g, ''); // "YYYYMMDD"
  const counter = incrementDailyCounter(datePart); // atomic in-process counter
  return `PUR-${datePart}-${String(counter).padStart(4, '0')}`;
}
```

Uniqueness is guaranteed because the counter is incremented before the record is written, and the backend is single-process.

### Stock Movement Integration

When a purchase is created, edited, or soft-deleted/restored, the backend writes stock movements to the existing `stock_history.xlsx` via the existing `stockStore`. The note field on each movement carries the purchase reference:

```
note: "Purchase PUR-20240601-0001"          // on create / restore
note: "Purchase PUR-20240601-0001 reversed" // on soft-delete / edit reversal
```

### Audit Log Helper

```typescript
async function writeAuditLog(
  store: XlsxStore<PurchaseAuditLog>,
  recordType: AuditRecordType,
  recordId: string,
  action: AuditAction,
  actor: { id: string; name: string },
  changedFields: Record<string, unknown>
): Promise<void> {
  await store.append({
    id: `pal_${Date.now()}`,
    recordType,
    recordId,
    action,
    actorId: actor.id,
    actorName: actor.name,
    timestamp: new Date().toISOString(),
    changedFieldsJson: JSON.stringify(changedFields),
  });
}
```

### API Routes

#### `routes/dealers.ts`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/dealers` | authRequired | Paginated list; `?q`, `?showDeleted`, `?page`, `?limit` |
| GET | `/api/dealers/all` | authRequired | All active dealers (for dropdown) |
| POST | `/api/dealers` | authRequired | Create dealer |
| PUT | `/api/dealers/:id` | authRequired | Edit dealer |
| DELETE | `/api/dealers/:id` | authRequired | Soft-delete dealer |
| POST | `/api/dealers/:id/restore` | roleGate('admin','superadmin') | Restore dealer |
| DELETE | `/api/dealers/:id/hard` | roleGate('superadmin') | Hard-delete dealer |

#### `routes/purchases.ts`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/purchases` | authRequired | Paginated list; `?q`, `?dealerId`, `?from`, `?to`, `?sort`, `?order`, `?showDeleted`, `?page`, `?limit` |
| POST | `/api/purchases` | authRequired | Create purchase + stock IN + audit |
| PUT | `/api/purchases/:id` | authRequired | Edit purchase + stock delta + audit |
| DELETE | `/api/purchases/:id` | authRequired | Soft-delete + stock reversal + audit |
| POST | `/api/purchases/:id/restore` | roleGate('admin','superadmin') | Restore + stock IN + audit |
| DELETE | `/api/purchases/:id/hard` | roleGate('superadmin') | Hard-delete (must be soft-deleted first) + audit |

All routes follow the existing error envelope: `{ error: string, code: string, requestId: string }`.

---

## Frontend Components

### Services

#### `services/dealersService.ts`

```typescript
export interface Dealer { /* matches backend type */ }

export interface DealersPageQuery extends PageQueryParams {
  showDeleted?: boolean;
}

// Paginated list for the Dealers page
export async function fetchDealersPage(query: DealersPageQuery): Promise<Page<Dealer>>;

// All active dealers for the purchase form dropdown
export async function fetchAllActiveDealers(): Promise<Dealer[]>;

export async function createDealer(payload: Omit<Dealer, 'id'|'createdAt'|'updatedAt'|...>): Promise<Dealer>;
export async function updateDealer(id: string, payload: Partial<Dealer>): Promise<Dealer>;
export async function softDeleteDealer(id: string): Promise<void>;
export async function restoreDealer(id: string): Promise<void>;
export async function hardDeleteDealer(id: string): Promise<void>;
```

#### `services/purchasesService.ts`

```typescript
export interface PurchaseLineItem { /* matches backend type */ }
export interface Purchase { /* matches backend type */ }

export interface PurchasesPageQuery extends PageQueryParams {
  dealerId?: string;
  showDeleted?: boolean;
  sort?: 'date' | 'purchaseNo' | 'grandTotal';
  order?: 'asc' | 'desc';
}

export async function fetchPurchasesPage(query: PurchasesPageQuery): Promise<Page<Purchase>>;
export async function fetchPurchaseById(id: string): Promise<Purchase>;
export async function createPurchase(payload: CreatePurchasePayload): Promise<Purchase>;
export async function updatePurchase(id: string, payload: UpdatePurchasePayload): Promise<Purchase>;
export async function softDeletePurchase(id: string): Promise<void>;
export async function restorePurchase(id: string): Promise<void>;
export async function hardDeletePurchase(id: string): Promise<void>;

// Grand total computation (pure, used in PurchaseForm)
export function computeGrandTotal(items: PurchaseLineItem[]): number;
export function computeLineTotal(quantity: number, unitCost: number): number;
```

### Pages

#### `pages/Dealers.tsx`

Mirrors `pages/Products.tsx` in structure:
- Header with stats chips (Total, Active, Deleted) and an "Add Dealer" button
- Toolbar: search bar + "Show Deleted" toggle (admin/superadmin only)
- Paginated table: Name, Contact, Email, Address, Created Date, Actions
- Inline modal for create/edit (same pattern as Products modal)
- Row actions: Edit (all roles), Soft Delete (all roles), Restore (admin+), Hard Delete (superadmin, only on deleted rows)
- Uses `usePagedResource(fetchDealersPage, query)` for server-side pagination
- Uses `useDebounce` for search input

State shape:
```typescript
interface DealerFormState {
  id?: string;
  name: string;
  contactNumber: string;
  email: string;
  address: string;
}
```

#### `pages/Purchases.tsx`

Mirrors `pages/Transactions.tsx` in structure:
- Header with stats chips and "New Purchase" button (navigates to `/purchases/new`)
- Toolbar: search bar, dealer filter (`SearchableSelect`), date-range pickers, sort controls, "Show Deleted" toggle (admin+)
- Paginated table: Purchase No, Date, Dealer Name, Total Items, Grand Total (formatted ₹), Created By, Actions
- Row actions: Edit (navigates to `/purchases/:id/edit`), Soft Delete, Restore (admin+), Hard Delete (superadmin, deleted rows only)
- Uses `usePagedResource(fetchPurchasesPage, query)` for server-side pagination
- Grand Total column hidden from staff (mirrors Transactions amount hiding pattern)

#### `pages/PurchaseForm.tsx`

Full-page form (not a modal). Accessed via `/purchases/new` and `/purchases/:id/edit`.

Layout:
```
┌─────────────────────────────────────────────────────┐
│  Header: "New Purchase" / "Edit Purchase #PUR-..."  │
│  [Back to Purchases]                                │
├──────────────────────┬──────────────────────────────┤
│  Purchase No (RO)    │  Purchase Date               │
│  Dealer (dropdown)   │  Payment Mode                │
│  Notes (textarea)    │                              │
├──────────────────────┴──────────────────────────────┤
│  Product Table                                      │
│  ┌──────────────┬──────┬──────────┬──────────┬───┐  │
│  │ Product      │ Qty  │ Unit Cost│ Line Total│ × │  │
│  └──────────────┴──────┴──────────┴──────────┴───┘  │
│  [+ Add Row]                                        │
├─────────────────────────────────────────────────────┤
│  Grand Total: ₹ XX,XXX.XX          [Cancel] [Save] │
└─────────────────────────────────────────────────────┘
```

Key behaviors:
- On mount (edit mode): fetch purchase by ID, populate all fields
- On product select: set `unitCost = product.mrp` (overridable)
- On quantity/unitCost change: `lineTotal = quantity * unitCost` (real-time)
- Grand total: `sum(lineTotals)` recomputed on every line item change
- Duplicate product detection: if same `productId` appears in two rows, show inline error on the second row
- Minimum 1 row enforced on submit
- On valid submit: call `createPurchase` or `updatePurchase`, then `navigate('/purchases')`
- Negative-stock warning on soft-delete: shown as a confirmation dialog before proceeding

State shape:
```typescript
interface LineItemFormState {
  productId: string;
  productName: string;
  quantity: string;   // string for controlled input
  unitCost: string;
  lineTotal: number;  // computed
  error?: string;     // inline validation
}

interface PurchaseFormState {
  purchaseNo: string;   // read-only, pre-fetched from server
  date: string;         // YYYY-MM-DD
  dealerId: string;
  paymentMode: PaymentMode;
  notes: string;
  items: LineItemFormState[];
}
```

### Routing Updates (`App.tsx`)

```typescript
// New routes to add inside AppContent:
<Route path="/dealers" element={<ProtectedLayout><Dealers /></ProtectedLayout>} />
<Route path="/purchases" element={<ProtectedLayout><Purchases /></ProtectedLayout>} />
<Route path="/purchases/new" element={<ProtectedLayout><PurchaseForm /></ProtectedLayout>} />
<Route path="/purchases/:id/edit" element={<ProtectedLayout><PurchaseForm /></ProtectedLayout>} />
```

### Sidebar Updates (`Sidebar.tsx`)

Add two new nav items in the operational section, after "Stock History":

```typescript
import { ShoppingCart, Store } from 'lucide-react';

// After Stock History button:
<button className={`sidebar-menu-item ${isActive('/dealers') ? 'active' : ''}`}
  onClick={() => navigate('/dealers')}>
  <div className="sidebar-item-content">
    <Store size={20} />
    <span>Dealers</span>
  </div>
</button>

<button className={`sidebar-menu-item ${isActive('/purchases') ? 'active' : ''}`}
  onClick={() => navigate('/purchases')}>
  <div className="sidebar-item-content">
    <ShoppingCart size={20} />
    <span>Purchases</span>
  </div>
</button>
```

### Styles (`styles/purchases.css`)

Scoped CSS following the existing `categories.css` / `products.css` / `transactions.css` pattern. Key classes:

- `.purchases-page` — page wrapper
- `.purchase-form-page` — full-page form wrapper
- `.purchase-form-header` — form title + back button row
- `.purchase-form-grid` — two-column header fields grid
- `.purchase-items-table` — product line items table
- `.purchase-line-error` — inline duplicate/validation error on a row
- `.purchase-grand-total` — grand total display row
- `.pur-no-badge` — read-only purchase number badge

---

## Error Handling

| Scenario | Backend Response | Frontend Behavior |
|----------|-----------------|-------------------|
| Duplicate dealer name | 409 `{ error: "Dealer name already exists", code: "duplicate_name" }` | Inline form error |
| Purchase not found | 404 | Navigate back to list with toast |
| Hard-delete active record | 400 `{ code: "must_soft_delete_first" }` | Alert message |
| Staff attempts Restore/HardDelete | 403 `{ code: "forbidden" }` | "Access Denied" message |
| Soft-delete causes negative stock | 200 with `{ warning: "negative_stock", products: [...] }` | Confirmation dialog |
| Network / server error | 500 / 0 | Error banner (existing `ApiError.isServer` pattern) |

---

## Sequence Diagrams

### Create Purchase

```
PurchaseForm          /api/purchases          purchasesStore   stockStore   auditStore
     │                      │                      │               │            │
     │── POST /api/purchases ──>                   │               │            │
     │                      │── nextPurchaseNo() ──>               │            │
     │                      │── create(purchase) ──>               │            │
     │                      │── appendStockMovements() ────────────>            │
     │                      │── writeAuditLog(CREATE) ─────────────────────────>│
     │                      │<── { purchase } ──────               │            │
     │<── 201 { purchase } ──                      │               │            │
     │── navigate('/purchases')                    │               │            │
```

### Soft-Delete Purchase

```
Purchases             /api/purchases/:id      purchasesStore   stockStore   auditStore
     │                      │                      │               │            │
     │── DELETE /api/purchases/:id ──>             │               │            │
     │                      │── load(id) ──────────>               │            │
     │                      │── checkNegativeStock() ──────────────>            │
     │                      │   [if warning] ──────────────────────>            │
     │                      │── softDelete(id) ────>               │            │
     │                      │── appendStockReversals() ────────────>            │
     │                      │── writeAuditLog(SOFT_DELETE) ────────────────────>│
     │<── 200 { warning? } ──                      │               │            │
```

---

## Testing Strategy

**Dual Testing Approach**: unit/example tests for specific behaviors and property-based tests for universal invariants.

### Unit / Example Tests

- Dealer form validation: empty name, duplicate name, valid submission
- Purchase form validation: empty items, duplicate product rows, missing required fields
- Purchase No format: verify regex match on generated values
- Role-gated UI: verify correct actions appear per role (staff / admin / superadmin)
- Hard-delete guard: verify active record cannot be hard-deleted
- Currency formatting: verify `formatMoney` produces two decimal places

### Property-Based Tests

Each property listed in the Correctness Properties section below maps to a property-based test. Tests use a minimum of 100 iterations with randomly generated inputs.

Key generators needed:
- `genDealer()` — random valid dealer with unique name
- `genPurchase(dealers, products)` — random purchase with 1–10 line items
- `genLineItem(products)` — random line item referencing a valid product
- `genActor()` — random actor with one of the three roles

Property tests are tagged: **Feature: purchase-module, Property N: {property_text}**

### Integration Tests

- Full purchase create flow: form submit → stock updated → audit logged → navigate
- Soft-delete flow: purchase deleted → stock reversed → audit logged
- Restore flow: purchase restored → stock re-applied → audit logged
- Negative-stock warning: soft-delete that would cause negative stock shows confirmation

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Dealer list displays all required fields

*For any* list of active dealer records, every row rendered in the dealers table should contain the dealer's name, contactNumber, email, address, and createdAt values.

**Validates: Requirements 1.2**

### Property 2: Dealer creation round-trip

*For any* valid dealer name and contact details, after creating a dealer via the API, querying the active dealers list should return a record whose name matches the submitted name.

**Validates: Requirements 1.3**

### Property 3: Duplicate dealer name rejection

*For any* dealer name that already exists in the active dealer list, attempting to create a second dealer with the same name should be rejected with a validation error and the dealer list should remain unchanged.

**Validates: Requirements 1.4**

### Property 4: Dealer edit produces audit entry

*For any* dealer and any valid field change, after editing the dealer, an audit log entry should exist with the correct actor identity, timestamp, and a changedFieldsJson snapshot containing the modified fields.

**Validates: Requirements 1.5, 9.1, 9.2**

### Property 5: Soft-deleted dealer excluded from active list

*For any* active dealer, after soft-deleting it, the dealer should not appear in the active dealers list (used for the purchase form dropdown), and the dealer's isDeleted flag should be true.

**Validates: Requirements 1.6, 10.5**

### Property 6: Soft-deleted dealer name preserved on purchases

*For any* purchase that references a dealer, soft-deleting that dealer should not alter the dealerName field stored on the purchase record.

**Validates: Requirements 1.7**

### Property 7: Dealer soft-delete / restore round-trip

*For any* active dealer, soft-deleting and then restoring it should result in the dealer being active again (isDeleted=false) and appearing in the active dealers list.

**Validates: Requirements 1.9, 7.1**

### Property 8: Every dealer action produces an audit log entry

*For any* action (create, edit, soft-delete, restore, hard-delete) performed on a dealer record, exactly one audit log entry should be appended with the matching recordType=DEALER, action type, actorId, actorName, and a non-empty timestamp.

**Validates: Requirements 1.11, 9.1, 9.2, 9.3**

### Property 9: Purchase list displays all required columns

*For any* active purchase record, the rendered table row should contain Purchase No, Date, Dealer Name, Total Items, Grand Total, and Created By values.

**Validates: Requirements 2.1**

### Property 10: Date-range filter is inclusive

*For any* date range [from, to] and any set of purchases, all purchases returned by the filter should have a date satisfying from ≤ date ≤ to, and no purchase outside the range should be returned.

**Validates: Requirements 2.2**

### Property 11: Search filter matches Purchase No or Dealer Name

*For any* non-empty search term and any set of purchases, all returned purchases should have their Purchase No or Dealer Name containing the search term (case-insensitive), and no non-matching purchase should be returned.

**Validates: Requirements 2.3**

### Property 12: Dealer filter returns only matching purchases

*For any* dealer filter value and any set of purchases, all returned purchases should have dealerId equal to the selected dealer, and no purchase with a different dealerId should be returned.

**Validates: Requirements 2.4**

### Property 13: Sorted list is monotonically ordered

*For any* sort field (date, purchaseNo, grandTotal) and direction (asc, desc), the returned purchase list should be monotonically ordered such that every adjacent pair of elements satisfies the ordering relation for the chosen field and direction.

**Validates: Requirements 2.5**

### Property 14: Grand Total formatted to two decimal places

*For any* numeric grand total value, the formatted display string should contain exactly two decimal places (e.g., "1,234.50").

**Validates: Requirements 2.6**

### Property 15: Purchase No matches required format

*For any* newly created purchase, the auto-generated Purchase No should match the pattern `PUR-YYYYMMDD-NNNN` where YYYYMMDD is the purchase date and NNNN is a zero-padded four-digit counter.

**Validates: Requirements 3.1**

### Property 16: Purchase No uniqueness

*For any* collection of purchase records, all Purchase No values should be distinct — no two purchases should share the same Purchase No.

**Validates: Requirements 3.2**

### Property 17: Unit Cost defaults to product MRP

*For any* product selected in the purchase form product table, the Unit Cost field should be pre-populated with that product's current MRP value.

**Validates: Requirements 4.4**

### Property 18: Line Total equals quantity times unit cost

*For any* quantity q (positive integer) and unit cost c (positive number), the computed line total should equal q × c, rounded to two decimal places.

**Validates: Requirements 4.5**

### Property 19: Grand Total equals sum of line totals

*For any* set of purchase line items, the displayed Grand Total should equal the sum of all individual line totals, rounded to two decimal places.

**Validates: Requirements 4.6**

### Property 20: Duplicate product row is flagged as invalid

*For any* purchase form state where the same productId appears in two or more rows, each duplicate row (beyond the first) should carry an inline validation error, and form submission should be blocked.

**Validates: Requirements 4.7**

### Property 21: Empty line items block submission

*For any* purchase form state with zero line items, attempting to submit the form should be rejected with a validation error.

**Validates: Requirements 4.8**

### Property 22: Stock quantity increases by purchase line item quantity on create

*For any* new purchase with N line items, after the purchase is saved, each referenced product's available quantity should have increased by exactly the corresponding line item's quantity value.

**Validates: Requirements 5.1, 5.2**

### Property 23: Stock delta on purchase edit equals quantity difference

*For any* purchase edit that changes a line item's quantity from oldQty to newQty, the affected product's available quantity should change by exactly (newQty − oldQty).

**Validates: Requirements 5.3, 5.4, 5.5**

### Property 24: Every stock movement has a corresponding history entry

*For any* stock movement (IN or OUT) generated by a purchase operation, a corresponding entry should exist in stock_history.xlsx with the correct productId, type, quantity, purchaseNo reference, actor identity, and timestamp.

**Validates: Requirements 5.6, 6.3, 7.3**

### Property 25: Soft-deleted purchase has correct deletion metadata

*For any* active purchase, after soft-deleting it, the purchase record should have isDeleted=true, a non-empty deletedAt timestamp, and deletedBy equal to the actor's identity.

**Validates: Requirements 6.1**

### Property 26: Stock is reversed on soft-delete

*For any* soft-deleted purchase with N line items, each referenced product's available quantity should have decreased by exactly the corresponding line item's quantity value compared to before the soft-delete.

**Validates: Requirements 6.2**

### Property 27: Serialization round-trip preserves purchase data

*For any* valid Purchase object, serializing it to the xlsx row format (including JSON-encoding the items array into itemsJson) and then deserializing it back should produce an object equivalent to the original.

**Validates: Requirements 11.1**

### Property 28: Serialization round-trip preserves dealer data

*For any* valid Dealer object, serializing it to the xlsx row format and then deserializing it back should produce an object equivalent to the original.

**Validates: Requirements 11.2**

### Property 29: Staff role cannot access Restore or Hard Delete endpoints

*For any* actor with role Staff, sending a POST to `/api/purchases/:id/restore` or a DELETE to `/api/purchases/:id/hard` should return HTTP 403, and the purchase record should remain unchanged.

**Validates: Requirements 10.2, 10.3, 10.8, 10.9**

### Property 30: Every purchase action produces an audit log entry

*For any* action (create, edit, soft-delete, restore, hard-delete) performed on a purchase record, exactly one audit log entry should be appended with the matching recordType=PURCHASE, action type, actorId, actorName, and a non-empty timestamp.

**Validates: Requirements 9.1, 9.2, 9.3**
