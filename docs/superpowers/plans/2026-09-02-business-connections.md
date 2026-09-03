# Business Connections Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two Scaly businesses connect once via a shared code; either can then send an invoice to the other inside Scaly, and the receiver can view it, download the PDF and mark it paid.

**Architecture:** A `connectCode` on each `businesses` row; a `connections` table pairing two businesses and the mirror `customers` rows created on both sides; a delivery stamp (`sentToUserId` …) on `invoices` that grants the receiver read access plus one write (`markPaidByRecipient`). No invoice data is copied. Express routes wrap the Convex functions; the web adds a Connect modal, a Send button, an Inbox page and a sidebar count.

**Tech Stack:** Convex (schema, queries, mutations, internalMutation migrations), Express + zod (apps/api), React 18 + react-router (apps/web), Clerk JWT auth via `requireUser`.

**Spec:** `docs/superpowers/specs/2026-09-02-business-connections-design.md`

## Global Constraints

- Identity is always derived via `requireUser(ctx)`; no function accepts a user id from the client.
- Code format: `SCL-` + 8 chars of Crockford base32 (`0123456789ABCDEFGHJKMNPQRSTVWXYZ`), displayed `SCL-XXXX-XXXX`; comparison is case-insensitive and ignores `-` and spaces.
- A connect code is only ever returned to its owner.
- Receiver access is exactly `invoices.listReceived`, `invoices.getReceived`, `invoices.receivedUnpaidCount`, `invoices.markPaidByRecipient`, all gated on `invoice.sentToUserId === me`.
- New payment method value: `"recipient_confirmed"`.
- Web copy is sentence case; page headers use `.header-subtitle` (mono eyebrow) + `.header-title` + `.header-lede`; empty states use `components/EmptyState`.
- No test runner exists in the repo. Verification per task = `bunx convex dev --once` (pushes and typechecks Convex), `cd apps/api && npx tsc --noEmit`, `cd apps/web && npx tsc -b --noEmit`. Task 9 is the end-to-end acceptance run.
- Do not commit unless the user asks.

---

## File map

| File | Responsibility |
|---|---|
| `convex/schema.ts` | New fields on `businesses`, `customers`, `invoices`; new `connections` table |
| `convex/lib/connectCode.ts` (new) | Generate + normalise codes |
| `convex/businesses.ts` | Code on create; `regenerateCode` |
| `convex/connections.ts` (new) | `connect`, `listMine`, `revoke` |
| `convex/invoices.ts` | `send`, `listReceived`, `getReceived`, `receivedUnpaidCount`, `markPaidByRecipient`; guards in `update`/`remove` |
| `convex/migrations.ts` | `backfillConnectCodes` |
| `apps/api/src/routes/connections.ts` (new) | connect/list/revoke + rate limit |
| `apps/api/src/routes/businesses.ts` | regenerate code route |
| `apps/api/src/routes/invoices.ts` | send + inbox routes (inbox routes registered **before** `/:id`) |
| `apps/api/src/index.ts` | mount `/api/connections` |
| `apps/web/src/lib/api.ts` | `connectionsApi`, `businessesApi.regenerateCode`, `invoicesApi.send/inbox*` |
| `apps/web/src/BusinessProfile.tsx` | Code chip with Copy/Regenerate |
| `apps/web/src/ConnectModal.tsx` (new) | Enter code, pick business |
| `apps/web/src/Customers.tsx` | Connect button, Connected badge, Disconnect |
| `apps/web/src/ViewInvoice.tsx` | Send button / sent line; `mode="received"` |
| `apps/web/src/Inbox.tsx` (new) | Received invoices list |
| `apps/web/src/components/Sidebar.tsx` | Inbox item + count |
| `apps/web/src/App.tsx` | `inbox` view, count fetch, wiring |
| `apps/web/src/styles.css` | code chip, connected badge, count pill |

---

### Task 1: Schema, code helper, business codes, migration

**Files:**
- Modify: `convex/schema.ts`
- Create: `convex/lib/connectCode.ts`
- Modify: `convex/businesses.ts`
- Modify: `convex/migrations.ts`

