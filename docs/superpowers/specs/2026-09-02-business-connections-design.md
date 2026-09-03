# Business connections: send invoices between Scaly accounts

**Date:** 2026-09-02
**Status:** Draft for review

## Problem

Today every Scaly account is an island. A business that bills another Scaly user still has to type that customer in by hand, export a PDF and email it. The receiver then re-keys the same numbers into their own books. Both sides hold a copy of the same invoice, and neither knows what the other has done with it.

## Goal

Two businesses that both use Scaly connect once, by sharing a short code. From then on either side can send an invoice to the other inside Scaly: the sender picks the connected business as the customer and presses **Send**; the receiver sees it in an **Inbox**, can download the PDF, and can mark it paid — which records the payment on the sender's invoice so both books agree.

## Decisions already made

| Question | Decision |
|---|---|
| What the code identifies | **A business** (a row in `businesses`), not the account. Invoices are From one business To another, so the connection is between businesses. An account with two businesses has two codes. |
| What entering a code does | **Connects instantly.** The code is a secret; the owner can regenerate it from the Business page. No accept step. |
| What the receiver can do | **View, download PDF, mark paid.** Marking paid writes a payment on the sender's invoice and flips its status. |

## Non-goals (this iteration)

- Payment collection or money movement. "Mark paid" records that a payment happened; it does not move funds.
- Notifications by email/push. The Inbox and a sidebar count are the notification.
- Disputes, partial payments from the receiver side, or receiver-initiated edits. The receiver can only mark the full remaining balance paid.
- Connections with businesses that do not use Scaly. Those remain ordinary customers.
- Multi-user accounts / teams. One Clerk user = one account, as today.

## The flow, end to end

1. **Get a code.** Every business gets a connect code the moment it is created (existing rows get one by migration). It shows on the Business page as `SCL-7K2M-9QX4` with **Copy** and **Regenerate**.
2. **Share it.** Out of band — a message, a signature line, a business card. Scaly never contacts anyone.
3. **Connect.** The other party opens Customers → **Connect with code**, pastes the code, picks which of their own businesses is connecting (skipped when they have exactly one), and confirms. Server-side this creates one `connections` row and **a customer row on each side** representing the other business, pre-filled from that business's profile and marked as linked. Both accounts can now invoice each other without typing anything.
4. **Send.** On a connected customer's invoice, the invoice view shows **Send to Acme Studio**. Sending marks the invoice `sent` (if it was a draft), stamps who it was delivered to and when, and the button becomes a "Sent to Acme Studio · Sep 2" line. Sending is idempotent; resending is a no-op.
5. **Receive.** The receiver's sidebar gets an **Inbox** item with a count of unpaid received invoices. The Inbox lists received invoices (sender business, number, issued, due, amount, status). Opening one shows the same invoice preview the sender sees, read-only, with **Download PDF** and **Mark as paid**.
6. **Mark paid.** The receiver confirms; a payment row is written against the sender's invoice for the remaining balance, method `recipient_confirmed`, and the invoice status becomes `paid`. The sender's dashboard, analytics and history all reflect it — no new code paths, since revenue is already payment-derived.
7. **Disconnect.** Either side can disconnect from the customer's row. The connection becomes `revoked`, the customer rows stay (history), sending is blocked, and already-sent invoices stay visible to the receiver.

## Data model

### `businesses` — two new fields

```ts
connectCode: v.optional(v.string()),      // "SCL-7K2M-9QX4"; optional only until the backfill has run
connectCodeRotatedAt: v.optional(v.string()),
```
Index: `by_connect_code` on `["connectCode"]`.

Code format: `SCL-` + 8 characters from Crockford base32 (`0-9 A-Z` minus `I L O U`), shown as two groups of four. 32^8 ≈ 1.1×10¹² possibilities; generation retries on the (astronomically unlikely) collision. Comparison is case-insensitive and ignores hyphens/spaces so pasting sloppy text still works.

### `connections` — new table

```ts
connections: defineTable({
  // The two businesses. "a" is the side that entered the code, "b" owns it.
  businessAId: v.id("businesses"),
  businessBId: v.id("businesses"),
  userAId: v.id("users"),
  userBId: v.id("users"),
  // The customer row each side got, representing the other business.
  customerForAId: v.id("customers"),   // in A's account, describes business B
  customerForBId: v.id("customers"),   // in B's account, describes business A
  status: v.union(v.literal("active"), v.literal("revoked")),
  revokedByUserId: v.optional(v.id("users")),
  revokedAt: v.optional(v.string()),
})
  .index("by_user_a", ["userAId"])
  .index("by_user_b", ["userBId"])
  .index("by_business_pair", ["businessAId", "businessBId"]),
```

