# Implementation Plan: Purchase Module

## Overview

Implements the Dealers and Purchases sections end-to-end, following the existing BSMS patterns:
- **Backend** (`C:\Users\Asus\Documents\BE_BSMS\src\`): extend `store/specs.ts` and `store/index.ts`, add `routes/dealers.ts` and `routes/purchases.ts`, register both routers in `index.ts`.
- **Frontend** (`src/`): add `services/dealersService.ts` and `services/purchasesService.ts`, add pages `Dealers.tsx`, `Purchases.tsx`, `PurchaseForm.tsx`, update `App.tsx` routing and `Sidebar.tsx` nav, add `styles/purchases.css`.

All data is persisted in xlsx files via the existing `XlsxStore`. Role-based access mirrors the billing/transactions pattern.

---

## Tasks

- [ ] 1. Backend — Store layer
  - [ ] 1.1 Extend `store/specs.ts` with Dealer, Purchase, and PurchaseAuditLog types and specs
    - Add `Dealer` interface with fields: `id, name, contactNumber, email, address, isDeleted, createdBy, createdAt, updatedBy, updatedAt, deletedBy, deletedAt`
    - Add `PurchaseLineItem` interface with fields: `productId, productName, quantity, unitCost, lineTotal`
    - Add `Purchase` interface with fields: `id, purchaseNo, date, dealerId, dealerName, paymentMode, notes, items, totalItems, grandTotal, isDeleted, createdBy, createdAt, updatedBy, updatedAt, deletedBy, deletedAt`
    - Add `PurchaseAuditLog` interface with fields: `id, recordType, recordId, action, actorId, actorName, timestamp, changedFieldsJson`
    - Add `dealersSpec`, `purchasesSpec`, `purchaseAuditLogsSpec` following the existing `SheetSpec<T>` pattern (normalize + serialize, with `itemsJson` round-trip for purchases)
    - _Requirements: 11.1, 11.2_

  - [ ]* 1.2 Write property tests for serialization round-trips
    - **Property 27: Serialization round-trip preserves purchase data**
    - **Validates: Requirements 11.1**
    - **Property 28: Serialization round-trip preserves dealer data**
    - **Validates: Requirements 11.2**

  - [ ] 1.3 Extend `store/index.ts` with three new store exports and warm-up entries
    - Export `dealersStore`, `purchasesStore`, `purchaseAuditLogsStore` as `XlsxStore` singletons
    - Add all three to the `warmUpStores()` `Promise.all` call
    - _Requirements: 11.1, 11.2_

- [ ] 2. Backend — Dealers route (`routes/dealers.ts`)
  - [ ] 2.1 Implement `GET /api/dealers` — paginated list with search and `showDeleted` filter
    - Use `parsePageQuery` + `paginate` helpers (same pattern as `routes/categories.ts`)
    - Support `?q` (matches name, contactNumber, email), `?showDeleted`, `?page`, `?limit`
    - _Requirements: 1.1, 1.2_

  - [ ] 2.2 Implement `GET /api/dealers/all` — all active dealers for dropdown
    - Return `{ items: Dealer[] }` filtered to `!isDeleted`
    - _Requirements: 1.1_

  - [ ] 2.3 Implement `POST /api/dealers` — create dealer with duplicate-name guard
    - Validate with zod: `name` (required), `contactNumber`, `email`, `address`
    - Reject 409 if name already exists (case-insensitive)
    - Write audit log entry (`action: CREATE`, `recordType: DEALER`)
    - _Requirements: 1.3, 1.4, 1.11, 9.1, 9.2_

  - [ ] 2.4 Implement `PUT /api/dealers/:id` — edit dealer
    - Partial update; re-check duplicate name on name change
    - Write audit log entry (`action: EDIT`, `changedFieldsJson` snapshot)
    - _Requirements: 1.5, 1.11, 9.1, 9.2, 9.3_

  - [ ] 2.5 Implement `DELETE /api/dealers/:id` — soft-delete dealer
    - Set `isDeleted=true`, `deletedBy`, `deletedAt`
    - Write audit log entry (`action: SOFT_DELETE`)
    - _Requirements: 1.6, 1.7, 1.11, 9.1, 9.2_

  - [ ] 2.6 Implement `POST /api/dealers/:id/restore` — restore dealer (`roleGate('admin','superadmin')`)
    - Clear `isDeleted`, `deletedBy`, `deletedAt`
    - Write audit log entry (`action: RESTORE`)
    - _Requirements: 1.9, 1.11, 9.1, 9.2_

  - [ ] 2.7 Implement `DELETE /api/dealers/:id/hard` — hard-delete dealer (`roleGate('superadmin')`)
    - Guard: record must already be soft-deleted
    - Write audit log entry (`action: HARD_DELETE`)
    - _Requirements: 1.10, 1.11, 9.1, 9.2_

  - [ ]* 2.8 Write property tests for dealer route invariants
    - **Property 2: Dealer creation round-trip**
    - **Validates: Requirements 1.3**
    - **Property 3: Duplicate dealer name rejection**
    - **Validates: Requirements 1.4**
    - **Property 5: Soft-deleted dealer excluded from active list**
    - **Validates: Requirements 1.6, 10.5**
    - **Property 7: Dealer soft-delete / restore round-trip**
    - **Validates: Requirements 1.9, 7.1**
    - **Property 8: Every dealer action produces an audit log entry**
    - **Validates: Requirements 1.11, 9.1, 9.2, 9.3**

  - [ ] 2.9 Register `dealersRouter` in `index.ts` under `/api/dealers`
    - Import and mount: `app.use('/api/dealers', dealersRouter)`
    - _Requirements: 1.1_

- [ ] 3. Backend — Purchases route (`routes/purchases.ts`)
  - [ ] 3.1 Implement purchase-number generator helper (`nextPurchaseNo`)
    - In-memory daily counter keyed by `YYYYMMDD`, resets on new date
    - Format: `PUR-YYYYMMDD-NNNN` (zero-padded 4-digit counter)
    - _Requirements: 3.1, 3.2_

  - [ ]* 3.2 Write property tests for purchase-number generation
    - **Property 15: Purchase No matches required format**
    - **Validates: Requirements 3.1**
    - **Property 16: Purchase No uniqueness**
    - **Validates: Requirements 3.2**

  - [ ] 3.3 Implement `writeAuditLog` helper function
    - Accepts `store, recordType, recordId, action, actor, changedFields`
    - Appends a `PurchaseAuditLog` entry with `id: pal_<timestamp>`, ISO timestamp
    - _Requirements: 9.1, 9.2, 9.3_

  - [ ] 3.4 Implement `GET /api/purchases` — paginated list with filters
    - Support `?q` (matches purchaseNo, dealerName), `?dealerId`, `?from`, `?to`, `?sort` (date|purchaseNo|grandTotal), `?order`, `?showDeleted`, `?page`, `?limit`
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

  - [ ]* 3.5 Write property tests for purchase list filters
    - **Property 10: Date-range filter is inclusive**
    - **Validates: Requirements 2.2**
    - **Property 11: Search filter matches Purchase No or Dealer Name**
    - **Validates: Requirements 2.3**
    - **Property 12: Dealer filter returns only matching purchases**
    - **Validates: Requirements 2.4**
    - **Property 13: Sorted list is monotonically ordered**
    - **Validates: Requirements 2.5**

  - [ ] 3.6 Implement `POST /api/purchases` — create purchase with stock IN and audit
    - Validate payload with zod (dealerId, date, paymentMode, items array min 1)
    - Call `nextPurchaseNo(date)` to assign `purchaseNo`
    - Atomically: persist purchase → append stock IN movements for each line item (note: `"Purchase PUR-..."`) → write audit log (`action: CREATE`)
    - Return 201 with created purchase
    - _Requirements: 3.1, 3.2, 4.1, 4.2, 4.3, 5.1, 5.2, 5.6, 9.1, 9.2_

  - [ ]* 3.7 Write property tests for purchase create stock side-effects
    - **Property 22: Stock quantity increases by purchase line item quantity on create**
    - **Validates: Requirements 5.1, 5.2**
    - **Property 24: Every stock movement has a corresponding history entry**
    - **Validates: Requirements 5.6, 6.3, 7.3**
    - **Property 30: Every purchase action produces an audit log entry**
    - **Validates: Requirements 9.1, 9.2, 9.3**

  - [ ] 3.8 Implement `PUT /api/purchases/:id` — edit purchase with stock delta and audit
    - Compute per-product quantity delta (newQty − oldQty); apply IN or OUT movements accordingly
    - Write audit log (`action: EDIT`, `changedFieldsJson` snapshot of changed fields)
    - _Requirements: 5.3, 5.4, 5.5, 5.6, 9.1, 9.2, 9.3_

  - [ ]* 3.9 Write property test for purchase edit stock delta
    - **Property 23: Stock delta on purchase edit equals quantity difference**
    - **Validates: Requirements 5.3, 5.4, 5.5**

  - [ ] 3.10 Implement `DELETE /api/purchases/:id` — soft-delete with stock reversal and audit
    - Set `isDeleted=true`, `deletedBy`, `deletedAt`
    - Append stock OUT movements reversing each line item (note: `"Purchase PUR-... reversed"`)
    - Check for negative stock after reversal; if any product would go negative, include `{ warning: "negative_stock", products: [...] }` in response but still proceed
    - Write audit log (`action: SOFT_DELETE`)
    - _Requirements: 6.1, 6.2, 6.3, 9.1, 9.2_

  - [ ]* 3.11 Write property tests for soft-delete invariants
    - **Property 25: Soft-deleted purchase has correct deletion metadata**
    - **Validates: Requirements 6.1**
    - **Property 26: Stock is reversed on soft-delete**
    - **Validates: Requirements 6.2**

  - [ ] 3.12 Implement `POST /api/purchases/:id/restore` — restore with stock IN and audit (`roleGate('admin','superadmin')`)
    - Clear `isDeleted`, `deletedBy`, `deletedAt`
    - Re-apply stock IN movements for each line item
    - Write audit log (`action: RESTORE`)
    - _Requirements: 7.1, 7.2, 7.3, 9.1, 9.2_

  - [ ] 3.13 Implement `DELETE /api/purchases/:id/hard` — hard-delete (`roleGate('superadmin')`)
    - Guard: record must already be soft-deleted (`must_soft_delete_first` 400 otherwise)
    - Write audit log (`action: HARD_DELETE`)
    - _Requirements: 8.1, 8.2, 9.1, 9.2_

  - [ ]* 3.14 Write property test for role-based access control
    - **Property 29: Staff role cannot access Restore or Hard Delete endpoints**
    - **Validates: Requirements 10.2, 10.3, 10.8, 10.9**

  - [ ] 3.15 Register `purchasesRouter` in `index.ts` under `/api/purchases`
    - Import and mount: `app.use('/api/purchases', purchasesRouter)`
    - _Requirements: 2.1_

- [ ] 4. Backend checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 5. Frontend — Services
  - [ ] 5.1 Create `src/services/dealersService.ts`
    - Export `Dealer` interface (matching BE shape: `id, name, contactNumber, email, address, isDeleted, createdBy, createdAt, updatedBy, updatedAt, deletedBy, deletedAt`)
    - Export `DealersPageQuery` extending `PageQueryParams` with `showDeleted?: boolean`
    - Implement `fetchDealersPage(query)` → `fetchPage<Dealer>('/api/dealers', query)`
    - Implement `fetchAllActiveDealers()` → `apiRequest<{ items: Dealer[] }>('/api/dealers/all')`
    - Implement `createDealer(payload)`, `updateDealer(id, payload)`, `softDeleteDealer(id)`, `restoreDealer(id)`, `hardDeleteDealer(id)` using `apiRequest`
    - _Requirements: 1.1, 1.3, 1.5, 1.6, 1.9, 1.10_

  - [ ]* 5.2 Write property tests for dealersService
    - **Property 1: Dealer list displays all required fields**
    - **Validates: Requirements 1.2**
    - **Property 4: Dealer edit produces audit entry**
    - **Validates: Requirements 1.5, 9.1, 9.2**
    - **Property 6: Soft-deleted dealer name preserved on purchases**
    - **Validates: Requirements 1.7**

  - [ ] 5.3 Create `src/services/purchasesService.ts`
    - Export `PurchaseLineItem` and `Purchase` interfaces (matching BE shape)
    - Export `PurchasesPageQuery` extending `PageQueryParams` with `dealerId?, showDeleted?, sort?, order?`
    - Implement `fetchPurchasesPage(query)`, `fetchPurchaseById(id)`, `createPurchase(payload)`, `updatePurchase(id, payload)`, `softDeletePurchase(id)`, `restorePurchase(id)`, `hardDeletePurchase(id)` using `apiRequest` / `fetchPage`
    - Implement pure helpers: `computeLineTotal(quantity, unitCost): number` and `computeGrandTotal(items): number` (both round to 2 decimal places)
    - _Requirements: 2.1, 3.1, 4.5, 4.6_

  - [ ]* 5.4 Write property tests for purchasesService computation helpers
    - **Property 18: Line Total equals quantity times unit cost**
    - **Validates: Requirements 4.5**
    - **Property 19: Grand Total equals sum of line totals**
    - **Validates: Requirements 4.6**
    - **Property 14: Grand Total formatted to two decimal places**
    - **Validates: Requirements 2.6**

- [ ] 6. Frontend — Dealers page (`src/pages/Dealers.tsx`)
  - [ ] 6.1 Implement `Dealers.tsx` — paginated table with inline create/edit modal
    - Header: icon, title, stats chips (Total / Active / Deleted), "Add Dealer" button
    - Toolbar: search bar (debounced via `useDebounce`), "Show Deleted" toggle (admin/superadmin only)
    - Paginated table columns: #, Name, Contact, Email, Address, Created Date, Actions
    - Use `usePagedResource(fetchDealersPage, query)` for server-side pagination
    - Row actions: Edit (all roles), Soft Delete (all roles), Restore (admin+), Hard Delete (superadmin, deleted rows only)
    - Inline modal for create/edit (same pattern as `Products.tsx` modal)
    - Duplicate-name inline form error on 409 response
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.9, 1.10, 10.1, 10.2, 10.3_

  - [ ]* 6.2 Write property tests for Dealers page rendering
    - **Property 1: Dealer list displays all required fields**
    - **Validates: Requirements 1.2**
    - **Property 5: Soft-deleted dealer excluded from active list**
    - **Validates: Requirements 1.6, 10.5**

- [ ] 7. Frontend — Purchases list page (`src/pages/Purchases.tsx`)
  - [ ] 7.1 Implement `Purchases.tsx` — paginated table with filters
    - Header: icon, title, stats chips, "New Purchase" button (navigates to `/purchases/new`)
    - Toolbar: search bar, dealer filter (`SearchableSelect` populated from `fetchAllActiveDealers()`), date-range pickers (`from`/`to`), sort controls (date|purchaseNo|grandTotal + asc/desc), "Show Deleted" toggle (admin+)
    - Paginated table columns: #, Purchase No, Date, Dealer Name, Total Items, Grand Total (₹, hidden from staff), Created By, Actions
    - Use `usePagedResource(fetchPurchasesPage, query)` for server-side pagination
    - Row actions: Edit (navigates to `/purchases/:id/edit`), Soft Delete (all roles), Restore (admin+), Hard Delete (superadmin, deleted rows only)
    - Soft-delete confirmation dialog with negative-stock warning when backend returns `warning: "negative_stock"`
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 6.1, 7.1, 8.1, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9_

  - [ ]* 7.2 Write property tests for Purchases list page
    - **Property 9: Purchase list displays all required columns**
    - **Validates: Requirements 2.1**

- [ ] 8. Frontend — Purchase form page (`src/pages/PurchaseForm.tsx`)
  - [ ] 8.1 Implement `PurchaseForm.tsx` — full-page create/edit form
    - Header row: "New Purchase" / "Edit Purchase #PUR-..." title + "Back to Purchases" link
    - Two-column header fields: Purchase No (read-only badge), Purchase Date, Dealer dropdown (`SearchableSelect` from `fetchAllActiveDealers()`), Payment Mode select, Notes textarea
    - Product line items table: Product (`SearchableSelect`), Qty (integer input), Unit Cost (number input, pre-filled with product MRP), Line Total (computed, read-only), Remove (×) button
    - "Add Row" button; minimum 1 row enforced on submit
    - Grand Total display row: `computeGrandTotal(items)` recomputed on every change
    - On product select: set `unitCost = product.mrp` (overridable by user)
    - Duplicate product detection: inline error on second row with same `productId`; blocks submit
    - On valid submit: call `createPurchase` or `updatePurchase`, then `navigate('/purchases')`
    - Edit mode: on mount fetch purchase by ID via `fetchPurchaseById`, populate all fields
    - _Requirements: 3.1, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8_

  - [ ]* 8.2 Write property tests for PurchaseForm computation and validation
    - **Property 17: Unit Cost defaults to product MRP**
    - **Validates: Requirements 4.4**
    - **Property 20: Duplicate product row is flagged as invalid**
    - **Validates: Requirements 4.7**
    - **Property 21: Empty line items block submission**
    - **Validates: Requirements 4.8**

- [ ] 9. Frontend checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 10. Frontend — Routing and Sidebar
  - [ ] 10.1 Update `src/App.tsx` — add four new routes
    - Add imports for `Dealers`, `Purchases`, `PurchaseForm`
    - Add routes inside `AppContent`:
      - `<Route path="/dealers" element={<ProtectedLayout><Dealers /></ProtectedLayout>} />`
      - `<Route path="/purchases" element={<ProtectedLayout><Purchases /></ProtectedLayout>} />`
      - `<Route path="/purchases/new" element={<ProtectedLayout><PurchaseForm /></ProtectedLayout>} />`
      - `<Route path="/purchases/:id/edit" element={<ProtectedLayout><PurchaseForm /></ProtectedLayout>} />`
    - _Requirements: 2.1, 4.1_

  - [ ] 10.2 Update `src/components/Sidebar.tsx` — add Dealers and Purchases nav items
    - Import `Store` and `ShoppingCart` from `lucide-react`
    - Add two `<button>` nav items after the Transactions button, following the existing `sidebar-menu-item` pattern
    - _Requirements: 1.1, 2.1_

- [ ] 11. Frontend — Styles (`src/styles/purchases.css`)
  - [ ] 11.1 Create `src/styles/purchases.css` with scoped CSS
    - Page wrappers: `.purchases-page`, `.dealers-page`
    - Full-page form: `.purchase-form-page`, `.purchase-form-header`, `.purchase-form-grid`
    - Line items table: `.purchase-items-table`, `.purchase-line-error`
    - Grand total row: `.purchase-grand-total`
    - Purchase number badge: `.pur-no-badge`
    - Header icon gradients for both Dealers and Purchases pages (follow `transactions.css` color pattern)
    - Import the new CSS file in `Dealers.tsx`, `Purchases.tsx`, and `PurchaseForm.tsx`
    - _Requirements: 2.1, 4.1_

- [ ] 12. Final checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

---

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- The BE path is `C:\Users\Asus\Documents\BE_BSMS\src\` — all BE tasks target files there
- The FE path is `src/` relative to the workspace root
- The `.be_ref/` directory contains reference copies of the BE files; use them to understand existing patterns but write to the actual BE path
- `store/specs.ts` already contains partial purchase-module types from a previous draft — reconcile with the design document's canonical field names before adding
- `store/index.ts` already exports `dealersStore`, `purchasesStore`, `purchaseAuditLogsStore` in the reference — verify the actual BE file and add only what is missing
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties; unit tests validate specific examples and edge cases

---

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["2.1", "2.2", "2.3", "3.1", "3.3"] },
    { "id": 3, "tasks": ["2.4", "2.5", "2.6", "2.7", "2.8", "3.2", "3.4"] },
    { "id": 4, "tasks": ["2.9", "3.5", "3.6"] },
    { "id": 5, "tasks": ["3.7", "3.8", "3.9", "3.10", "3.11", "3.12", "3.13", "3.14"] },
    { "id": 6, "tasks": ["3.15", "5.1", "5.3"] },
    { "id": 7, "tasks": ["5.2", "5.4", "6.1"] },
    { "id": 8, "tasks": ["6.2", "7.1"] },
    { "id": 9, "tasks": ["7.2", "8.1"] },
    { "id": 10, "tasks": ["8.2", "10.1", "10.2", "11.1"] }
  ]
}
```