**Interfaces:**
- Produces: `generateConnectCode(): string` (returns `SCL-XXXX-XXXX`), `normalizeConnectCode(input: string): string` (returns `SCLXXXXXXXX` uppercase, or `""` if it can't be a code), `formatConnectCode(stored: string): string`.
- Stored form in DB is the **normalised** form (`SCLXXXXXXXX`, no hyphens) so lookups are exact-match on the index.
- `businesses.regenerateCode({ businessId }) -> { connectCode: string }` (formatted).
- `businesses.list`/`get` return `connectCode` formatted for display.

- [ ] **Step 1: Add schema fields and the connections table**

In `convex/schema.ts`, change the `businesses` table to:

```ts
  businesses: defineTable({
    userId: v.id("users"),
    name: v.string(),
    address: v.optional(v.string()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    taxId: v.optional(v.string()),
    message: v.optional(v.string()),
    archived: v.optional(v.boolean()),
    // Secret another Scaly user enters to connect to this business. Stored
    // normalised (SCLXXXXXXXX) so the index lookup is exact; formatted for
    // display. Optional only until migrations:backfillConnectCodes has run.
    connectCode: v.optional(v.string()),
    connectCodeRotatedAt: v.optional(v.string()),
  })
    .index("by_user", ["userId"])
    .index("by_connect_code", ["connectCode"]),
```

Add to the `customers` table fields (after `message`):

```ts
    // Set when this customer is another Scaly business reached via a
    // connection. The row is still an ordinary customer for invoicing.
    linkedBusinessId: v.optional(v.id("businesses")),
    connectionId: v.optional(v.id("connections")),
```

Add to the `invoices` table fields (after `note`):

```ts
    // Delivery stamp. Set by invoices.send; grants the recipient read access
    // (listReceived/getReceived) and one write (markPaidByRecipient).
    sentToUserId: v.optional(v.id("users")),
    sentToBusinessId: v.optional(v.id("businesses")),
    sentViaConnectionId: v.optional(v.id("connections")),
    sentAt: v.optional(v.string()),
```

and add the index after `.index("by_user_issueDate", ["userId", "issueDate"])`:

```ts
    // Drives the receiver's Inbox and unpaid count without scanning.
    .index("by_sent_to_user_status", ["sentToUserId", "status"]),
```

Add the new table after `businesses`:

```ts
  // One row per connected pair of businesses. "a" entered the code, "b" owns it.
  connections: defineTable({
    businessAId: v.id("businesses"),
    businessBId: v.id("businesses"),
    userAId: v.id("users"),
    userBId: v.id("users"),
    // The customer row each side received, describing the other business.
    customerForAId: v.id("customers"),
    customerForBId: v.id("customers"),
    status: v.union(v.literal("active"), v.literal("revoked")),
    revokedByUserId: v.optional(v.id("users")),
    revokedAt: v.optional(v.string()),
  })
    .index("by_user_a", ["userAId"])
    .index("by_user_b", ["userBId"])
    .index("by_business_pair", ["businessAId", "businessBId"]),
```

- [ ] **Step 2: Create the code helper**

Create `convex/lib/connectCode.ts`:

```ts
// Crockford base32: no I, L, O, U, so a code read aloud or off a photo survives.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const PREFIX = "SCL";
const BODY_LENGTH = 8;

/** A fresh code in normalised form: "SCL" + 8 alphabet chars. */
export function generateConnectCode(): string {
  const bytes = new Uint8Array(BODY_LENGTH);
  crypto.getRandomValues(bytes);
  let body = "";
  for (const b of bytes) body += ALPHABET[b % ALPHABET.length];
  return PREFIX + body;
}

/**
 * User input -> normalised form, or "" when it cannot be a code. Accepts any
 * mix of case, hyphens and spaces, and the common misreads (I/L->1, O->0).
 */
export function normalizeConnectCode(input: string): string {
  const cleaned = input
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/[IL]/g, "1")
    .replace(/O/g, "0");
  if (!cleaned.startsWith(PREFIX)) return "";
  const body = cleaned.slice(PREFIX.length);
  if (body.length !== BODY_LENGTH) return "";
  for (const ch of body) if (!ALPHABET.includes(ch)) return "";
  return cleaned;
}

/** Normalised -> "SCL-XXXX-XXXX" for display. */
export function formatConnectCode(stored: string): string {
  const body = stored.slice(PREFIX.length);
  return `${PREFIX}-${body.slice(0, 4)}-${body.slice(4)}`;
}
```

- [ ] **Step 3: Assign codes in `businesses.create`, add `regenerateCode`, format on read**

In `convex/businesses.ts` add the import:

```ts
import { generateConnectCode, formatConnectCode } from "./lib/connectCode";
```

Add this helper above `export const list`:

```ts
/** A code no other business holds. Collisions are ~1 in 10^12; retry anyway. */
async function unusedConnectCode(db: ReaderDb): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateConnectCode();
    const clash = await db
      .query("businesses")
      .withIndex("by_connect_code", (q) => q.eq("connectCode", code))
      .unique();
    if (!clash) return code;
  }
  throw new Error("Could not allocate a connect code, please retry");
}

/** Display shape: the stored code formatted, never the raw form. */
export function presentBusiness(b: Doc<"businesses">) {
  return { ...b, connectCode: b.connectCode ? formatConnectCode(b.connectCode) : null };
}
```

In `list`, replace `businesses: visible,` with `businesses: visible.map(presentBusiness),`.
In `get`, replace `return business;` with `return presentBusiness(business);`.

In `create`, change the insert to:

```ts
    const businessId = await ctx.db.insert("businesses", {
      ...fields,
      userId: user._id,
      connectCode: await unusedConnectCode(ctx.db),
    });
```

Add after `setDefault`:

```ts
/**
 * A new code. Old code stops working immediately; existing connections are
 * untouched because they reference ids, not codes.
 */
export const regenerateCode = mutation({
  args: { businessId: v.id("businesses") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const business = await ctx.db.get(args.businessId);
    if (!business || business.userId !== user._id) {
      throw new Error("Business not found or access denied");
    }
    const connectCode = await unusedConnectCode(ctx.db);
    await ctx.db.patch(args.businessId, {
      connectCode,
      connectCodeRotatedAt: new Date().toISOString(),
    });
    return { connectCode: formatConnectCode(connectCode) };
  },
});
```

- [ ] **Step 4: Add the backfill migration**

Append to `convex/migrations.ts`:

```ts
import { generateConnectCode } from "./lib/connectCode";

/**
 * Gives every business without a connect code one. Safe to re-run: rows that
 * already have a code are skipped.
 */
export const backfillConnectCodes = internalMutation({
  args: { apply: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const apply = args.apply ?? false;
    const all = await ctx.db.query("businesses").collect();
    const taken = new Set(all.map((b) => b.connectCode).filter(Boolean) as string[]);
    let assigned = 0;
    for (const b of all) {
      if (b.connectCode) continue;
      let code = generateConnectCode();
      while (taken.has(code)) code = generateConnectCode();
      taken.add(code);
      assigned += 1;
      if (apply) await ctx.db.patch(b._id, { connectCode: code });
    }
    console.log(`backfillConnectCodes (${apply ? "APPLIED" : "DRY RUN"}): ${assigned} of ${all.length} assigned`);
    return { mode: apply ? "applied" : "dry-run", scanned: all.length, assigned };
  },
});
```

(Move the `import` to the top of the file with the other imports.)

- [ ] **Step 5: Push and run the migration**

Run: `bunx convex dev --once`
Expected: `Convex functions ready!` with no schema or type errors.

Run: `bunx convex run migrations:backfillConnectCodes '{"apply":true}'`
Expected: JSON with `"mode":"applied"` and `assigned` equal to the number of businesses that lacked a code.

---

### Task 2: `connections.connect`, `listMine`, `revoke`

**Files:**
- Create: `convex/connections.ts`

**Interfaces:**
- Consumes: `normalizeConnectCode`, `resolveBusiness(db, user, businessId?)` from `businesses.ts`.
- Produces:
  - `connections.connect({ code: string, businessId?: Id<"businesses"> }) -> { connectionId, customerId, businessName, alreadyConnected: boolean }`
  - `connections.listMine() -> Array<{ connectionId, status, otherBusinessName, myBusinessName, myCustomerId, myBusinessId, otherBusinessId }>`
  - `connections.revoke({ connectionId }) -> void`
  - Exported helper `activeConnectionForCustomer(db, customer) -> Doc<"connections"> | null` used by Task 3.

- [ ] **Step 1: Create the module**

```ts
import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { requireUser } from "./lib/auth";
import { normalizeConnectCode } from "./lib/connectCode";
import { resolveBusiness } from "./businesses";
import type { Doc, Id } from "./_generated/dataModel";
import type { GenericDatabaseReader } from "convex/server";
import type { DataModel } from "./_generated/dataModel";

type ReaderDb = GenericDatabaseReader<DataModel>;

/** The active connection behind a connected customer, or null. */
export async function activeConnectionForCustomer(
  db: ReaderDb,
  customer: Doc<"customers">
): Promise<Doc<"connections"> | null> {
  if (!customer.connectionId) return null;
  const connection = await db.get(customer.connectionId);
  if (!connection || connection.status !== "active") return null;
  return connection;
}

/** The connection row for a pair, in either ordering. */
async function findPair(db: ReaderDb, a: Id<"businesses">, b: Id<"businesses">) {
  const ab = await db
    .query("connections")
    .withIndex("by_business_pair", (q) => q.eq("businessAId", a).eq("businessBId", b))
    .unique();
  if (ab) return ab;
  return await db
    .query("connections")
    .withIndex("by_business_pair", (q) => q.eq("businessAId", b).eq("businessBId", a))
    .unique();
}

/** A customer row describing `other`, owned by `ownerUserId`. */
function customerFromBusiness(ownerUserId: Id<"users">, other: Doc<"businesses">) {
  return {
    userId: ownerUserId,
    name: other.name,
    email: other.email,
    phone: other.phone,
    billingAddress: other.address,
    taxId: other.taxId,
    linkedBusinessId: other._id,
  };
}

export const connect = mutation({
  args: { code: v.string(), businessId: v.optional(v.id("businesses")) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const mine = await resolveBusiness(ctx.db, user, args.businessId);

    const code = normalizeConnectCode(args.code);
    const theirs = code
      ? await ctx.db
          .query("businesses")
          .withIndex("by_connect_code", (q) => q.eq("connectCode", code))
          .unique()
      : null;
    // Archived businesses are hidden behind the same message: don't confirm
    // they exist.
    if (!theirs || theirs.archived) {
      throw new Error("That code doesn't match any business.");
    }
    if (theirs.userId === user._id) {
      throw new Error("That's one of your own businesses.");
    }

    const existing = await findPair(ctx.db, mine._id, theirs._id);
    if (existing && existing.status === "active") {
      const myCustomerId =
        existing.userAId === user._id ? existing.customerForAId : existing.customerForBId;
      return {
        connectionId: existing._id,
        customerId: myCustomerId,
        businessName: theirs.name,
        alreadyConnected: true,
      };
    }

    // Mirror customer rows: I get one describing them, they get one describing me.
    const customerForAId = await ctx.db.insert("customers", customerFromBusiness(user._id, theirs));
    const customerForBId = await ctx.db.insert("customers", customerFromBusiness(theirs.userId, mine));

    const connectionId = await ctx.db.insert("connections", {
      businessAId: mine._id,
      businessBId: theirs._id,
      userAId: user._id,
      userBId: theirs.userId,
      customerForAId,
      customerForBId,
      status: "active",
    });
    await ctx.db.patch(customerForAId, { connectionId });
    await ctx.db.patch(customerForBId, { connectionId });

    return { connectionId, customerId: customerForAId, businessName: theirs.name, alreadyConnected: false };
  },
});

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const [asA, asB] = await Promise.all([
      ctx.db.query("connections").withIndex("by_user_a", (q) => q.eq("userAId", user._id)).collect(),
      ctx.db.query("connections").withIndex("by_user_b", (q) => q.eq("userBId", user._id)).collect(),
    ]);
    const rows = [...asA, ...asB];
    return await Promise.all(
      rows.map(async (c) => {
        const iAmA = c.userAId === user._id;
        const [mine, other] = await Promise.all([
          ctx.db.get(iAmA ? c.businessAId : c.businessBId),
          ctx.db.get(iAmA ? c.businessBId : c.businessAId),
        ]);
        return {
          connectionId: c._id,
          status: c.status,
          myBusinessId: iAmA ? c.businessAId : c.businessBId,
          myBusinessName: mine?.name ?? "",
          otherBusinessId: iAmA ? c.businessBId : c.businessAId,
          otherBusinessName: other?.name ?? "",
          myCustomerId: iAmA ? c.customerForAId : c.customerForBId,
        };
      })
    );
  },
});

export const revoke = mutation({
  args: { connectionId: v.id("connections") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const c = await ctx.db.get(args.connectionId);
    if (!c || (c.userAId !== user._id && c.userBId !== user._id)) {
      throw new Error("Connection not found or access denied");
    }
    if (c.status === "revoked") return;
    await ctx.db.patch(args.connectionId, {
      status: "revoked",
      revokedByUserId: user._id,
      revokedAt: new Date().toISOString(),
    });
  },
});
```

- [ ] **Step 2: Push**

Run: `bunx convex dev --once`
Expected: `Convex functions ready!`

---

### Task 3: Invoice send / receive functions and guards

**Files:**
- Modify: `convex/invoices.ts`

**Interfaces:**
- Consumes: `activeConnectionForCustomer` from Task 2.
- Produces:
  - `invoices.send({ invoiceId }) -> { sentAt: string, recipientBusinessName: string }`
  - `invoices.listReceived({ cursor?, limit? }) -> { invoices: Array<Doc<"invoices">>, cursor, isDone }`
  - `invoices.getReceived({ invoiceId }) -> (Doc<"invoices"> & { lineItems }) | null`
  - `invoices.receivedUnpaidCount() -> { count: number }`
  - `invoices.markPaidByRecipient({ invoiceId }) -> void`
  - `RECIPIENT_CONFIRMED_METHOD = "recipient_confirmed"`

- [ ] **Step 1: Add the import and constant**

Near the top of `convex/invoices.ts`, next to `MANUAL_ADJUSTMENT_METHOD`:

```ts
import { activeConnectionForCustomer } from "./connections";

/** Payment written by the receiving business via markPaidByRecipient. */
export const RECIPIENT_CONFIRMED_METHOD = "recipient_confirmed";
```

- [ ] **Step 2: Guard `update` and `remove`**

In `update`, directly after the `identityChanged` block (`if (!isDraft && identityChanged) { throw ... }`), add:

```ts
    // A delivered invoice cannot be re-addressed: the recipient's Inbox would
    // show an invoice that now names someone else.
    if (invoice.sentAt && args.customerId !== invoice.customerId) {
      throw new Error("This invoice has been sent to a connected business and can't be re-addressed. Void it and issue a new one.");
    }
```

In `remove`, directly after the payments check block, add:

```ts
    // The recipient holds a read grant on this row. Deleting it would leave
    // their Inbox pointing at nothing; voiding keeps the record on both sides.
    if (invoice.sentAt) {
      throw new Error(`Invoice ${invoice.invoiceNumber} was sent to a connected business. Set its status to Void instead of deleting it.`);
    }
```

- [ ] **Step 3: Add the five functions**

Append to `convex/invoices.ts`:

```ts
export const send = mutation({
  args: { invoiceId: v.id("invoices") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || invoice.userId !== user._id) {
      throw new Error("Invoice not found or access denied");
    }
    if (invoice.status === "void") {
      throw new Error("A void invoice can't be sent.");
    }
    const customer = await ctx.db.get(invoice.customerId);
    if (!customer) throw new Error("Customer not found");
    const connection = await activeConnectionForCustomer(ctx.db, customer);
    if (!connection) {
      throw new Error(`You're no longer connected to ${customer.name}.`);
    }
    const recipientBusiness = await ctx.db.get(customer.linkedBusinessId!);
    if (!recipientBusiness) throw new Error("Connected business no longer exists");

    // Idempotent: a second Send returns the original stamp.
    if (invoice.sentAt) {
      return { sentAt: invoice.sentAt, recipientBusinessName: recipientBusiness.name };
    }
    const sentAt = new Date().toISOString();
    await ctx.db.patch(args.invoiceId, {
      status: invoice.status === "draft" ? "sent" : invoice.status,
      sentToUserId: recipientBusiness.userId,
      sentToBusinessId: recipientBusiness._id,
      sentViaConnectionId: connection._id,
      sentAt,
    });
    return { sentAt, recipientBusinessName: recipientBusiness.name };
  },
});