One row per pair. `connect` checks both orderings of the pair before inserting, so A→B and B→A cannot both exist.

### `customers` — two new fields

```ts
linkedBusinessId: v.optional(v.id("businesses")), // the other side's business
connectionId: v.optional(v.id("connections")),
```
A customer with `connectionId` set is a **connected customer**. The UI shows a "Connected" badge and the Send action. Its fields are still editable (a user may want a different display name); the snapshot on each invoice comes from the customer row as today.

### `invoices` — delivery stamp

```ts
sentToUserId: v.optional(v.id("users")),
sentToBusinessId: v.optional(v.id("businesses")),
sentViaConnectionId: v.optional(v.id("connections")),
sentAt: v.optional(v.string()),
```
Index: `by_sent_to_user_status` on `["sentToUserId", "status"]` — drives the Inbox list and the unpaid count without scanning.

No data is copied to the receiver. The Inbox reads the sender's invoice and line-item rows through queries that authorise on `sentToUserId === me`. The sender remains the owner; the receiver has a read grant plus one write (`markPaidByRecipient`).

### `payments` — one new method value

`method: "recipient_confirmed"` for payments written by the receiver. Reporting already separates methods (see `MANUAL_ADJUSTMENT_METHOD`), so this is auditable without new columns.

## Convex functions

### `businesses.ts`
- `create` — also generates `connectCode`.
- `regenerateCode({ businessId })` — owner only; new code, sets `connectCodeRotatedAt`. Existing connections are unaffected (they reference ids, not codes).
- `list`/`get` — return `connectCode` (owner only; never returned for someone else's business).

### `connections.ts` (new)
- `connect({ code, businessId? })`
  1. `requireUser`. Resolve my business via `resolveBusiness` (default when omitted).
  2. Normalise code; look up `by_connect_code`. Not found / archived → `"That code doesn't match any business."`
  3. Same owner as me → `"That's one of your own businesses."`
  4. Existing **active** connection for the pair (either ordering) → return it (idempotent) with `alreadyConnected: true`.
  5. Insert customer row in my account from the other business (`name, email, phone, billingAddress ← address, taxId`), and one in theirs from mine. Both carry `linkedBusinessId` and, once known, `connectionId` (patch after insert).
  6. Insert connection, status `active`. Return `{ connectionId, customerId: customerForAId, businessName }`.
- `listMine()` — connections where I am A or B, joined with the other business's name and my customer id, plus status.
- `revoke({ connectionId })` — either party; sets `revoked`, `revokedByUserId`, `revokedAt`.

### `invoices.ts`
- `send({ invoiceId })` — owner only. Requires customer to have an active `connectionId`; the recipient is the connection's other user/business. Refuses on `void`. Sets `status: "sent"` if `draft`, stamps `sentTo*`/`sentAt`. Already sent → no-op, returns existing stamp.
- `listReceived({ cursor?, limit? })` — invoices where `sentToUserId === me`, newest first, with sender fields (`fromName`) and status meta.
- `getReceived({ invoiceId })` — the invoice and its line items, only if `sentToUserId === me`.
- `receivedUnpaidCount()` — count over `by_sent_to_user_status` for `sent` and `overdue`.
- `markPaidByRecipient({ invoiceId })` — only if `sentToUserId === me` and status is `sent`/`overdue`. Computes remaining balance (same code as `updateStatus`), inserts a payment with `userId = invoice.userId`, `method: "recipient_confirmed"`, `reference: "Confirmed paid by <my business name>"`, patches status `paid`.
- Existing `update` must refuse to change `customerId` on an invoice that has been sent (a delivered invoice can't be re-addressed). Existing `remove` must refuse when `sentAt` is set (void it instead), so the receiver's view never dangles.

### `migrations.ts`
- `backfillConnectCodes` — assigns a code to every business without one. After it runs, `connectCode` can be made required in a follow-up.

## API (Express, `apps/api`)

All behind `validateUserContext`, thin wrappers over the functions above.

| Route | Function |
|---|---|
| `POST /api/connections` `{ code, businessId? }` | `connections.connect` |
| `GET /api/connections` | `connections.listMine` |
| `DELETE /api/connections/:id` | `connections.revoke` |
| `POST /api/businesses/:id/code/regenerate` | `businesses.regenerateCode` |
| `POST /api/invoices/:id/send` | `invoices.send` |
| `GET /api/invoices/inbox?cursor&limit` | `invoices.listReceived` (with status meta) |
| `GET /api/invoices/inbox/count` | `invoices.receivedUnpaidCount` |
| `GET /api/invoices/inbox/:id` | `invoices.getReceived` |
| `POST /api/invoices/inbox/:id/paid` | `invoices.markPaidByRecipient` |

`POST /api/connections` is rate-limited to 10 attempts per user per minute (same in-memory limiter shape as the AI routes) so codes can't be brute-forced through the API.

## Web UI (`apps/web`)

Everything follows the existing page pattern (mono eyebrow, Fraunces title, lede) and the poster palette.

- **Business page** — each row gets a mono code chip `SCL-7K2M-9QX4` with **Copy** (toast "Code copied") and **Regenerate** (confirm: "Anyone with the old code can no longer connect. Existing connections stay."). Lede gains: "Share a business's code and other Scaly users can send you invoices directly."
- **Customers page** — header gets a secondary **Connect with code** button next to Add Customer. Modal: code input (auto-uppercases, accepts pasted `scl 7k2m 9qx4`), business picker when more than one, **Connect**. On success: toast "Connected to Acme Studio", row appears with a cobalt **Connected** badge. Row actions for connected customers add **Disconnect** (confirm). Revoked shows a muted **Disconnected** badge.
- **Invoice view** — for a connected customer: primary **Send to Acme Studio** while unsent; afterwards a mono line "Sent to Acme Studio · 2 Sep 2026". Delete is replaced by Void once sent (server enforces).
- **Create invoice success screen** — when the customer is connected, add **Send to Acme Studio** as the first action.
- **Sidebar** — new **Inbox** item between Dashboard and Customers, with a small cream count pill when there are unpaid received invoices.
- **Inbox page** (new `Inbox.tsx`) — eyebrow `RECEIVED · n unpaid`, title "Inbox", lede "Invoices other businesses have sent you." Table: From, Invoice (mono), Issued, Due, Amount (mono), Status. Row click opens the receiver view. Empty state (ticket icon): "Nothing received yet — share your business code and invoices will land here."
- **Receiver view** — reuses `ViewInvoice` in a new `mode="received"`: header shows sender name and invoice number, actions are **Download PDF** and **Mark as paid** (confirm: "This records the full balance as paid on Acme Studio's invoice too."). No edit/delete/status selector.

## Errors and edge cases

- Wrong code → inline error under the input, not a toast. Own code → distinct message. Already connected → treated as success ("Already connected to Acme Studio").
- Other business archived → code lookup fails with the generic message (don't reveal it exists).
- Sending a `void` invoice → refused. Sending to a revoked connection → refused: "You're no longer connected to Acme Studio."
- Receiver marks paid on an already-paid invoice → no-op success.
- Sender voids after receiver saw it → receiver still sees it, with status Void; Mark as paid disappears.
- Currency: the invoice's currency is whatever the sender chose; receiver sees it as-is. No conversion.
- Deleting a connected customer: allowed only when revoked and no invoices reference it (existing rule).

## Security

- Identity is derived from the Clerk JWT everywhere (`requireUser`); nothing takes a user id from the client.
- Codes never appear in any response about someone else's business; only the owner can read their own.
- The receiver's access is exactly two queries and one mutation, all gated on `invoice.sentToUserId === me`. They cannot read the sender's other invoices, customers or payments.
- `connect` is rate-limited at the API; Convex mutation is also cheap to refuse.

## Testing

No test runner exists in the repo today; verification is end-to-end against the dev deployment:

1. Two Clerk test users (A, B), each with one business.
2. A copies code; B connects → both see each other under Customers with the Connected badge; `connections` has one row.
3. B reconnects with the same code → "Already connected", still one row.
4. B connects with A's code from A's own account → refused as own business.
5. B creates an invoice to A, sends → A's Inbox count is 1, invoice visible, PDF downloads.
6. A marks paid → B's invoice is `paid`, a `recipient_confirmed` payment exists, B's dashboard "Paid this month" reflects it.
7. A disconnects → B can't send a new invoice; the old one remains in A's Inbox.
8. Regenerate A's code → old code fails, new code connects.

Driven by a Playwright script using Backend-API sign-in tokens, as used for the UI review.

## Delivery order

1. Schema + migration + `connections.connect/listMine/revoke` + `businesses.regenerateCode`.
2. `invoices.send/listReceived/getReceived/receivedUnpaidCount/markPaidByRecipient` + guards on `update`/`remove`.
3. API routes.
4. Web: Business code chip → Connect modal + badges → Send button → Inbox + receiver view → sidebar count.
5. End-to-end run of the test list above.