export const listReceived = query({
  args: { cursor: v.optional(v.string()), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const result = await ctx.db
      .query("invoices")
      .withIndex("by_sent_to_user_status", (q) => q.eq("sentToUserId", user._id))
      .order("desc")
      .paginate({ cursor: args.cursor ?? null, numItems: args.limit ?? 20 });
    return { invoices: result.page, cursor: result.continueCursor, isDone: result.isDone };
  },
});

export const getReceived = query({
  args: { invoiceId: v.id("invoices") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || invoice.sentToUserId !== user._id) return null;
    const lineItems = await ctx.db
      .query("invoiceLineItems")
      .withIndex("by_invoice", (q) => q.eq("invoiceId", args.invoiceId))
      .collect();
    return { ...invoice, lineItems };
  },
});

export const receivedUnpaidCount = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    let count = 0;
    for (const status of RECEIVABLE_STATUSES) {
      const rows = await ctx.db
        .query("invoices")
        .withIndex("by_sent_to_user_status", (q) => q.eq("sentToUserId", user._id).eq("status", status))
        .collect();
      count += rows.length;
    }
    return { count };
  },
});

/**
 * The recipient records the full remaining balance as paid. The payment lands
 * on the SENDER's books (userId = invoice.userId) so their revenue reporting,
 * which is payment-derived, updates through the existing path.
 */
export const markPaidByRecipient = mutation({
  args: { invoiceId: v.id("invoices") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || invoice.sentToUserId !== user._id) {
      throw new Error("Invoice not found or access denied");
    }
    if (invoice.status === "paid") return;
    if (invoice.status !== "sent" && invoice.status !== "overdue") {
      throw new Error("Only an issued, unpaid invoice can be marked paid.");
    }
    const payments = await ctx.db
      .query("payments")
      .withIndex("by_invoice", (q) => q.eq("invoiceId", args.invoiceId))
      .collect();
    const paidTotal = payments.reduce((sum, p) => sum + p.amountCents, 0);
    const remainingCents = Math.max(invoice.totalCents - paidTotal, 0);
    const myBusiness = invoice.sentToBusinessId ? await ctx.db.get(invoice.sentToBusinessId) : null;
    if (remainingCents > 0) {
      await ctx.db.insert("payments", {
        userId: invoice.userId,
        invoiceId: args.invoiceId,
        amountCents: remainingCents,
        paidAt: new Date().toISOString(),
        method: RECIPIENT_CONFIRMED_METHOD,
        reference: `Confirmed paid by ${myBusiness?.name ?? "the recipient"}`,
      });
    }
    await ctx.db.patch(args.invoiceId, { status: "paid" });
  },
});
```

- [ ] **Step 4: Push**

Run: `bunx convex dev --once`
Expected: `Convex functions ready!`

---

### Task 4: API routes

**Files:**
- Create: `apps/api/src/routes/connections.ts`
- Modify: `apps/api/src/routes/businesses.ts`
- Modify: `apps/api/src/routes/invoices.ts`
- Modify: `apps/api/src/index.ts`

**Interfaces:**
- Produces HTTP:
  - `POST /api/connections {code, businessId?}` → `{ connectionId, customerId, businessName, alreadyConnected }`
  - `GET /api/connections` → `{ connections: [...] }`
  - `DELETE /api/connections/:id` → `{ message }`
  - `POST /api/businesses/:id/code/regenerate` → `{ connectCode }`
  - `POST /api/invoices/:id/send` → `{ sentAt, recipientBusinessName }`
  - `GET /api/invoices/inbox?cursor&limit` → `{ invoices (with statusLabel/statusClass), cursor, isDone }`
  - `GET /api/invoices/inbox/count` → `{ count }`
  - `GET /api/invoices/inbox/:id` → `{ invoice }` (with status meta) or 404
  - `POST /api/invoices/inbox/:id/paid` → `{ message }`

- [ ] **Step 1: Create `connections.ts` with a per-user rate limit**

```ts
import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../middleware/errorHandler";
import { UserRequest } from "../middleware/validateUserContext";
import { api } from "../../../../convex/_generated/api";

const router = Router();

// Codes are the only secret in this flow, so guessing is throttled per user.
const WINDOW_MS = 60_000;
const MAX_ATTEMPTS = 10;
const attempts = new Map<string, number[]>();

function tooManyAttempts(userId: string): boolean {
  const now = Date.now();
  const recent = (attempts.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  attempts.set(userId, recent);
  return recent.length > MAX_ATTEMPTS;
}

const connectSchema = z.object({
  code: z.string().min(1).max(40),
  businessId: z.string().optional(),
});

router.post("/", async (req: UserRequest, res, next) => {
  try {
    if (tooManyAttempts(req.clerkUserId!)) {
      throw new ApiError(429, "Too many attempts. Try again in a minute.");
    }
    const data = connectSchema.parse(req.body);
    const result = await req.convex!.mutation(api.connections.connect, {
      code: data.code,
      businessId: data.businessId as any,
    });
    res.status(result.alreadyConnected ? 200 : 201).json(result);
  } catch (error) {
    if (error instanceof z.ZodError) next(new ApiError(400, "Validation error", error.errors));
    else next(error);
  }
});

router.get("/", async (req: UserRequest, res, next) => {
  try {
    const connections = await req.convex!.query(api.connections.listMine, {});
    res.json({ connections });
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req: UserRequest, res, next) => {
  try {
    await req.convex!.mutation(api.connections.revoke, { connectionId: req.params.id as any });
    res.json({ message: "Disconnected" });
  } catch (error) {
    next(error);
  }
});

export { router as connectionsRouter };
```

- [ ] **Step 2: Mount it**

In `apps/api/src/index.ts`, add the import next to the other routers:

```ts
import { connectionsRouter } from "./routes/connections";
```

and after the `/api/businesses` line:

```ts
app.use("/api/connections", validateUserContext, connectionsRouter);
```

- [ ] **Step 3: Regenerate-code route**

In `apps/api/src/routes/businesses.ts`, add before `router.post("/:id/archive"`:

```ts
router.post("/:id/code/regenerate", async (req: UserRequest, res, next) => {
  try {
    const result = await req.convex!.mutation(api.businesses.regenerateCode, {
      businessId: req.params.id as any,
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});
```

- [ ] **Step 4: Inbox and send routes**

In `apps/api/src/routes/invoices.ts`, insert the following **immediately before** `// Get invoice by ID` (so `/inbox` is matched before `/:id`):

```ts
// Inbox: invoices other businesses sent to me. Registered before /:id on purpose.
router.get("/inbox", async (req: UserRequest, res, next) => {
  try {
    const { cursor, limit } = req.query;
    const parsedLimit = limit ? Number(limit) : undefined;
    const rawCursor = typeof cursor === "string" ? cursor : undefined;
    const sanitizedCursor = rawCursor && rawCursor !== "undefined" && rawCursor !== "null" ? rawCursor : undefined;
    const result = await req.convex!.query(api.invoices.listReceived, {
      cursor: sanitizedCursor,
      limit: Number.isFinite(parsedLimit) ? parsedLimit : undefined,
    });
    res.json({ ...result, invoices: (result.invoices || []).map(withStatusMeta) });
  } catch (error) {
    next(error);
  }
});

router.get("/inbox/count", async (req: UserRequest, res, next) => {
  try {
    res.json(await req.convex!.query(api.invoices.receivedUnpaidCount, {}));
  } catch (error) {
    next(error);
  }
});

router.get("/inbox/:id", async (req: UserRequest, res, next) => {
  try {
    const invoice = await req.convex!.query(api.invoices.getReceived, { invoiceId: req.params.id as any });
    if (!invoice) throw new ApiError(404, "Invoice not found");
    res.json({ invoice: withStatusMeta(invoice) });
  } catch (error) {
    next(error);
  }
});

router.post("/inbox/:id/paid", async (req: UserRequest, res, next) => {
  try {
    await req.convex!.mutation(api.invoices.markPaidByRecipient, { invoiceId: req.params.id as any });
    res.json({ message: "Invoice marked paid" });
  } catch (error) {
    next(error);
  }
});
```

Insert before `// Delete invoice`:

```ts
// Deliver to the connected business behind this invoice's customer.
router.post("/:id/send", async (req: UserRequest, res, next) => {
  try {
    const result = await req.convex!.mutation(api.invoices.send, { invoiceId: req.params.id as any });
    res.json(result);
  } catch (error) {
    next(error);
  }
});
```

- [ ] **Step 5: Typecheck the API**

Run: `cd apps/api && npx tsc --noEmit`
Expected: no output (clean).

---

### Task 5: Web API client + Business code chip

**Files:**
- Modify: `apps/web/src/lib/api.ts`
- Modify: `apps/web/src/BusinessProfile.tsx`
- Modify: `apps/web/src/styles.css`

**Interfaces:**
- Produces in `api.ts`:
  - `connectionsApi.connect(code, businessId?)`, `connectionsApi.list()`, `connectionsApi.revoke(id)`
  - `businessesApi.regenerateCode(id) -> { connectCode }`
  - `invoicesApi.send(id) -> { sentAt, recipientBusinessName }`, `invoicesApi.inbox(params)`, `invoicesApi.inboxCount()`, `invoicesApi.getReceived(id)`, `invoicesApi.markReceivedPaid(id)`

- [ ] **Step 1: Extend the client**

In `apps/web/src/lib/api.ts`, inside `businessesApi` add:

```ts
  regenerateCode: (id: string) =>
    apiRequest<{ connectCode: string }>(`/api/businesses/${id}/code/regenerate`, { method: "POST" }),
```

Inside `invoicesApi` add:

```ts
  send: (id: string) =>
    apiRequest<{ sentAt: string; recipientBusinessName: string }>(`/api/invoices/${id}/send`, { method: "POST" }),
  inbox: (params?: { cursor?: string | null; limit?: number }) => {
    const query = createQueryString(params as Record<string, string | number | null | undefined>);
    return apiRequest<{ invoices: any[]; cursor?: string; isDone: boolean }>(`/api/invoices/inbox${query}`);
  },
  inboxCount: () => apiRequest<{ count: number }>("/api/invoices/inbox/count"),
  getReceived: (id: string) => apiRequest<{ invoice: any }>(`/api/invoices/inbox/${id}`),
  markReceivedPaid: (id: string) =>
    apiRequest(`/api/invoices/inbox/${id}/paid`, { method: "POST" }),
```

After `paymentsApi` add:

```ts
// Connections between businesses (share a code, invoice each other in-app).
export const connectionsApi = {
  connect: (code: string, businessId?: string) =>
    apiRequest<{ connectionId: string; customerId: string; businessName: string; alreadyConnected: boolean }>(
      "/api/connections",
      { method: "POST", body: JSON.stringify({ code, businessId }) }
    ),
  list: () =>
    apiRequest<{
      connections: Array<{
        connectionId: string;
        status: "active" | "revoked";
        myBusinessId: string;
        myBusinessName: string;
        otherBusinessId: string;
        otherBusinessName: string;
        myCustomerId: string;
      }>;
    }>("/api/connections"),
  revoke: (id: string) => apiRequest(`/api/connections/${id}`, { method: "DELETE" }),
};
```

- [ ] **Step 2: Code chip on the Business table**

In `apps/web/src/BusinessProfile.tsx`:

Add a column header after `<TableHead>Tax ID</TableHead>`:

```tsx
              <TableHead>Connect code</TableHead>
```

Add a cell after the Tax ID cell:

```tsx
                  <TableCell>
                    {row.connectCode ? (
                      <div className="code-chip-row">
                        <code className="code-chip">{row.connectCode}</code>
                        <Button variant="ghost" size="sm" onClick={() => copyCode(row.connectCode!)}>Copy</Button>
                        <Button variant="ghost" size="sm" onClick={() => handleRegenerate(row)}>Regenerate</Button>
                      </div>
                    ) : "-"}
                  </TableCell>
```

Update the empty-state `colSpan={5}` to `colSpan={6}`.

Add the two handlers inside the component, after `handleArchive`:

```tsx
  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      updateToast(showLoading({ title: "Code copied" }), {
        variant: "success",
        title: "Code copied",
        message: "Share it with a business that uses Scaly.",
        duration: 2500,
      });
    } catch {
      updateToast(showLoading({ title: "Copy failed" }), {
        variant: "error",
        title: "Couldn't copy",
        message: `Your code is ${code}`,
        duration: 5000,
      });
    }
  };

  const handleRegenerate = async (row: Row) => {
    const confirmed = await showConfirm({
      title: "Regenerate code?",
      message: `Anyone holding the old code for ${row.name} can no longer connect. Existing connections stay.`,
      confirmLabel: "Regenerate",
      variant: "warning",
    });
    if (!confirmed) return;
    const toastId = showLoading({ title: "Regenerating code" });
    try {
      const { connectCode } = await businessesApi.regenerateCode(row._id);
      setBusinesses((prev) => prev.map((b) => (b._id === row._id ? { ...b, connectCode } : b)));
      updateToast(toastId, { variant: "success", title: "New code ready", message: connectCode, duration: 4000 });
    } catch (err: any) {
      updateToast(toastId, { variant: "error", title: "Couldn't regenerate", message: err?.message || "Try again.", duration: 5000 });
    }
  };
```

Change the `Row` type to `type Row = Business & { _id: string; connectCode?: string | null };`.

Change the lede paragraph text for the non-empty case to:

```tsx
            : "Share a business's connect code and other Scaly users can send you invoices directly."}
```

- [ ] **Step 3: Styles**

Append to `apps/web/src/styles.css`:

```css
/* Connect code chip (Business table) */
.code-chip-row { display: inline-flex; align-items: center; gap: 0.25rem; }
.code-chip {
  font-family: var(--font-mono);
  font-size: 0.78rem;
  letter-spacing: 0.06em;
  padding: 0.25rem 0.55rem;
  border-radius: 8px;
  background: var(--bg-info);
  color: var(--text-info);
  border: 1px solid rgba(26, 47, 184, 0.18);
}
```

- [ ] **Step 4: Typecheck**

Run: `cd apps/web && npx tsc -b --noEmit`
Expected: clean.

---

### Task 6: Connect modal, Connected badge, Disconnect

**Files:**
- Create: `apps/web/src/ConnectModal.tsx`
- Modify: `apps/web/src/Customers.tsx`

**Interfaces:**
- Consumes: `connectionsApi`, `businessesApi.list`.
- Produces: `<ConnectModal onClose onConnected(result) />`.

- [ ] **Step 1: Create the modal**

```tsx
import { useEffect, useState } from "react";
import { connectionsApi, businessesApi } from "./lib/api";

interface ConnectModalProps {
  onClose: () => void;
  onConnected: (result: { customerId: string; businessName: string; alreadyConnected: boolean }) => void;
}

/** Enter another business's code; pick which of yours is connecting. */
export function ConnectModal({ onClose, onConnected }: ConnectModalProps) {
  const [code, setCode] = useState("");
  const [businesses, setBusinesses] = useState<Array<{ _id: string; name: string }>>([]);
  const [businessId, setBusinessId] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    businessesApi.list().then((res) => {
      setBusinesses(res.businesses || []);
      if (res.defaultBusinessId) setBusinessId(res.defaultBusinessId);
      else if (res.businesses?.[0]) setBusinessId(res.businesses[0]._id);
    }).catch(() => {});
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await connectionsApi.connect(code, businesses.length > 1 ? businessId : undefined);
      onConnected(result);
    } catch (err: any) {
      setError(err?.message || "Couldn't connect. Check the code and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="card modal-card" style={{ width: "min(460px, 100%)" }}>
        <span className="eyebrow">Connect</span>
        <h2 style={{ margin: "0.2rem 0 0.5rem" }}>Connect with a code</h2>
        <p className="settings-help" style={{ marginBottom: "1.25rem" }}>
          Paste the connect code from another business that uses Scaly. You'll be able to send each other invoices right away.
        </p>
        <form onSubmit={submit}>
          <div style={{ marginBottom: "1rem" }}>
            <label className="field-label" htmlFor="connect-code">Their code</label>
            <input
              id="connect-code"
              className="field-input mono"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="SCL-XXXX-XXXX"
              autoFocus
              autoComplete="off"
              spellCheck={false}
            />
            {error && <span className="field-error">{error}</span>}
          </div>
          {businesses.length > 1 && (
            <div style={{ marginBottom: "1rem" }}>
              <label className="field-label" htmlFor="connect-business">Connect as</label>
              <select id="connect-business" className="field-input" value={businessId} onChange={(e) => setBusinessId(e.target.value)}>
                {businesses.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
              </select>
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem", marginTop: "1.25rem" }}>
            <button type="button" className="ghostButton" onClick={onClose}>Cancel</button>
            <button type="submit" className="primaryButton" disabled={loading || code.trim().length < 8}>
              {loading ? "Connecting..." : "Connect"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Wire it into Customers**

In `apps/web/src/Customers.tsx`:

Imports:
```tsx
import { ConnectModal } from "./ConnectModal";
import { connectionsApi } from "./lib/api";
import { Badge } from "@/components/ui/badge";
```

State (with the others):
```tsx
  const [showConnect, setShowConnect] = useState(false);
  const [connections, setConnections] = useState<Awaited<ReturnType<typeof connectionsApi.list>>["connections"]>([]);
```

Load connections alongside customers — add inside `loadCustomers` after `setCustomers(...)`:
```tsx
      const conn = await connectionsApi.list();
      setConnections(conn.connections || []);
```

Helper inside the component:
```tsx
  const connectionFor = (customer: any) =>
    connections.find((c) => c.myCustomerId === customer._id);

  const handleDisconnect = async (customer: any) => {
    const conn = connectionFor(customer);
    if (!conn) return;
    const confirmed = await showConfirm({
      title: `Disconnect from ${conn.otherBusinessName}?`,
      message: "Neither side can send new invoices. Invoices already sent stay visible to both.",
      confirmLabel: "Disconnect",
      variant: "warning",
    });
    if (!confirmed) return;
    const toastId = showLoading({ title: "Disconnecting" });
    try {
      await connectionsApi.revoke(conn.connectionId);
      await loadCustomers(searchTerm);
      updateToast(toastId, { variant: "success", title: "Disconnected", message: `${conn.otherBusinessName} can no longer send you invoices.`, duration: 3000 });
    } catch (err: any) {
      updateToast(toastId, { variant: "error", title: "Couldn't disconnect", message: err?.message || "Try again.", duration: 5000 });
    }
  };
```

Header actions — replace the single `Add Customer` button block with:
```tsx
        {tab === "customers" && (
          <div className="header-actions">
            <button type="button" className="secondaryButton" onClick={() => setShowConnect(true)}>
              Connect with code
            </button>
            <Button onClick={() => setShowAddModal(true)}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              Add Customer
            </Button>
          </div>
        )}
```

Name cell — replace `<TableCell className="font-medium">{customer.name}</TableCell>` with:
```tsx
                  <TableCell className="font-medium">
                    {customer.name}
                    {connectionFor(customer)?.status === "active" && <Badge className="ml-2" variant="info">Connected</Badge>}
                    {connectionFor(customer)?.status === "revoked" && <Badge className="ml-2" variant="muted">Disconnected</Badge>}
                  </TableCell>
```

Actions cell — before the Delete button add:
```tsx
                    {connectionFor(customer)?.status === "active" && (
                      <Button variant="ghost" size="sm" className="mr-2" onClick={() => handleDisconnect(customer)}>
                        Disconnect
                      </Button>
                    )}
```

Render the modal next to `AddCustomerModal`:
```tsx
      {showConnect && (
        <ConnectModal
          onClose={() => setShowConnect(false)}
          onConnected={(result) => {
            setShowConnect(false);
            loadCustomers(searchTerm);
            updateToast(showLoading({ title: "Connecting" }), {
              variant: "success",
              title: result.alreadyConnected ? `Already connected to ${result.businessName}` : `Connected to ${result.businessName}`,
              message: "They're in your customers now. Invoice them and press Send.",
              duration: 4000,
            });
          }}
        />
      )}
```

- [ ] **Step 3: Typecheck**

Run: `cd apps/web && npx tsc -b --noEmit`
Expected: clean.

---

### Task 7: Send button and receiver mode in `ViewInvoice`

**Files:**
- Modify: `apps/web/src/ViewInvoice.tsx`

**Interfaces:**
- Produces prop `mode?: "owner" | "received"` (default `"owner"`). In `received` mode the component loads via `invoicesApi.getReceived`, hides edit/delete/status, shows Download PDF and Mark as paid.
- Owner mode: if the invoice's customer is connected (looked up via `connectionsApi.list()` matching `customerId`), shows Send / sent line.

- [ ] **Step 1: Props and data loading**

Change the props interface to add:
```tsx
  mode?: "owner" | "received";
```
and the destructure to include `mode = "owner"`.

Add imports: `import { connectionsApi } from "./lib/api";` (extend the existing import) and state:
```tsx
  const [connection, setConnection] = useState<{ connectionId: string; otherBusinessName: string; status: string } | null>(null);
  const [sending, setSending] = useState(false);
```

Replace `loadInvoice` with:
```tsx
  const loadInvoice = async () => {
    try {
      setLoading(true);
      const res = mode === "received"
        ? await invoicesApi.getReceived(invoiceId)
        : await invoicesApi.get(invoiceId);
      setInvoice(res.invoice);
      if (mode === "owner" && res.invoice?.customerId) {
        const conn = await connectionsApi.list();
        const match = conn.connections.find((c) => c.myCustomerId === res.invoice.customerId) || null;
        setConnection(match ? { connectionId: match.connectionId, otherBusinessName: match.otherBusinessName, status: match.status } : null);
      }
    } catch (err) {
      console.error("Failed to load invoice", err);
    } finally {
      setLoading(false);
    }
  };
```

- [ ] **Step 2: Handlers**

Add after `handleStatusChange`:
```tsx
  const handleSend = async () => {
    if (!connection) return;
    const toastId = showLoading({ title: "Sending", message: `Delivering to ${connection.otherBusinessName}...` });
    try {
      setSending(true);
      const result = await invoicesApi.send(invoiceId);
      setInvoice((prev: any) => prev ? { ...prev, sentAt: result.sentAt, status: prev.status === "draft" ? "sent" : prev.status } : prev);
      onStatusChange?.("sent");
      updateToast(toastId, { variant: "success", title: "Sent", message: `${connection.otherBusinessName} will see it in their Inbox.`, duration: 3500, persist: false });
    } catch (err: any) {
      updateToast(toastId, { variant: "error", title: "Couldn't send", message: err?.message || "Try again.", duration: 5000, persist: false });
    } finally {
      setSending(false);
    }
  };

  const handleMarkReceivedPaid = async () => {
    const ok = await showConfirm({
      title: "Mark as paid?",
      message: `This records the full balance as paid on ${invoice?.fromName || "the sender"}'s invoice too.`,
      confirmLabel: "Mark paid",
      variant: "info",
    });
    if (!ok) return;
    const toastId = showLoading({ title: "Recording payment" });
    try {
      await invoicesApi.markReceivedPaid(invoiceId);
      setInvoice((prev: any) => prev ? { ...prev, status: "paid" } : prev);
      onStatusChange?.("paid");
      updateToast(toastId, { variant: "success", title: "Marked paid", message: "Both sides now show this invoice as paid.", duration: 3500, persist: false });
    } catch (err: any) {
      updateToast(toastId, { variant: "error", title: "Couldn't mark paid", message: err?.message || "Try again.", duration: 5000, persist: false });
    }
  };
```

- [ ] **Step 3: Header actions**

Replace the `<div className="header-actions">…</div>` block with:
```tsx
        <div className="header-actions">
          {mode === "received" ? (
            <>
              {(invoice.status === "sent" || invoice.status === "overdue") && (
                <button onClick={handleMarkReceivedPaid} className="secondaryButton">Mark as paid</button>
              )}
            </>
          ) : (
            <>
              {!readOnly && (
                <>
                  {connection?.status === "active" && invoice.status !== "void" && (
                    invoice.sentAt ? (
                      <span className="sent-line mono">Sent to {connection.otherBusinessName} · {new Date(invoice.sentAt).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" })}</span>
                    ) : (
                      <button onClick={handleSend} className="primaryButton" disabled={sending}>
                        {sending ? "Sending..." : `Send to ${connection.otherBusinessName}`}
                      </button>
                    )
                  )}
                  <div className="status-selector">
                    <span>Status</span>
                    <select
                      value={mapStatusToUi(invoice.status)}
                      onChange={(event) => handleStatusChange(event.target.value as InvoiceStatus)}
                    >
                      {statusOptions.map(option => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                  </div>
                  {!invoice.sentAt && (
                    <button onClick={handleDelete} className="secondaryButton" style={{ color: "var(--text-error)", borderColor: "var(--border-error)" }}>
                      Delete
                    </button>
                  )}
                  {onEdit && (
                    <button onClick={() => onEdit(invoiceId)} className="secondaryButton">
                      Edit
                    </button>
                  )}
                </>
              )}
            </>
          )}
          <button onClick={handleDownload} className="primaryButton" style={{ padding: '0.6rem 1rem' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '0.5rem' }}>
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            PDF
          </button>
          {isSidePanel && (
            <button onClick={onBack} className="icon-button" style={{ marginLeft: '0.5rem' }}>
              ✕
            </button>
          )}
        </div>
```

In received mode, the side-panel title should show the sender: change the eyebrow block to:
```tsx
           <div>
             <span className="eyebrow">{mode === "received" ? `From ${invoice.fromName || "a connected business"}` : "Invoice"}</span>
             <h2 style={{ fontSize: '1.25rem', margin: '0.15rem 0 0', color: 'var(--text-main)' }} className="mono">{invoice.invoiceNumber}</h2>
           </div>
```

Append to `styles.css`:
```css
.sent-line { font-size: 0.75rem; color: var(--text-success); padding: 0.45rem 0.7rem; border-radius: 999px; background: var(--bg-success); }
```

- [ ] **Step 4: Typecheck**

Run: `cd apps/web && npx tsc -b --noEmit`
Expected: clean.

---

### Task 8: Inbox page, sidebar item with count, App wiring

**Files:**
- Create: `apps/web/src/Inbox.tsx`
- Modify: `apps/web/src/components/Sidebar.tsx`
- Modify: `apps/web/src/App.tsx`
- Modify: `apps/web/src/styles.css`

**Interfaces:**
- `Sidebar` gains prop `inboxCount?: number`.
- `App` view union gains `"inbox"`; `App` fetches `invoicesApi.inboxCount()` in `loadData` and after any status change, and passes it to `Sidebar`.

- [ ] **Step 1: Create `Inbox.tsx`** (mirrors `InvoiceHistory.tsx`)

```tsx
import { useEffect, useState } from "react";
import { invoicesApi } from "./lib/api";
import { Loader } from "./components/Loader";
import { ViewInvoice } from "./ViewInvoice";
import { EmptyState } from "./components/EmptyState";

export function Inbox({ onChanged }: { onChanged?: () => void }) {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pageCursors, setPageCursors] = useState<Array<string | null>>([null]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
  const [isDone, setIsDone] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const pageSize = 20;

  useEffect(() => { loadPage(null); }, []);

  const loadPage = async (cursor: string | null) => {
    try {
      setLoading(true);
      const res = await invoicesApi.inbox({ cursor: cursor ?? undefined, limit: pageSize });
      setInvoices(res.invoices || []);
      setNextCursor(res.cursor);
      setIsDone(res.isDone);
    } catch (err: any) {
      setError(err.message || "Failed to load your inbox");
    } finally {
      setLoading(false);
    }
  };

  const fmtCurrency = (cents: number, currency: string) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);

  const unpaid = invoices.filter((i) => i.status === "sent" || i.status === "overdue").length;

  if (loading) return <Loader label="Loading inbox..." />;
  if (error) return <div style={{ padding: "2rem", color: "var(--text-error)" }}>Error: {error}</div>;

  const table = (
    <table className="table">
      <thead>
        <tr>
          <th>From</th>
          <th>Invoice</th>
          <th>Issued</th>
          <th>Due</th>
          <th>Amount</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {invoices.map((invoice) => (
          <tr key={invoice._id} onClick={() => setSelectedId(invoice._id)} style={{ cursor: "pointer" }}>
            <td style={{ fontWeight: 500 }}>{invoice.fromName || "Unknown"}</td>
            <td className="td-num">{invoice.invoiceNumber}</td>
            <td className="td-num" style={{ color: "var(--text-secondary)" }}>{invoice.issueDate || "-"}</td>
            <td className="td-num" style={{ color: "var(--text-secondary)" }}>{invoice.dueDate || "-"}</td>
            <td className="td-num" style={{ fontWeight: 500 }}>{fmtCurrency(invoice.totalCents, invoice.currency)}</td>
            <td><span className={`status-pill ${invoice.statusClass}`}>{invoice.statusLabel}</span></td>
          </tr>
        ))}
        {invoices.length === 0 && (
          <tr>
            <td colSpan={6} style={{ padding: 0 }}>
              <EmptyState
                icon="ticket"
                title="Nothing received yet"
                body="Share your business's connect code. Invoices other Scaly businesses send you will land here."
              />
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );

  return (
    <div className="page page-padded page-content">
      <header className="header">
        <div>
          <p className="header-subtitle">Received · {unpaid} unpaid</p>
          <h1 className="header-title">Inbox</h1>
          <p className="header-lede">Invoices other businesses have sent you.</p>
        </div>
        <div className="header-actions">
          <button className="secondaryButton" onClick={() => { const i = currentIndex - 1; setCurrentIndex(i); loadPage(pageCursors[i] ?? null); }} disabled={currentIndex === 0}>Prev</button>
          <span className="text-muted text-sm mono">Page {currentIndex + 1}</span>
          <button className="secondaryButton" onClick={() => { if (!nextCursor) return; setPageCursors((p) => [...p, nextCursor]); setCurrentIndex(currentIndex + 1); loadPage(nextCursor); }} disabled={isDone || !nextCursor}>Next</button>
        </div>
      </header>

      {selectedId ? (
        <div className="split-view">
          <div className="split-panel" style={{ width: "450px" }}>
            <div className="card" style={{ overflow: "hidden", height: "100%" }}>
              <div className="table-container" style={{ height: "100%", overflow: "auto" }}>{table}</div>
            </div>
          </div>
          <div className="split-panel" style={{ flex: 1 }}>
            <ViewInvoice
              invoiceId={selectedId}
              mode="received"
              isSidePanel
              readOnly
              onBack={() => setSelectedId(null)}
              onStatusChange={() => { loadPage(pageCursors[currentIndex] ?? null); onChanged?.(); }}
            />
          </div>
        </div>
      ) : (
        <div className="card" style={{ overflow: "hidden" }}>
          <div className="table-container">{table}</div>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Sidebar item + count**

In `Sidebar.tsx`: add `inboxCount?: number;` to `SidebarProps` and destructure `inboxCount = 0`. Insert this item into `menuItems` after the `list` item:

```tsx
    {
      id: 'inbox',
      label: 'Inbox',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" {...stroke}>
          <path d="M22 12h-6l-2 3h-4l-2-3H2" />
          <path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
        </svg>
      ),
    },
```

In the nav render, after `{!isCollapsed && <span className="nav-label">{item.label}</span>}` add:
```tsx
            {item.id === 'inbox' && inboxCount > 0 && (
              <span className="nav-count" aria-label={`${inboxCount} unpaid`}>{inboxCount}</span>
            )}
```

Append to `styles.css`:
```css
.nav-count {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 0.66rem;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  display: inline-grid;
  place-items: center;
  background: var(--terracotta);
  color: #fff;
}
.nav-item.active .nav-count { background: var(--ink); color: var(--cream); }
.sidebar.collapsed .nav-count { position: absolute; top: 4px; right: 4px; margin: 0; }
```

- [ ] **Step 3: App wiring**

In `App.tsx`:
- Import: `import { Inbox } from "./Inbox";`
- View union: add `| "inbox"`.
- State: `const [inboxCount, setInboxCount] = useState(0);`
- Add a helper near `loadData`:
```tsx
  const refreshInboxCount = async () => {
    try {
      const res = await invoicesApi.inboxCount();
      setInboxCount(res.count);
    } catch {
      // Count is decoration; never block the dashboard on it.
    }
  };
```
- Call `refreshInboxCount()` at the end of `loadData`'s try block (after `setUserName`).
- In `renderContent`, after the `history` branch:
```tsx
    if (view === "inbox") {
      return <Inbox onChanged={() => { refreshInboxCount(); loadData(); }} />;
    }
```
- Pass the count: `<Sidebar currentView={view} inboxCount={inboxCount} onChangeView={...} />`.

- [ ] **Step 4: Typecheck**

Run: `cd apps/web && npx tsc -b --noEmit`
Expected: clean.

---

### Task 9: End-to-end acceptance run

**Files:**
- Create (throwaway, `/tmp`): `e2e-connections.mjs`

**Setup:** web on 5173 with `VITE_API_URL=http://localhost:3011`, API on 3011. Two Clerk dev users A and B created via Backend API (`POST /v1/users` with `+clerk_test` emails), each signed in with a `POST /v1/sign_in_tokens` ticket via `window.Clerk.client.signIn.create({ strategy: "ticket", ticket })`. Use two browser contexts.

- [ ] **Step 1: Script**

The script must assert, in order, printing `PASS <n>` / `FAIL <n>`:

1. A: Customers → Business → Add Business "Alpha Studio" → row shows a `SCL-` code; read it from `.code-chip`.
2. B: Customers → Business → Add Business "Beta Works". Then Customers → **Connect with code** → paste A's code → Connect → toast contains "Connected to Alpha Studio"; table shows "Alpha Studio" with a **Connected** badge.
3. B: Connect again with the same code → toast contains "Already connected"; still one row.
4. A: Connect with A's own code → inline error "That's one of your own businesses."
5. B: New invoice → customer Alpha Studio, one line item 100 @ 1.00 → Create → View → **Send to Alpha Studio** → sent line appears.
6. A: sidebar Inbox count is `1`; Inbox lists INV from "Beta Works"; open it; PDF button present; click **Mark as paid** → confirm → status pill reads Paid.
7. B: Dashboard "Paid this month" shows `$100.00`; History shows the invoice as Paid.
8. A: Customers → Disconnect Alpha↔Beta → confirm. B: opening the sent invoice still loads; creating a new invoice to Alpha Studio and pressing Send → error toast "You're no longer connected".
9. A: Business → Regenerate → confirm → code changed; B connecting with the OLD code → "That code doesn't match any business."; with the NEW code → connected.

- [ ] **Step 2: Run it**

Run: `node /tmp/e2e-connections.mjs`
Expected: nine `PASS` lines, `ERR: []` for console errors.

- [ ] **Step 3: Clean up**

Kill the servers on 5173/3011, delete `/tmp/e2e-connections.mjs`, and report the two test user ids so the user can delete them from Clerk.

---

## Self-review

- **Spec coverage:** codes (T1), connect/mirror customers/idempotent/own-code/archived (T2), send/idempotent/void refusal/revoked refusal (T3), receiver reads + mark paid on sender's books (T3), guards on update/remove (T3), rate limit (T4), Business chip + Copy/Regenerate (T5), Connect modal + badges + Disconnect (T6), Send button + sent line + receiver mode (T7), Inbox + sidebar count (T8), e2e list (T9). Create-invoice success screen "Send to X" from the spec is **deliberately dropped**: the View screen one click later has the same button, and the success screen has no connection data loaded — noted as a YAGNI cut.
- **Type consistency:** `connectionsApi.list()` rows use `myCustomerId`/`otherBusinessName`/`connectionId`/`status` in T5, T6, T7. `invoicesApi.send/inbox/inboxCount/getReceived/markReceivedPaid` names match T4 routes. `ViewInvoice` prop is `mode`. `Sidebar` prop is `inboxCount`.
- **Placeholders:** none.
