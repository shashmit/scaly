# Invoice Templates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a user pick one of six invoice templates per invoice, with a default in Settings, and produce the PDF from the same React template that renders on screen.

**Architecture:** A shared template-id module in `convex/lib` is the single source of truth for the six ids and the freeze and fallback rules; schema, Convex mutations and API zod schemas all read from it. On the web, a pure view-model builder turns either a draft form or a saved invoice into one plain object, six pure template components render that object, a registry maps ids to components, and the PDF is produced by mounting the chosen template off screen, capturing it with html2canvas and slicing the canvas into A4 pages at row boundaries.

**Tech Stack:** Convex, Express + zod (API), React 18 + react-hook-form + zod (web), jsPDF + html2canvas (PDF), bun test.

**Spec:** `docs/superpowers/specs/2026-09-03-invoice-templates-design.md`

## Global Constraints

- Template ids, exactly and in this order: `classic`, `modern`, `minimal`, `bold`, `ledger`, `editorial`.
- Absent or unknown template id renders `classic`. Presentation code never throws on a bad id.
- `template` on an invoice may change only while `status === "draft"`. Omitting it on update leaves it unchanged.
- Recurring template resolution order: schedule `template`, then owner `defaultInvoiceTemplate`, then `classic`. The resolved value is written onto the generated invoice.
- Templates are pure functions of the view model: no hooks, no fetching, no app theme CSS variables. Colors are fixed hex values from this palette: ink `#12173f`, muted `#61657f`, faint `#8b8ea3`, rule `#e3ddd1`, strong rule `#b8b0a0`, paper `#fffdf8`, cream `#f6e4be`, terracotta `#d4581c`, forest `#1b5233`.
- Fonts: only Inter, Fraunces and JetBrains Mono, which `apps/web/index.html` already loads.
- Template root element carries `invoice-tpl invoice-tpl--<id>`. Every line-item row carries `invoice-tpl__row`.
- PDF page: A4, rendered at 794 CSS px wide, html2canvas scale 2, JPEG pages.
- `generateInvoicePDF(invoice, business?)` keeps its signature. Its three callers stay.
- Web tests are `*.test.js` under `apps/web/src`, run with `bun test` from `apps/web`. Convex helper tests are `*.test.ts` under `convex/lib`, run with `bun test convex/lib` from the repo root.
- All work happens on branch `feat/invoice-templates`. The working tree already has many unrelated uncommitted changes; every commit in this plan must `git add` only the files it names, never `git add -A` or `git add .`.

---

## File structure

| File | Responsibility |
|---|---|
| `convex/lib/invoiceTemplate.ts` (new) | The six ids, the Convex validator, `resolveTemplateId`, `templateChangeAllowed`, `pickRecurringTemplate`. Shared by Convex functions and the API. |
| `convex/lib/invoiceTemplate.test.ts` (new) | Tests for those pure helpers. |
| `convex/schema.ts` | `template` on invoices and recurringInvoices, `defaultInvoiceTemplate` on users. |
| `convex/invoices.ts` | Accept and store `template`; freeze rule on update. |
| `convex/recurring.ts` | Accept and pin `template`; copy resolved template onto generated invoices. |
| `convex/users.ts` | Accept `defaultInvoiceTemplate`. |
| `apps/api/src/routes/invoices.ts`, `recurring.ts`, `users.ts` | zod enum built from the shared id list. |
| `apps/web/src/lib/invoiceView.ts` (new) | `buildInvoiceView` and the `InvoiceView` type. |
| `apps/web/src/lib/invoiceView.test.js` (new) | View-model tests. |
| `apps/web/src/templates/index.ts` (new) | Registry, `resolveTemplate`, `INVOICE_TEMPLATE_IDS`. |
| `apps/web/src/templates/index.test.js` (new) | Registry tests. |
| `apps/web/src/templates/ClassicTemplate.tsx` … `EditorialTemplate.tsx` (new, six files) | One pure component each. |
| `apps/web/src/templates/invoice-templates.css` (new) | Palette variables on `.invoice-tpl`, plus one namespace per new template. |
| `apps/web/src/templates/sample.ts` (new) | Static sample view for picker thumbnails. |
| `apps/web/src/components/TemplatePicker.tsx` (new) | Thumbnail radio group. |
| `apps/web/src/InvoicePreview.tsx` | Thin shell: build view, resolve template, render. |
| `apps/web/src/lib/pdf.ts` | Off-screen render, capture, paginate, save. Exports `sliceIntoPages`. |
| `apps/web/src/lib/pdf.test.js` (new) | Slicer tests. |
| `apps/web/src/CreateInvoice.tsx` | Template form field, picker, lock, payloads. |
| `apps/web/src/ViewInvoice.tsx` | Pass `invoice.template` to the preview. |
| `apps/web/src/Settings.tsx` | Default template picker. |
| `apps/web/src/main.tsx` | Import the template stylesheet. |
| `apps/web/src/styles.css` | Frame becomes padding-less; classic rules use template palette vars. |
| `apps/web/package.json` | Add `html2canvas`, remove `jspdf-autotable`. |

---

### Task 1: Shared template-id module

**Files:**
- Create: `convex/lib/invoiceTemplate.ts`
- Test: `convex/lib/invoiceTemplate.test.ts`

**Interfaces:**
- Produces:
  - `INVOICE_TEMPLATE_IDS: readonly ["classic","modern","minimal","bold","ledger","editorial"]`
  - `type InvoiceTemplateId = (typeof INVOICE_TEMPLATE_IDS)[number]`
  - `DEFAULT_TEMPLATE_ID: InvoiceTemplateId` (= `"classic"`)
  - `invoiceTemplateValidator` — a Convex `v.union` of the six literals
  - `resolveTemplateId(id: unknown): InvoiceTemplateId`
  - `templateChangeAllowed(status: string, current: string | undefined, next: string | undefined): boolean`
  - `pickRecurringTemplate(scheduleTemplate: string | undefined, userDefault: string | undefined): InvoiceTemplateId`

- [ ] **Step 1: Write the failing tests**

```ts
// convex/lib/invoiceTemplate.test.ts
import { describe, expect, test } from "bun:test";
import {
  INVOICE_TEMPLATE_IDS,
  DEFAULT_TEMPLATE_ID,
  resolveTemplateId,
  templateChangeAllowed,
  pickRecurringTemplate,
} from "./invoiceTemplate";

describe("template ids", () => {
  test("six ids in the agreed order", () => {
    expect([...INVOICE_TEMPLATE_IDS]).toEqual([
      "classic", "modern", "minimal", "bold", "ledger", "editorial",
    ]);
    expect(DEFAULT_TEMPLATE_ID).toBe("classic");
  });
});

describe("resolveTemplateId", () => {
  test("returns known ids unchanged", () => {
    expect(resolveTemplateId("ledger")).toBe("ledger");
  });
  test("falls back to classic for absent or unknown", () => {
    expect(resolveTemplateId(undefined)).toBe("classic");
    expect(resolveTemplateId(null)).toBe("classic");
    expect(resolveTemplateId("")).toBe("classic");
    expect(resolveTemplateId("neon")).toBe("classic");
    expect(resolveTemplateId(42)).toBe("classic");
  });
});

describe("templateChangeAllowed", () => {
  test("draft may change", () => {
    expect(templateChangeAllowed("draft", "classic", "bold")).toBe(true);
  });
  test("issued may not change", () => {
    expect(templateChangeAllowed("sent", "classic", "bold")).toBe(false);
    expect(templateChangeAllowed("paid", undefined, "bold")).toBe(false);
  });
  test("issued may omit or restate the same value", () => {
    expect(templateChangeAllowed("sent", "bold", undefined)).toBe(true);
    expect(templateChangeAllowed("sent", "bold", "bold")).toBe(true);
    // Absent stored value means classic, so restating classic is not a change.
    expect(templateChangeAllowed("sent", undefined, "classic")).toBe(true);
  });
});

describe("pickRecurringTemplate", () => {
  test("schedule wins", () => {
    expect(pickRecurringTemplate("ledger", "bold")).toBe("ledger");
  });
  test("then the user default", () => {
    expect(pickRecurringTemplate(undefined, "bold")).toBe("bold");
  });
  test("then classic", () => {
    expect(pickRecurringTemplate(undefined, undefined)).toBe("classic");
    expect(pickRecurringTemplate("neon", "neon")).toBe("classic");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run from the repo root: `bun test convex/lib/invoiceTemplate.test.ts`
Expected: FAIL, cannot resolve `./invoiceTemplate`.

- [ ] **Step 3: Write the module**

```ts
// convex/lib/invoiceTemplate.ts
import { v } from "convex/values";

/**
 * The invoice looks a user can pick from. Order matters: it is the order the
 * picker shows. Shared by the schema, the mutations and the API's zod schemas
 * so the list can never drift between layers.
 */
export const INVOICE_TEMPLATE_IDS = [
  "classic",
  "modern",
  "minimal",
  "bold",
  "ledger",
  "editorial",
] as const;

export type InvoiceTemplateId = (typeof INVOICE_TEMPLATE_IDS)[number];

/** Every invoice saved before templates existed renders as this. */
export const DEFAULT_TEMPLATE_ID: InvoiceTemplateId = "classic";

export const invoiceTemplateValidator = v.union(
  v.literal("classic"),
  v.literal("modern"),
  v.literal("minimal"),
  v.literal("bold"),
  v.literal("ledger"),
  v.literal("editorial")
);

/** Absent or unknown -> classic. Presentation must never throw on a bad id. */
export function resolveTemplateId(id: unknown): InvoiceTemplateId {
  return (INVOICE_TEMPLATE_IDS as readonly string[]).includes(id as string)
    ? (id as InvoiceTemplateId)
    : DEFAULT_TEMPLATE_ID;
}

/**
 * Same rule as the sender snapshot: an issued invoice is a record of what was
 * sent, so its look is frozen once it leaves draft. Omitting the field, or
 * restating the value it already has, is not a change.
 */
export function templateChangeAllowed(
  status: string,
  current: string | undefined,
  next: string | undefined
): boolean {
  if (status === "draft") return true;
  if (next === undefined) return true;
  return resolveTemplateId(next) === resolveTemplateId(current);
}

/** Schedule pin, then the owner's default, then classic. */
export function pickRecurringTemplate(
  scheduleTemplate: string | undefined,
  userDefault: string | undefined
): InvoiceTemplateId {
  if (scheduleTemplate !== undefined && resolveTemplateId(scheduleTemplate) === scheduleTemplate) {
    return scheduleTemplate as InvoiceTemplateId;
  }
  return resolveTemplateId(userDefault);
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `bun test convex/lib/invoiceTemplate.test.ts`
Expected: PASS, 9 tests.

- [ ] **Step 5: Commit**

```bash
git add convex/lib/invoiceTemplate.ts convex/lib/invoiceTemplate.test.ts
git commit -m "feat(templates): shared invoice template ids and rules"
```

---

### Task 2: Schema and Convex mutations

**Files:**
- Modify: `convex/schema.ts` (users table ~line 5, invoices table ~line 101, recurringInvoices table ~line 191)
- Modify: `convex/invoices.ts` (`create` args ~line 135 and insert ~line 197; `update` args ~line 242, freeze check ~line 277, patch ~line 354)
- Modify: `convex/recurring.ts` (`create` args ~line 55, insert ~line 84, immediate invoice insert ~line 133; `processRecurring` invoice insert ~line 327)
- Modify: `convex/users.ts` (`updateSettings` ~line 23)

**Interfaces:**
- Consumes: everything from Task 1.
- Produces: `template` field on `invoices` and `recurringInvoices` rows, `defaultInvoiceTemplate` on `users` rows. Mutations `invoices.create`, `invoices.update`, `recurring.create` accept optional `template`; `users.updateSettings` accepts optional `defaultInvoiceTemplate`.

- [ ] **Step 1: Schema fields**

In `convex/schema.ts`, add the import at the top:

```ts
import { invoiceTemplateValidator } from "./lib/invoiceTemplate";
```

In the `users` table, after `defaultBusinessId`:

```ts
    // Pre-selects the template picker on new invoices. Absent means classic.
    defaultInvoiceTemplate: v.optional(invoiceTemplateValidator),
```

In the `invoices` table, after `note`:

```ts
    // Which of the six looks this invoice renders in. Absent means classic, so
    // rows saved before templates existed need no migration. Frozen once the
    // invoice leaves draft (see invoices.update), like the sender snapshot.
    template: v.optional(invoiceTemplateValidator),
```

In the `recurringInvoices` table, after `businessId`:

```ts
    // Pinned at schedule creation like businessId. Absent falls back to the
    // owner's defaultInvoiceTemplate at generation time, then classic.
    template: v.optional(invoiceTemplateValidator),
```

- [ ] **Step 2: invoices.create**

In `convex/invoices.ts` add to the imports:

```ts
import {
  invoiceTemplateValidator,
  resolveTemplateId,
  templateChangeAllowed,
} from "./lib/invoiceTemplate";
```

In `create` args, after `note`:

```ts
    template: v.optional(invoiceTemplateValidator),
```

In the `create` insert, after `note: args.note,`:

```ts
      template: resolveTemplateId(args.template),
```

- [ ] **Step 3: invoices.update with the freeze rule**

In `update` args, after `note`:

```ts
    template: v.optional(invoiceTemplateValidator),
```

Immediately after the existing `if (!isDraft && identityChanged) { throw ... }` block, add:

```ts
    // The look is part of the record too. Omitting or restating is fine.
    if (!templateChangeAllowed(invoice.status, invoice.template, args.template)) {
      throw new Error(
        "This invoice has already been issued. Its template cannot be changed — void it and issue a new one."
      );
    }
```

In the `ctx.db.patch(args.invoiceId, { ... })` call, after `note: args.note,`:

```ts
      // Only written when supplied, so an update that omits it keeps the value.
      ...(args.template !== undefined ? { template: args.template } : {}),
```

- [ ] **Step 4: users.updateSettings**

In `convex/users.ts` add the import:

```ts
import { invoiceTemplateValidator, type InvoiceTemplateId } from "./lib/invoiceTemplate";
```

In `updateSettings` args, after `defaultBusinessId`:

```ts
    defaultInvoiceTemplate: v.optional(invoiceTemplateValidator),
```

Extend the `updates` type and the assignments:

```ts
    const updates: {
      defaultCurrency?: string;
      dashboardLayout?: string[];
      theme?: string;
      defaultBusinessId?: Id<"businesses">;
      defaultInvoiceTemplate?: InvoiceTemplateId;
    } = {};
```

and after the `defaultBusinessId` block:

```ts
    if (args.defaultInvoiceTemplate !== undefined) {
      updates.defaultInvoiceTemplate = args.defaultInvoiceTemplate;
    }
```

- [ ] **Step 5: recurring.create and processRecurring**

In `convex/recurring.ts` add the import:

```ts
import { invoiceTemplateValidator, pickRecurringTemplate } from "./lib/invoiceTemplate";
```

In `create` args, after `businessId`:

```ts
    template: v.optional(invoiceTemplateValidator),
```

In `create`, right after `const pinnedBusiness = ...;`:

```ts
    // Pinned now for the same reason as the business.
    const pinnedTemplate = pickRecurringTemplate(args.template, user.defaultInvoiceTemplate);
```

In the `recurringInvoices` insert, after `businessId: pinnedBusiness._id,`:

```ts
      template: pinnedTemplate,
```

In the immediate invoice insert inside `create`, after `note: args.note,`:

```ts
        template: pinnedTemplate,
```

In `processRecurring`, right after the `business` lookup block (the one that `continue`s when the business is missing), add:

```ts
      // The schedule's pin, else the owner's current default, else classic.
      const owner = await ctx.db.get(recurring.userId);
      const template = pickRecurringTemplate(recurring.template, owner?.defaultInvoiceTemplate);
```

In the `processRecurring` invoice insert, after `note: recurring.note,`:

```ts
        template,
```

- [ ] **Step 6: Typecheck Convex**

Run from the repo root: `bunx tsc --noEmit -p convex/tsconfig.json`
Expected: no errors. If `Doc<"users">` lacks `defaultInvoiceTemplate`, the schema edit in Step 1 was missed.

- [ ] **Step 7: Commit**

```bash
git add convex/schema.ts convex/invoices.ts convex/recurring.ts convex/users.ts
git commit -m "feat(templates): store template on invoices, schedules and user default"
```

---

### Task 3: API validation

**Files:**
- Modify: `apps/api/src/routes/invoices.ts` (`createInvoiceSchema` ~line 47)
- Modify: `apps/api/src/routes/recurring.ts` (`createRecurringSchema` ~line 20)
- Modify: `apps/api/src/routes/users.ts` (`updateSettingsSchema` ~line 9, mutation call ~line 39)

**Interfaces:**
- Consumes: `INVOICE_TEMPLATE_IDS` from `convex/lib/invoiceTemplate.ts`.
- Produces: `template` accepted on `POST /api/invoices`, `PUT /api/invoices/:id`, `POST /api/recurring`; `defaultInvoiceTemplate` accepted on `PATCH /api/users/me/settings`.

- [ ] **Step 1: invoices route**

Add the import (the file already imports `api` from the same directory tree):

```ts
import { INVOICE_TEMPLATE_IDS } from "../../../../convex/lib/invoiceTemplate";
```

In `createInvoiceSchema`, after `note`:

```ts
  template: z.enum(INVOICE_TEMPLATE_IDS).optional(),
```

The create and update handlers spread `...data` into the mutation call, so nothing else changes.

- [ ] **Step 2: recurring route**

Add the same import. In `createRecurringSchema`, after `businessId`:

```ts
  template: z.enum(INVOICE_TEMPLATE_IDS).optional(),
```

The handler spreads `...data`, so nothing else changes.

- [ ] **Step 3: users route**

Add the same import. In `updateSettingsSchema`, after `defaultBusinessId`:

```ts
  defaultInvoiceTemplate: z.enum(INVOICE_TEMPLATE_IDS).optional(),
```

In the `updateSettings` mutation call, after `defaultBusinessId: data.defaultBusinessId as any,`:

```ts
      defaultInvoiceTemplate: data.defaultInvoiceTemplate,
```

- [ ] **Step 4: Typecheck the API**

Run: `bunx tsc --noEmit -p apps/api/tsconfig.json`
Expected: no errors. The API uses zod 3, where `z.enum` accepts a readonly tuple, so the `as const` list works directly.

- [ ] **Step 5: Smoke the validation**

Start the API with `bun run dev:api` in one terminal and run this in another. Replace the auth header with whatever `validateUserContext` expects in your dev setup; a 401 still proves the server boots with the new schemas.

```bash
curl -s -X POST http://localhost:3001/api/invoices \
  -H 'content-type: application/json' \
  -d '{"customerId":"x","currency":"USD","lineItems":[],"template":"neon"}'
```

Expected: a 400 with a validation error naming `template`, or a 401 if auth runs first. Not a 500.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/routes/invoices.ts apps/api/src/routes/recurring.ts apps/api/src/routes/users.ts
git commit -m "feat(templates): accept template ids on the API"
```

---

### Task 4: Invoice view model

**Files:**
- Create: `apps/web/src/lib/invoiceView.ts`
- Test: `apps/web/src/lib/invoiceView.test.js`

**Interfaces:**
- Consumes: `senderFor`, `businessLines`, `Business` from `apps/web/src/lib/business.ts`.
- Produces:

```ts
export interface InvoiceViewParty { heading: string; lines: string[]; message: string }
export interface InvoiceViewBillTo { name: string; address: string; email: string; message: string }
export interface InvoiceViewShipTo { address: string; sameAsBilling: boolean; gstNumber: string }
export interface InvoiceViewLine { description: string; isPlaceholder: boolean; quantity: number; unitPrice: string; amount: string }
export interface InvoiceView {
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  from: InvoiceViewParty;
  hasSender: boolean;
  billTo: InvoiceViewBillTo | null;   // null: no customer picked yet
  shipTo: InvoiceViewShipTo | null;   // null: Ship To hidden
  lines: InvoiceViewLine[];
  subtotal: string;
  tax: string;
  discount: string;
  showDiscount: boolean;
  total: string;
  note: string;
  currencySymbol: string;
}
export interface BuildInvoiceViewInput {
  invoice: any;                 // draft form values or a saved invoice row
  customer?: any;               // live customer row (draft) or snapshot object (viewer)
  business?: Business | null;   // sender for drafts; ignored when invoice has from* fields
  currencySymbol: string;
}
export function buildInvoiceView(input: BuildInvoiceViewInput): InvoiceView
export function formatMoney(cents: number, symbol: string): string
```

- [ ] **Step 1: Write the failing tests**

```js
// apps/web/src/lib/invoiceView.test.js
import { describe, expect, test } from "bun:test";
import { buildInvoiceView, formatMoney } from "./invoiceView";

const draftLines = [
  { description: "Design", quantity: 2, unitPrice: 150 },
  { description: "", quantity: 1, unitPrice: 0 },
];
const savedLines = [
  { description: "Design", quantity: 2, unitPriceCents: 15000, amountCents: 30000 },
];

describe("formatMoney", () => {
  test("two decimals with a symbol", () => {
    expect(formatMoney(12345, "$")).toBe("$ 123.45");
    expect(formatMoney(0, "€")).toBe("€ 0.00");
  });
});

describe("sender", () => {
  test("snapshot wins over the live business", () => {
    const view = buildInvoiceView({
      invoice: { fromName: "Snapshot Co", lineItems: savedLines, currency: "USD" },
      business: { name: "Live Co" },
      currencySymbol: "$",
    });
    expect(view.from.heading).toBe("Snapshot Co");
    expect(view.hasSender).toBe(true);
  });
  test("live business used when there is no snapshot", () => {
    const view = buildInvoiceView({
      invoice: { businessId: "b1", lineItems: draftLines },
      business: { name: "Live Co", email: "hi@live.co" },
      currencySymbol: "$",
    });
    expect(view.from.heading).toBe("Live Co");
    expect(view.from.lines).toEqual(["hi@live.co"]);
  });
  test("no sender at all", () => {
    const view = buildInvoiceView({ invoice: { lineItems: [] }, currencySymbol: "$" });
    expect(view.hasSender).toBe(false);
  });
});

describe("customer", () => {
  test("null when no customer", () => {
    const view = buildInvoiceView({ invoice: { lineItems: [] }, currencySymbol: "$" });
    expect(view.billTo).toBeNull();
    expect(view.shipTo).toBeNull();
  });
  test("bill to address hidden by toggle", () => {
    const view = buildInvoiceView({
      invoice: { lineItems: [] },
      customer: { name: "Acme", billingAddress: "1 Main St", showBillingAddress: false },
      currencySymbol: "$",
    });
    expect(view.billTo.name).toBe("Acme");
    expect(view.billTo.address).toBe("");
  });
  test("ship to dropped when hidden", () => {
    const view = buildInvoiceView({
      invoice: { lineItems: [] },
      customer: { name: "Acme", shippingAddress: "2 Dock Rd", showShippingAddress: false },
      currencySymbol: "$",
    });
    expect(view.shipTo).toBeNull();
  });
  test("ship to says same as billing only when billing shows and shipping is blank", () => {
    const same = buildInvoiceView({
      invoice: { lineItems: [] },
      customer: { name: "Acme", billingAddress: "1 Main St" },
      currencySymbol: "$",
    });
    expect(same.shipTo).toEqual({ address: "", sameAsBilling: true, gstNumber: "" });

    const hiddenBilling = buildInvoiceView({
      invoice: { lineItems: [] },
      customer: { name: "Acme", billingAddress: "1 Main St", showBillingAddress: false },
      currencySymbol: "$",
    });
    expect(hiddenBilling.shipTo.sameAsBilling).toBe(false);

    const explicit = buildInvoiceView({
      invoice: { lineItems: [] },
      customer: { name: "Acme", billingAddress: "1 Main St", shippingAddress: "2 Dock Rd", gstNumber: "GST1" },
      currencySymbol: "$",
    });
    expect(explicit.shipTo).toEqual({ address: "2 Dock Rd", sameAsBilling: false, gstNumber: "GST1" });
  });
  test("saved invoice without a customer object reads its own snapshot", () => {
    const view = buildInvoiceView({
      invoice: {
        customerName: "Snap Customer",
        customerAddress: "9 Old Rd",
        customerEmail: "a@b.c",
        showShippingAddress: false,
        lineItems: savedLines,
      },
      currencySymbol: "$",
    });
    expect(view.billTo).toEqual({ name: "Snap Customer", address: "9 Old Rd", email: "a@b.c", message: "" });
    expect(view.shipTo).toBeNull();
  });
});

describe("lines and totals", () => {
  test("draft prices in decimals and saved prices in cents agree", () => {
    const draft = buildInvoiceView({ invoice: { lineItems: draftLines }, currencySymbol: "$" });
    const saved = buildInvoiceView({ invoice: { lineItems: savedLines }, currencySymbol: "$" });
    expect(draft.lines[0]).toEqual({ description: "Design", isPlaceholder: false, quantity: 2, unitPrice: "$ 150.00", amount: "$ 300.00" });
    expect(saved.lines[0]).toEqual(draft.lines[0]);
    expect(draft.subtotal).toBe("$ 300.00");
    expect(saved.total).toBe("$ 300.00");
  });
  test("empty description is a placeholder", () => {
    const view = buildInvoiceView({ invoice: { lineItems: draftLines }, currencySymbol: "$" });
    expect(view.lines[1].isPlaceholder).toBe(true);
    expect(view.lines[1].description).toBe("Item description...");
  });
  test("tax and discount come from the invoice", () => {
    const view = buildInvoiceView({
      invoice: { lineItems: savedLines, taxCents: 3000, discountCents: 1000 },
      currencySymbol: "$",
    });
    expect(view.tax).toBe("$ 30.00");
    expect(view.discount).toBe("$ 10.00");
    expect(view.showDiscount).toBe(true);
    expect(view.total).toBe("$ 320.00");
  });
  test("discount hidden at zero", () => {
    const view = buildInvoiceView({ invoice: { lineItems: savedLines }, currencySymbol: "$" });
    expect(view.showDiscount).toBe(false);
  });
  test("header fields default to empty strings and a placeholder number", () => {
    const view = buildInvoiceView({ invoice: { lineItems: [] }, currencySymbol: "$" });
    expect(view.invoiceNumber).toBe("INV-0000");
    expect(view.issueDate).toBe("");
    expect(view.note).toBe("");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run from `apps/web`: `bun test src/lib/invoiceView.test.js`
Expected: FAIL, cannot resolve `./invoiceView`.

- [ ] **Step 3: Write the module**

```ts
// apps/web/src/lib/invoiceView.ts
import { businessLines, senderFor, type Business } from "./business";

export interface InvoiceViewParty {
  heading: string;
  lines: string[];
  message: string;
}
export interface InvoiceViewBillTo {
  name: string;
  address: string;
  email: string;
  message: string;
}
export interface InvoiceViewShipTo {
  address: string;
  sameAsBilling: boolean;
  gstNumber: string;
}
export interface InvoiceViewLine {
  description: string;
  isPlaceholder: boolean;
  quantity: number;
  unitPrice: string;
  amount: string;
}
export interface InvoiceView {
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  from: InvoiceViewParty;
  hasSender: boolean;
  /** null: no customer picked yet. */
  billTo: InvoiceViewBillTo | null;
  /** null: Ship To is hidden for this customer, or no customer picked. */
  shipTo: InvoiceViewShipTo | null;
  lines: InvoiceViewLine[];
  subtotal: string;
  tax: string;
  discount: string;
  showDiscount: boolean;
  total: string;
  note: string;
  currencySymbol: string;
}

export interface BuildInvoiceViewInput {
  /** Draft form values (unitPrice in major units) or a saved row (unitPriceCents). */
  invoice: any;
  /** A live customer row while drafting, or a snapshot object from the viewer. */
  customer?: any;
  /** Sender for drafts. Ignored when the invoice carries a from* snapshot. */
  business?: Business | null;
  currencySymbol: string;
}

export const LINE_PLACEHOLDER = "Item description...";

export function formatMoney(cents: number, symbol: string): string {
  return `${symbol} ${(cents / 100).toFixed(2)}`;
}

/** Cents for one line, whichever shape it arrived in. */
function unitCents(item: any): number {
  if (typeof item.unitPriceCents === "number") return item.unitPriceCents;
  return Math.round((item.unitPrice || 0) * 100);
}

/**
 * The viewer passes a snapshot object as `customer`. A bare saved row does not,
 * so read the invoice's own customer* snapshot fields in that case.
 */
function customerFrom(invoice: any, customer: any) {
  if (customer) return customer;
  if (!invoice?.customerName) return null;
  return {
    name: invoice.customerName,
    email: invoice.customerEmail,
    billingAddress: invoice.customerAddress,
    shippingAddress: invoice.shippingAddress,
    gstNumber: invoice.customerGst,
    showBillingAddress: invoice.showBillingAddress,
    showShippingAddress: invoice.showShippingAddress,
    message: invoice.customerMessage,
  };
}

/**
 * One plain object for every template to render from. The preview and the PDF
 * used to each compute this with slightly different money handling.
 */
export function buildInvoiceView(input: BuildInvoiceViewInput): InvoiceView {
  const { invoice, currencySymbol } = input;
  const money = (cents: number) => formatMoney(cents, currencySymbol);

  // Snapshot wins: an issued invoice shows the sender it was issued with.
  const sender = senderFor(invoice, input.business);
  const from = businessLines(sender);
  const hasSender = Boolean(from.heading || from.lines.length);

  const customer = customerFrom(invoice, input.customer);
  // Absent on customers saved before the toggles existed, which means show.
  const showBilling = customer?.showBillingAddress ?? true;
  const showShipping = customer?.showShippingAddress ?? true;

  const billTo: InvoiceViewBillTo | null = customer
    ? {
        name: customer.name ?? "",
        address: showBilling ? customer.billingAddress ?? "" : "",
        email: customer.email ?? "",
        message: customer.message ?? "",
      }
    : null;

  let shipTo: InvoiceViewShipTo | null = null;
  if (customer && showShipping) {
    const address = customer.shippingAddress ?? "";
    shipTo = {
      address,
      sameAsBilling: !address && showBilling && Boolean(customer.billingAddress),
      gstNumber: customer.gstNumber ?? "",
    };
  }

  const items: any[] = invoice?.lineItems ?? [];
  let subtotalCents = 0;
  const lines: InvoiceViewLine[] = items.map((item) => {
    const quantity = item.quantity || 0;
    const unit = unitCents(item);
    const amount = quantity * unit;
    subtotalCents += amount;
    const description = (item.description ?? "").trim();
    return {
      description: description || LINE_PLACEHOLDER,
      isPlaceholder: !description,
      quantity,
      unitPrice: money(unit),
      amount: money(amount),
    };
  });

  const taxCents = invoice?.taxCents || 0;
  const discountCents = invoice?.discountCents || 0;
  const totalCents = subtotalCents + taxCents - discountCents;

  return {
    invoiceNumber: invoice?.invoiceNumber || "INV-0000",
    issueDate: invoice?.issueDate ?? "",
    dueDate: invoice?.dueDate ?? "",
    from,
    hasSender,
    billTo,
    shipTo,
    lines,
    subtotal: money(subtotalCents),
    tax: money(taxCents),
    discount: money(discountCents),
    showDiscount: discountCents > 0,
    total: money(totalCents),
    note: invoice?.note ?? "",
    currencySymbol,
  };
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run from `apps/web`: `bun test src/lib/invoiceView.test.js`
Expected: PASS, 14 tests.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/invoiceView.ts apps/web/src/lib/invoiceView.test.js
git commit -m "feat(templates): shared invoice view model"
```

---

### Task 5: Registry, Classic template, stylesheet and preview shell

**Files:**
- Create: `apps/web/src/templates/index.ts`
- Create: `apps/web/src/templates/ClassicTemplate.tsx`
- Create: `apps/web/src/templates/invoice-templates.css`
- Test: `apps/web/src/templates/index.test.js`
- Modify: `apps/web/src/InvoicePreview.tsx` (whole file)
- Modify: `apps/web/src/main.tsx` (imports)
- Modify: `apps/web/src/styles.css` (`.invoice-preview` block ~line 1764; classic rule colors ~lines 1782-1881; panel padding rules ~lines 1836, 1123, 1181)

**Interfaces:**
- Consumes: `InvoiceView`, `buildInvoiceView` from Task 4.
- Produces:

```ts
// apps/web/src/templates/index.ts
export const INVOICE_TEMPLATE_IDS: readonly ["classic","modern","minimal","bold","ledger","editorial"];
export type InvoiceTemplateId;
export const DEFAULT_TEMPLATE_ID: InvoiceTemplateId;
export interface InvoiceTemplateProps { view: InvoiceView }
export type InvoiceTemplateComponent = (props: InvoiceTemplateProps) => ReactElement;
export interface InvoiceTemplateEntry { id: InvoiceTemplateId; name: string; description: string; component: InvoiceTemplateComponent }
export const INVOICE_TEMPLATES: readonly InvoiceTemplateEntry[];
export function resolveTemplate(id: unknown): InvoiceTemplateEntry;
export function resolveTemplateId(id: unknown): InvoiceTemplateId;
```

and `InvoicePreview` gains an optional `template?: string` prop.

In this task the registry lists all six ids but only Classic has a real component. The other five point at Classic until Tasks 6 to 10 replace them, so the app keeps working between tasks.

- [ ] **Step 1: Write the failing registry tests**

```js
// apps/web/src/templates/index.test.js
import { describe, expect, test } from "bun:test";
import { INVOICE_TEMPLATES, INVOICE_TEMPLATE_IDS, resolveTemplate, resolveTemplateId } from "./index";
import { INVOICE_TEMPLATE_IDS as SHARED_IDS } from "../../../../convex/lib/invoiceTemplate";

describe("registry", () => {
  test("six entries with unique ids in the shared order", () => {
    expect(INVOICE_TEMPLATES).toHaveLength(6);
    expect(INVOICE_TEMPLATES.map((t) => t.id)).toEqual([...SHARED_IDS]);
    expect([...INVOICE_TEMPLATE_IDS]).toEqual([...SHARED_IDS]);
  });
  test("every entry has a name, description and component", () => {
    for (const entry of INVOICE_TEMPLATES) {
      expect(entry.name.length).toBeGreaterThan(0);
      expect(entry.description.length).toBeGreaterThan(0);
      expect(typeof entry.component).toBe("function");
    }
  });
  test("resolveTemplate falls back to classic", () => {
    expect(resolveTemplate(undefined).id).toBe("classic");
    expect(resolveTemplate(null).id).toBe("classic");
    expect(resolveTemplate("").id).toBe("classic");
    expect(resolveTemplate("neon").id).toBe("classic");
    expect(resolveTemplate("bold").id).toBe("bold");
  });
  test("resolveTemplateId mirrors resolveTemplate", () => {
    expect(resolveTemplateId("neon")).toBe("classic");
    expect(resolveTemplateId("ledger")).toBe("ledger");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run from `apps/web`: `bun test src/templates/index.test.js`
Expected: FAIL, cannot resolve `./index`.

- [ ] **Step 3: Write the Classic template**

This is the current `InvoicePreview` markup, reading from the view model and using the template palette variables instead of app theme variables.

```tsx
// apps/web/src/templates/ClassicTemplate.tsx
import type { InvoiceTemplateProps } from "./index";

const label: React.CSSProperties = {
  fontSize: "0.75rem",
  textTransform: "uppercase",
  letterSpacing: "0.05em",
  color: "var(--tpl-faint)",
  marginBottom: "0.75rem",
};
const th: React.CSSProperties = {
  padding: "0.75rem 0",
  color: "var(--tpl-muted)",
  fontSize: "0.75rem",
  textTransform: "uppercase",
  borderBottom: "2px solid var(--tpl-rule)",
};
const td: React.CSSProperties = { padding: "1rem 0", verticalAlign: "top" };

export function ClassicTemplate({ view }: InvoiceTemplateProps) {
  return (
    <div className="invoice-tpl invoice-tpl--classic">
      <div className="invoice-preview-top">
        <div>
          <h3 style={label}>From</h3>
          {view.hasSender ? (
            <div style={{ lineHeight: "1.5" }}>
              {view.from.heading && (
                <p style={{ fontWeight: 600, color: "var(--tpl-ink)", margin: 0 }}>{view.from.heading}</p>
              )}
              {view.from.lines.map((line, i) => (
                <p key={i} style={{ margin: 0, whiteSpace: "pre-line" }}>{line}</p>
              ))}
              {view.from.message && (
                <p style={{ margin: "0.5rem 0 0 0", whiteSpace: "pre-line", fontSize: "0.8rem", color: "var(--tpl-muted)" }}>
                  {view.from.message}
                </p>
              )}
            </div>
          ) : (
            <p style={{ color: "var(--tpl-faint)", fontStyle: "italic", margin: 0 }}>
              Select a business, or add one under Customers → Business
            </p>
          )}
        </div>
        <div className="invoice-preview-date-column">
          <div className="invoice-preview-dates">
            {view.issueDate && (
              <>
                <span style={{ color: "var(--tpl-muted)" }}>Issued</span>
                <span style={{ fontWeight: 500 }}>{view.issueDate}</span>
              </>
            )}
            {view.dueDate && (
              <>
                <span style={{ color: "var(--tpl-muted)" }}>Due</span>
                <span style={{ fontWeight: 500 }}>{view.dueDate}</span>
              </>
            )}
            <span style={{ color: "var(--tpl-muted)" }}>Invoice</span>
            <span style={{ fontWeight: 600, color: "var(--tpl-ink)" }}>#{view.invoiceNumber}</span>
          </div>
        </div>
      </div>

      <div className={`invoice-preview-addresses${view.shipTo ? " invoice-preview-addresses--shipping" : ""}`}>
        <div>
          <h3 style={label}>Bill To</h3>
          {view.billTo ? (
            <div style={{ lineHeight: "1.5" }}>
              <p style={{ fontWeight: 600, color: "var(--tpl-ink)", margin: 0 }}>{view.billTo.name}</p>
              {view.billTo.address && <p style={{ margin: 0, whiteSpace: "pre-line" }}>{view.billTo.address}</p>}
              {view.billTo.email && <p style={{ margin: 0 }}>{view.billTo.email}</p>}
              {view.billTo.message && (
                <p style={{ margin: "0.5rem 0 0 0", whiteSpace: "pre-line", fontSize: "0.8rem", color: "var(--tpl-muted)" }}>
                  {view.billTo.message}
                </p>
              )}
            </div>
          ) : (
            <p style={{ color: "var(--tpl-faint)", fontStyle: "italic", margin: 0 }}>Select a customer...</p>
          )}
        </div>
        {view.shipTo && (
          <div>
            <h3 style={label}>Ship To</h3>
            <div style={{ lineHeight: "1.5" }}>
              {view.shipTo.address ? (
                <p style={{ margin: 0, whiteSpace: "pre-line" }}>{view.shipTo.address}</p>
              ) : view.shipTo.sameAsBilling ? (
                <p style={{ color: "var(--tpl-faint)", margin: 0 }}>Same as billing address</p>
              ) : null}
              {view.shipTo.gstNumber && <p style={{ marginTop: "0.5rem", fontSize: "0.8rem" }}>GST: {view.shipTo.gstNumber}</p>}
            </div>
          </div>
        )}
      </div>

      <table className="invoice-preview-items">
        <thead>
          <tr>
            <th style={{ ...th, textAlign: "left" }}>Description</th>
            <th style={{ ...th, textAlign: "right", width: "10%" }}>Qty</th>
            <th style={{ ...th, textAlign: "right", width: "20%" }}>Price</th>
            <th style={{ ...th, textAlign: "right", width: "20%" }}>Amount</th>
          </tr>
        </thead>
        <tbody>
          {view.lines.map((line, i) => (
            <tr key={i} className="invoice-tpl__row" style={{ borderBottom: "1px solid var(--tpl-rule)" }}>
              <td style={td}>
                <span style={{ display: "block", color: line.isPlaceholder ? "var(--tpl-faint)" : "var(--tpl-ink)" }}>
                  {line.description}
                </span>
              </td>
              <td style={{ ...td, textAlign: "right" }}>{line.quantity}</td>
              <td style={{ ...td, textAlign: "right" }}>{line.unitPrice}</td>
              <td style={{ ...td, textAlign: "right", fontWeight: 500 }}>{line.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="invoice-preview-totals">
        <div style={{ width: "280px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.75rem" }}>
            <span style={{ color: "var(--tpl-muted)" }}>Subtotal</span>
            <span style={{ fontWeight: 500 }}>{view.subtotal}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.75rem" }}>
            <span style={{ color: "var(--tpl-muted)" }}>Tax</span>
            <span style={{ fontWeight: 500 }}>{view.tax}</span>
          </div>
          {view.showDiscount && (
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.75rem" }}>
              <span style={{ color: "var(--tpl-muted)" }}>Discount</span>
              <span style={{ fontWeight: 500 }}>-{view.discount}</span>
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", borderTop: "2px solid var(--tpl-rule-strong)", paddingTop: "1rem", marginTop: "1rem" }}>
            <span style={{ fontSize: "1.1rem", fontWeight: 700 }}>Total</span>
            <span style={{ fontSize: "1.1rem", fontWeight: 700 }}>{view.total}</span>
          </div>
        </div>
      </div>

      {view.note && (
        <div className="invoice-preview-notes">
          <h4 style={{ fontSize: "0.75rem", textTransform: "uppercase", color: "var(--tpl-faint)", margin: "0 0 0.5rem 0" }}>Notes</h4>
          <p style={{ margin: 0, whiteSpace: "pre-wrap", color: "var(--tpl-muted)", fontSize: "0.85rem" }}>{view.note}</p>
        </div>
      )}

      <div className="preview-footer">
        <p style={{ fontSize: "0.75rem", color: "var(--tpl-faint)", margin: 0 }}>Thank you for your business!</p>
      </div>
    </div>
  );
}
```

Add `import type React from "react";` at the top so `React.CSSProperties` resolves.

- [ ] **Step 4: Write the registry**

```ts
// apps/web/src/templates/index.ts
import type { ReactElement } from "react";
import type { InvoiceView } from "../lib/invoiceView";
import { ClassicTemplate } from "./ClassicTemplate";

/**
 * Mirrors convex/lib/invoiceTemplate.ts. Duplicated rather than imported so the
 * web bundle does not pull in convex/values; index.test.js asserts they match.
 */
export const INVOICE_TEMPLATE_IDS = [
  "classic",
  "modern",
  "minimal",
  "bold",
  "ledger",
  "editorial",
] as const;

export type InvoiceTemplateId = (typeof INVOICE_TEMPLATE_IDS)[number];
export const DEFAULT_TEMPLATE_ID: InvoiceTemplateId = "classic";

export interface InvoiceTemplateProps {
  view: InvoiceView;
}
export type InvoiceTemplateComponent = (props: InvoiceTemplateProps) => ReactElement;

export interface InvoiceTemplateEntry {
  id: InvoiceTemplateId;
  name: string;
  description: string;
  component: InvoiceTemplateComponent;
}

// Tasks 6-10 replace the ClassicTemplate placeholders one by one.
export const INVOICE_TEMPLATES: readonly InvoiceTemplateEntry[] = [
  { id: "classic", name: "Classic", description: "The original Scaly layout. Quiet and familiar.", component: ClassicTemplate },
  { id: "modern", name: "Modern", description: "Ink header band, filled table header. Corporate.", component: ClassicTemplate },
  { id: "minimal", name: "Minimal", description: "Whitespace, one hairline, a very large total.", component: ClassicTemplate },
  { id: "bold", name: "Bold", description: "Oversized wordmark with a terracotta total.", component: ClassicTemplate },
  { id: "ledger", name: "Ledger", description: "Dense bordered grid. Fits long item lists.", component: ClassicTemplate },
  { id: "editorial", name: "Editorial", description: "Centered serif header on cream paper.", component: ClassicTemplate },
];

export function resolveTemplateId(id: unknown): InvoiceTemplateId {
  return (INVOICE_TEMPLATE_IDS as readonly string[]).includes(id as string)
    ? (id as InvoiceTemplateId)
    : DEFAULT_TEMPLATE_ID;
}

/** Unknown or absent -> the classic entry. Never throws. */
export function resolveTemplate(id: unknown): InvoiceTemplateEntry {
  const resolved = resolveTemplateId(id);
  return INVOICE_TEMPLATES.find((t) => t.id === resolved) ?? INVOICE_TEMPLATES[0];
}
```

- [ ] **Step 5: Run the registry tests**

Run from `apps/web`: `bun test src/templates/index.test.js`
Expected: PASS, 4 tests. Bun transpiles the `.tsx` import.

- [ ] **Step 6: Create the template stylesheet with the palette**

```css
/* apps/web/src/templates/invoice-templates.css */

/* Fixed palette. Templates never read the app theme, so a template looks the
   same in light mode, dark mode and inside the off-screen PDF capture. */
.invoice-tpl {
  --tpl-ink: #12173f;
  --tpl-muted: #61657f;
  --tpl-faint: #8b8ea3;
  --tpl-rule: #e3ddd1;
  --tpl-rule-strong: #b8b0a0;
  --tpl-paper: #fffdf8;
  --tpl-cream: #f6e4be;
  --tpl-terracotta: #d4581c;
  --tpl-forest: #1b5233;
  --tpl-sans: 'Inter', ui-sans-serif, system-ui, -apple-system, sans-serif;
  --tpl-serif: 'Fraunces', Georgia, serif;
  --tpl-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace;

  /* Padding is driven by two variables, never set directly on a template, so
     the panel and responsive overrides below win over per-template values
     regardless of source order. Modern is the one exception and says why. */
  --tpl-block: 2.5rem;
  --tpl-inline: 2.5rem;

  color: var(--tpl-ink);
  background: var(--tpl-paper);
  font-family: var(--tpl-sans);
  font-size: 0.9rem;
  line-height: 1.5;
  padding: var(--tpl-block) var(--tpl-inline);
  width: 100%;
  min-height: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
}

.invoice-tpl p { margin: 0; }
.invoice-tpl table { width: 100%; border-collapse: collapse; }

/* The side panel already sits inside the History workspace; print gutters
   there were the source of the inflated whitespace. These moved out of
   styles.css so the whole padding cascade lives in one file. */
.invoice-page-shell--panel .invoice-tpl { --tpl-block: 1.5rem; --tpl-inline: 1.5rem; }

@container (max-width: 720px) {
  .invoice-page-shell--panel .invoice-tpl { --tpl-block: 1.25rem; --tpl-inline: 1.25rem; }
}
@container (max-width: 390px) {
  .invoice-page-shell--panel .invoice-tpl { --tpl-block: 1rem; --tpl-inline: 1rem; font-size: 0.82rem; }
}

/* Off-screen PDF stage: absolute, not fixed — html2canvas mis-places fixed
   elements once content runs past the viewport. */
.invoice-tpl-print-stage {
  position: absolute;
  left: -10000px;
  top: 0;
  width: 794px;
  pointer-events: none;
}
.invoice-tpl-print-stage .invoice-tpl { min-height: 1123px; }

/* Rows must not straddle a page cut. The slicer measures these. */
.invoice-tpl__row { break-inside: avoid; }
```

- [ ] **Step 7: Rewrite InvoicePreview as a shell**

Replace the whole of `apps/web/src/InvoicePreview.tsx`:

```tsx
import type { Business } from "./lib/business";
import { buildInvoiceView } from "./lib/invoiceView";
import { resolveTemplate } from "./templates";

interface InvoicePreviewProps {
  data: any;
  customer?: any;
  currencySymbol: string;
  /** The selected sender while drafting. Ignored once `data` carries a snapshot. */
  business?: Business | null;
  /** Template id. Absent or unknown renders classic. */
  template?: string;
}

/**
 * Thin shell: build the view model once, pick the template, render it inside
 * the framed card. All layout lives in the template components.
 */
export function InvoicePreview({ data, customer, currencySymbol, business, template }: InvoicePreviewProps) {
  const view = buildInvoiceView({ invoice: data, customer, business, currencySymbol });
  const Template = resolveTemplate(template ?? data?.template).component;
  return (
    <div className="invoice-preview">
      <Template view={view} />
    </div>
  );
}
```

- [ ] **Step 8: Import the stylesheet**

In `apps/web/src/main.tsx`, after `import "./styles.css";` add:

```ts
import "./templates/invoice-templates.css";
```

- [ ] **Step 9: Make the frame padding-less and the classic rules palette-based**

In `apps/web/src/styles.css`, replace the `.invoice-preview { ... }` block (starts ~line 1764) with:

```css
.invoice-preview {
  /* The frame only. Padding and paper color now belong to the template inside,
     so the template prints exactly as it previews. */
  background: transparent;
  padding: 0;
  border-radius: 6px;
  border: 1px solid var(--border-color);
  box-shadow: var(--shadow-lg);
  min-height: 800px;
  width: 100%;
  position: relative;
  display: flex;
  flex-direction: column;
}
/* No `overflow: hidden` here. At @container (max-width: 390px) the classic
   items table takes min-width: 440px and must stay scrollable by the
   .invoice-preview-scroll ancestor; clipping it here would hide the columns
   instead. Modern's edge-to-edge band therefore meets the frame with square
   corners, which is the cheaper trade. */

.invoice-preview > .invoice-tpl {
  flex: 1;
}
```

Then strip the panel padding out of `styles.css` entirely — do NOT retarget those selectors to `.invoice-tpl`. `invoice-templates.css` is imported after `styles.css`, so a `.invoice-tpl` padding rule left behind in `styles.css` would be overridden by the unconditional base rule in the new file and the responsive ladder would silently stop working. The new stylesheet already carries the whole ladder as `--tpl-block` / `--tpl-inline` overrides.

There are three `.invoice-page-shell--panel .invoice-preview { ... }` rules. Find them:

```bash
grep -n "invoice-page-shell--panel .invoice-preview {" apps/web/src/styles.css
```

Expected: three hits, at approximately lines 1836 (`min-height: 0; padding: 1.5rem; box-shadow: none;`), 1123 (`padding: 1.25rem;`) and 1181 (`padding: 1rem; font-size: 0.82rem;`).

- In the first, delete the `padding` declaration and keep the rest:

```css
.invoice-page-shell--panel .invoice-preview {
  min-height: 0;
  box-shadow: none;
}
```

- In the second and third, the whole rule is padding (plus a `font-size` in the third, which the new stylesheet's `@container (max-width: 390px)` block now carries). Delete both rules outright.

After this, `grep -n "invoice-page-shell--panel .invoice-preview" apps/web/src/styles.css` should show exactly one rule, and no `padding` anywhere in it.

Finally, in the classic-only rules between `.invoice-preview-top` and `.invoice-preview .preview-footer::before` (approximately lines 1782 to 1881), replace `var(--border-color)` with `var(--tpl-rule)`:

```bash
sed -i '' '1782,1881s/var(--border-color)/var(--tpl-rule)/g' apps/web/src/styles.css
```

Check the range first with `sed -n 1782,1881p apps/web/src/styles.css` and adjust the line numbers if the file has shifted. Only `.invoice-preview-addresses`, `.invoice-preview-notes` and `.preview-footer::before` should change.

- [ ] **Step 10: Typecheck and run all web tests**

Run from `apps/web`: `bunx tsc --noEmit -p tsconfig.json && bun test`
Expected: no type errors; all tests pass. Existing callers still pass `data`, `customer`, `business`, `currencySymbol` and compile because `template` is optional.

- [ ] **Step 11: Visual check**

Run `bun run dev:web` and `bun run dev:api` from the repo root, open an invoice in the viewer and the create page. The classic look should be unchanged except that the card stays paper-colored in dark mode. Check the side panel in History has no extra padding.

- [ ] **Step 12: Commit**

```bash
git add apps/web/src/templates/index.ts apps/web/src/templates/index.test.js apps/web/src/templates/ClassicTemplate.tsx apps/web/src/templates/invoice-templates.css apps/web/src/InvoicePreview.tsx apps/web/src/main.tsx apps/web/src/styles.css
git commit -m "feat(templates): registry, classic template and preview shell"
```

---

### Task 6: Modern template

**Files:**
- Create: `apps/web/src/templates/ModernTemplate.tsx`
- Modify: `apps/web/src/templates/invoice-templates.css` (append)
- Modify: `apps/web/src/templates/index.ts` (the `modern` entry)

**Interfaces:**
- Consumes: `InvoiceTemplateProps` from `./index`.
- Produces: `ModernTemplate: InvoiceTemplateComponent`.

- [ ] **Step 1: Component**

```tsx
// apps/web/src/templates/ModernTemplate.tsx
import type { InvoiceTemplateProps } from "./index";

/** Ink header band, cream type, filled table header. */
export function ModernTemplate({ view }: InvoiceTemplateProps) {
  return (
    <div className="invoice-tpl invoice-tpl--modern">
      <header className="modern-band">
        <div className="modern-band__from">
          {view.hasSender ? (
            <>
              <p className="modern-band__name">{view.from.heading}</p>
              {view.from.lines.map((line, i) => <p key={i} className="modern-band__line">{line}</p>)}
            </>
          ) : (
            <p className="modern-band__line modern-placeholder">Select a business</p>
          )}
        </div>
        <div className="modern-band__meta">
          <p className="modern-band__label">Invoice</p>
          <p className="modern-band__number">#{view.invoiceNumber}</p>
          <dl className="modern-band__dates">
            {view.issueDate && (<><dt>Issued</dt><dd>{view.issueDate}</dd></>)}
            {view.dueDate && (<><dt>Due</dt><dd>{view.dueDate}</dd></>)}
          </dl>
        </div>
      </header>

      <section className={`modern-parties${view.shipTo ? " modern-parties--two" : ""}`}>
        <div>
          <p className="modern-label">Bill to</p>
          {view.billTo ? (
            <>
              <p className="modern-strong">{view.billTo.name}</p>
              {view.billTo.address && <p className="modern-pre">{view.billTo.address}</p>}
              {view.billTo.email && <p>{view.billTo.email}</p>}
              {view.billTo.message && <p className="modern-note modern-pre">{view.billTo.message}</p>}
            </>
          ) : (
            <p className="modern-placeholder">Select a customer</p>
          )}
        </div>
        {view.shipTo && (
          <div>
            <p className="modern-label">Ship to</p>
            {view.shipTo.address ? (
              <p className="modern-pre">{view.shipTo.address}</p>
            ) : view.shipTo.sameAsBilling ? (
              <p className="modern-placeholder">Same as billing address</p>
            ) : null}
            {view.shipTo.gstNumber && <p className="modern-note">GST: {view.shipTo.gstNumber}</p>}
          </div>
        )}
        {view.from.message && (
          <div className="modern-parties__wide">
            <p className="modern-note modern-pre">{view.from.message}</p>
          </div>
        )}
      </section>

      <table className="modern-table">
        <thead>
          <tr>
            <th>Description</th>
            <th className="num">Qty</th>
            <th className="num">Price</th>
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {view.lines.map((line, i) => (
            <tr key={i} className="invoice-tpl__row">
              <td className={line.isPlaceholder ? "modern-placeholder" : undefined}>{line.description}</td>
              <td className="num">{line.quantity}</td>
              <td className="num">{line.unitPrice}</td>
              <td className="num modern-strong">{line.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="modern-totals">
        <div className="modern-totals__row"><span>Subtotal</span><span>{view.subtotal}</span></div>
        <div className="modern-totals__row"><span>Tax</span><span>{view.tax}</span></div>
        {view.showDiscount && <div className="modern-totals__row"><span>Discount</span><span>-{view.discount}</span></div>}
        <div className="modern-totals__total"><span>Total due</span><span>{view.total}</span></div>
      </section>

      {view.note && (
        <section className="modern-notes">
          <p className="modern-label">Notes</p>
          <p className="modern-pre">{view.note}</p>
        </section>
      )}

      <footer className="modern-footer">Thank you for your business.</footer>
    </div>
  );
}
```

- [ ] **Step 2: Styles**

Append to `invoice-templates.css`:

```css
/* ---------- Modern ---------- */
/* The one template that sets `padding` directly. It must stay edge-to-edge in
   every context, and the panel/responsive rules only set variables, so nothing
   competes with this declaration except the `.invoice-tpl` base rule, which
   appears earlier in the file. Children inset themselves by --tpl-inline, so
   they still narrow with the panel. */
.invoice-tpl--modern { padding: 0; }
.invoice-tpl--modern > * { padding-left: var(--tpl-inline); padding-right: var(--tpl-inline); }

.modern-band {
  background: var(--tpl-ink);
  color: var(--tpl-cream);
  padding-top: 2.25rem;
  padding-bottom: 2.25rem;
  display: flex;
  justify-content: space-between;
  gap: 2rem;
}
.modern-band__name { font-size: 1.35rem; font-weight: 700; letter-spacing: -0.01em; margin-bottom: 0.35rem; }
.modern-band__line { font-size: 0.82rem; opacity: 0.85; white-space: pre-line; }
.modern-band__meta { text-align: right; flex-shrink: 0; }
.modern-band__label { font-size: 0.7rem; letter-spacing: 0.14em; text-transform: uppercase; opacity: 0.7; }
.modern-band__number { font-size: 1.6rem; font-weight: 700; font-family: var(--tpl-mono); margin: 0.1rem 0 0.75rem; }
.modern-band__dates { display: grid; grid-template-columns: auto auto; gap: 0.25rem 1rem; font-size: 0.82rem; margin: 0; }
.modern-band__dates dt { opacity: 0.7; text-align: left; }
.modern-band__dates dd { margin: 0; font-weight: 500; }

.modern-parties { display: grid; grid-template-columns: 1fr; gap: 2rem; padding-top: 2.25rem; padding-bottom: 2rem; }
.modern-parties--two { grid-template-columns: 1fr 1fr; }
.modern-parties__wide { grid-column: 1 / -1; }
.modern-label { font-size: 0.7rem; letter-spacing: 0.14em; text-transform: uppercase; color: var(--tpl-muted); margin-bottom: 0.5rem; }
.modern-strong { font-weight: 600; color: var(--tpl-ink); }
.modern-pre { white-space: pre-line; }
.modern-note { font-size: 0.8rem; color: var(--tpl-muted); margin-top: 0.4rem; }
.modern-placeholder { color: var(--tpl-faint); font-style: italic; }

.modern-table th {
  background: var(--tpl-ink);
  color: var(--tpl-cream);
  font-size: 0.7rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  text-align: left;
  padding: 0.7rem 0.75rem;
}
.modern-table td { padding: 0.9rem 0.75rem; border-bottom: 1px solid var(--tpl-rule); vertical-align: top; }
.modern-table .num { text-align: right; font-variant-numeric: tabular-nums; }
.modern-table th:nth-child(2) { width: 10%; }
.modern-table th:nth-child(3), .modern-table th:nth-child(4) { width: 20%; }

.modern-totals { display: flex; flex-direction: column; align-items: flex-end; gap: 0.5rem; padding-top: 1.5rem; }
.modern-totals__row { display: flex; justify-content: space-between; width: 280px; color: var(--tpl-muted); }
.modern-totals__row span:last-child { color: var(--tpl-ink); font-weight: 500; font-variant-numeric: tabular-nums; }
.modern-totals__total {
  display: flex; justify-content: space-between; width: 280px;
  margin-top: 0.5rem; padding: 0.85rem 0.9rem;
  background: var(--tpl-ink); color: var(--tpl-cream);
  font-weight: 700; font-size: 1.05rem;
}

.modern-notes { padding-top: 2.5rem; }
.modern-footer {
  margin-top: auto;
  padding-top: 2rem; padding-bottom: 2rem;
  font-size: 0.75rem; color: var(--tpl-faint); text-align: center;
}
```

- [ ] **Step 3: Register**

In `index.ts`, import `ModernTemplate` and set the `modern` entry's `component: ModernTemplate`.

- [ ] **Step 4: Verify**

Run from `apps/web`: `bunx tsc --noEmit -p tsconfig.json && bun test src/templates`
Expected: clean. Then in the running app temporarily view an invoice with `?template=modern` is not wired yet, so instead check in the browser devtools console that no render error appears when the picker (Task 11) is added. For now the typecheck is the gate.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/templates/ModernTemplate.tsx apps/web/src/templates/invoice-templates.css apps/web/src/templates/index.ts
git commit -m "feat(templates): modern template"
```

---

### Task 7: Minimal template

**Files:**
- Create: `apps/web/src/templates/MinimalTemplate.tsx`
- Modify: `apps/web/src/templates/invoice-templates.css` (append)
- Modify: `apps/web/src/templates/index.ts` (the `minimal` entry)

- [ ] **Step 1: Component**

```tsx
// apps/web/src/templates/MinimalTemplate.tsx
import type { InvoiceTemplateProps } from "./index";

/** Whitespace, small caps, one hairline, a very large total. */
export function MinimalTemplate({ view }: InvoiceTemplateProps) {
  return (
    <div className="invoice-tpl invoice-tpl--minimal">
      <header className="minimal-head">
        <p className="minimal-number">{view.invoiceNumber}</p>
        <div className="minimal-dates">
          {view.issueDate && <p><span>Issued</span>{view.issueDate}</p>}
          {view.dueDate && <p><span>Due</span>{view.dueDate}</p>}
        </div>
      </header>

      <section className={`minimal-parties${view.shipTo ? " minimal-parties--three" : ""}`}>
        <div>
          <p className="minimal-label">From</p>
          {view.hasSender ? (
            <>
              <p className="minimal-strong">{view.from.heading}</p>
              {view.from.lines.map((line, i) => <p key={i} className="minimal-pre">{line}</p>)}
              {view.from.message && <p className="minimal-note minimal-pre">{view.from.message}</p>}
            </>
          ) : <p className="minimal-placeholder">Select a business</p>}
        </div>
        <div>
          <p className="minimal-label">To</p>
          {view.billTo ? (
            <>
              <p className="minimal-strong">{view.billTo.name}</p>
              {view.billTo.address && <p className="minimal-pre">{view.billTo.address}</p>}
              {view.billTo.email && <p>{view.billTo.email}</p>}
              {view.billTo.message && <p className="minimal-note minimal-pre">{view.billTo.message}</p>}
            </>
          ) : <p className="minimal-placeholder">Select a customer</p>}
        </div>
        {view.shipTo && (
          <div>
            <p className="minimal-label">Ship</p>
            {view.shipTo.address ? <p className="minimal-pre">{view.shipTo.address}</p>
              : view.shipTo.sameAsBilling ? <p className="minimal-placeholder">Same as billing</p> : null}
            {view.shipTo.gstNumber && <p className="minimal-note">GST {view.shipTo.gstNumber}</p>}
          </div>
        )}
      </section>

      <table className="minimal-table">
        <thead>
          <tr><th>Item</th><th className="num">Qty</th><th className="num">Price</th><th className="num">Amount</th></tr>
        </thead>
        <tbody>
          {view.lines.map((line, i) => (
            <tr key={i} className="invoice-tpl__row">
              <td className={line.isPlaceholder ? "minimal-placeholder" : undefined}>{line.description}</td>
              <td className="num">{line.quantity}</td>
              <td className="num">{line.unitPrice}</td>
              <td className="num">{line.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="minimal-totals">
        <div className="minimal-totals__small">
          <p><span>Subtotal</span>{view.subtotal}</p>
          <p><span>Tax</span>{view.tax}</p>
          {view.showDiscount && <p><span>Discount</span>-{view.discount}</p>}
        </div>
        <div className="minimal-totals__big">
          <p className="minimal-label">Total</p>
          <p className="minimal-total">{view.total}</p>
        </div>
      </section>

      {view.note && (
        <section className="minimal-notes">
          <p className="minimal-label">Notes</p>
          <p className="minimal-pre">{view.note}</p>
        </section>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Styles**

Append to `invoice-templates.css`:

```css
/* ---------- Minimal ---------- */
.invoice-tpl--minimal { --tpl-block: 3.5rem; --tpl-inline: 3rem; font-size: 0.85rem; }

.minimal-head { display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 3.5rem; }
.minimal-number { font-family: var(--tpl-mono); font-size: 0.95rem; letter-spacing: 0.08em; color: var(--tpl-muted); }
.minimal-dates { text-align: right; font-family: var(--tpl-mono); font-size: 0.78rem; }
.minimal-dates span { color: var(--tpl-faint); margin-right: 0.75rem; }

.minimal-parties { display: grid; grid-template-columns: 1fr 1fr; gap: 2.5rem; margin-bottom: 3.5rem; }
.minimal-parties--three { grid-template-columns: 1fr 1fr 1fr; }
.minimal-label { font-size: 0.65rem; letter-spacing: 0.2em; text-transform: uppercase; color: var(--tpl-faint); margin-bottom: 0.6rem; }
.minimal-strong { font-weight: 600; }
.minimal-pre { white-space: pre-line; }
.minimal-note { font-size: 0.78rem; color: var(--tpl-muted); margin-top: 0.4rem; }
.minimal-placeholder { color: var(--tpl-faint); font-style: italic; }

.minimal-table th {
  font-size: 0.65rem; letter-spacing: 0.2em; text-transform: uppercase; color: var(--tpl-faint);
  font-weight: 500; text-align: left; padding: 0 0 0.75rem;
}
.minimal-table td { padding: 0.8rem 0; vertical-align: top; }
.minimal-table .num { text-align: right; font-family: var(--tpl-mono); font-size: 0.8rem; font-variant-numeric: tabular-nums; }
.minimal-table th:nth-child(2) { width: 10%; }
.minimal-table th:nth-child(3), .minimal-table th:nth-child(4) { width: 20%; }

.minimal-totals { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 2rem; padding-top: 1.5rem; border-top: 1px solid var(--tpl-rule-strong); }
.minimal-totals__small p { font-family: var(--tpl-mono); font-size: 0.78rem; color: var(--tpl-muted); margin-bottom: 0.3rem; }
.minimal-totals__small span { display: inline-block; width: 6rem; color: var(--tpl-faint); }
.minimal-totals__big { text-align: right; }
.minimal-total { font-size: 2.4rem; font-weight: 600; letter-spacing: -0.03em; line-height: 1; font-variant-numeric: tabular-nums; }

.minimal-notes { margin-top: 3.5rem; color: var(--tpl-muted); }
```

- [ ] **Step 3: Register**

In `index.ts`, import `MinimalTemplate` and set the `minimal` entry's `component: MinimalTemplate`.

- [ ] **Step 4: Verify**

Run from `apps/web`: `bunx tsc --noEmit -p tsconfig.json && bun test src/templates`
Expected: clean.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/templates/MinimalTemplate.tsx apps/web/src/templates/invoice-templates.css apps/web/src/templates/index.ts
git commit -m "feat(templates): minimal template"
```

---

### Task 8: Bold template

**Files:**
- Create: `apps/web/src/templates/BoldTemplate.tsx`
- Modify: `apps/web/src/templates/invoice-templates.css` (append)
- Modify: `apps/web/src/templates/index.ts` (the `bold` entry)

- [ ] **Step 1: Component**

```tsx
// apps/web/src/templates/BoldTemplate.tsx
import type { InvoiceTemplateProps } from "./index";

/** Oversized wordmark, terracotta number and total, heavy weights. */
export function BoldTemplate({ view }: InvoiceTemplateProps) {
  return (
    <div className="invoice-tpl invoice-tpl--bold">
      <header className="bold-head">
        <p className="bold-wordmark">Invoice</p>
        <p className="bold-number">#{view.invoiceNumber}</p>
      </header>

      <section className="bold-meta">
        <div className={`bold-parties${view.shipTo ? " bold-parties--three" : ""}`}>
          <div>
            <p className="bold-label">From</p>
            {view.hasSender ? (
              <>
                <p className="bold-strong">{view.from.heading}</p>
                {view.from.lines.map((line, i) => <p key={i} className="bold-pre">{line}</p>)}
                {view.from.message && <p className="bold-note bold-pre">{view.from.message}</p>}
              </>
            ) : <p className="bold-placeholder">Select a business</p>}
          </div>
          <div>
            <p className="bold-label">Bill to</p>
            {view.billTo ? (
              <>
                <p className="bold-strong">{view.billTo.name}</p>
                {view.billTo.address && <p className="bold-pre">{view.billTo.address}</p>}
                {view.billTo.email && <p>{view.billTo.email}</p>}
                {view.billTo.message && <p className="bold-note bold-pre">{view.billTo.message}</p>}
              </>
            ) : <p className="bold-placeholder">Select a customer</p>}
          </div>
          {view.shipTo && (
            <div>
              <p className="bold-label">Ship to</p>
              {view.shipTo.address ? <p className="bold-pre">{view.shipTo.address}</p>
                : view.shipTo.sameAsBilling ? <p className="bold-placeholder">Same as billing</p> : null}
              {view.shipTo.gstNumber && <p className="bold-note">GST: {view.shipTo.gstNumber}</p>}
            </div>
          )}
        </div>
        <div className="bold-dates">
          {view.issueDate && <p><span className="bold-label">Issued</span>{view.issueDate}</p>}
          {view.dueDate && <p><span className="bold-label">Due</span>{view.dueDate}</p>}
        </div>
      </section>

      <table className="bold-table">
        <thead>
          <tr><th>Description</th><th className="num">Qty</th><th className="num">Price</th><th className="num">Amount</th></tr>
        </thead>
        <tbody>
          {view.lines.map((line, i) => (
            <tr key={i} className="invoice-tpl__row">
              <td className={line.isPlaceholder ? "bold-placeholder" : "bold-strong"}>{line.description}</td>
              <td className="num">{line.quantity}</td>
              <td className="num">{line.unitPrice}</td>
              <td className="num bold-strong">{line.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="bold-totals">
        <div className="bold-totals__rows">
          <p><span>Subtotal</span><span>{view.subtotal}</span></p>
          <p><span>Tax</span><span>{view.tax}</span></p>
          {view.showDiscount && <p><span>Discount</span><span>-{view.discount}</span></p>}
        </div>
        <div className="bold-total">
          <p className="bold-total__label">Total due</p>
          <p className="bold-total__amount">{view.total}</p>
        </div>
      </section>

      {view.note && (
        <section className="bold-notes">
          <p className="bold-label">Notes</p>
          <p className="bold-pre">{view.note}</p>
        </section>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Styles**

Append to `invoice-templates.css`:

```css
/* ---------- Bold ---------- */
.invoice-tpl--bold { --tpl-block: 2.75rem; --tpl-inline: 2.5rem; }

.bold-head { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 4px solid var(--tpl-ink); padding-bottom: 0.75rem; margin-bottom: 2rem; }
.bold-wordmark { font-size: 4rem; font-weight: 800; letter-spacing: -0.05em; line-height: 0.9; text-transform: uppercase; }
.bold-number { font-family: var(--tpl-mono); font-size: 1.25rem; font-weight: 700; color: var(--tpl-terracotta); }

.bold-meta { display: flex; justify-content: space-between; gap: 2rem; margin-bottom: 2.5rem; }
.bold-parties { display: grid; grid-template-columns: 1fr 1fr; gap: 2rem; flex: 1; }
.bold-parties--three { grid-template-columns: 1fr 1fr 1fr; }
.bold-dates { text-align: right; flex-shrink: 0; font-weight: 600; }
.bold-dates p { margin-bottom: 0.5rem; }
.bold-dates .bold-label { display: block; margin-bottom: 0.1rem; }
.bold-label { font-size: 0.7rem; letter-spacing: 0.16em; text-transform: uppercase; font-weight: 700; color: var(--tpl-terracotta); margin-bottom: 0.5rem; }
.bold-strong { font-weight: 700; }
.bold-pre { white-space: pre-line; }
.bold-note { font-size: 0.8rem; color: var(--tpl-muted); margin-top: 0.4rem; }
.bold-placeholder { color: var(--tpl-faint); font-style: italic; font-weight: 400; }

.bold-table th { font-size: 0.7rem; letter-spacing: 0.16em; text-transform: uppercase; font-weight: 800; text-align: left; padding: 0 0 0.6rem; border-bottom: 2px solid var(--tpl-ink); }
.bold-table td { padding: 0.9rem 0; border-bottom: 1px solid var(--tpl-rule); vertical-align: top; }
.bold-table .num { text-align: right; font-variant-numeric: tabular-nums; }
.bold-table th:nth-child(2) { width: 10%; }
.bold-table th:nth-child(3), .bold-table th:nth-child(4) { width: 20%; }

.bold-totals { display: flex; justify-content: flex-end; align-items: stretch; gap: 2rem; margin-top: 1.5rem; }
.bold-totals__rows { display: flex; flex-direction: column; justify-content: flex-end; gap: 0.4rem; min-width: 200px; }
.bold-totals__rows p { display: flex; justify-content: space-between; color: var(--tpl-muted); }
.bold-totals__rows span:last-child { color: var(--tpl-ink); font-weight: 600; font-variant-numeric: tabular-nums; }
.bold-total { background: var(--tpl-terracotta); color: #fffdf8; padding: 1rem 1.25rem; min-width: 220px; text-align: right; }
.bold-total__label { font-size: 0.7rem; letter-spacing: 0.16em; text-transform: uppercase; font-weight: 700; opacity: 0.85; }
.bold-total__amount { font-size: 1.9rem; font-weight: 800; letter-spacing: -0.03em; line-height: 1.1; font-variant-numeric: tabular-nums; }

.bold-notes { margin-top: 2.5rem; padding-top: 1.25rem; border-top: 1px solid var(--tpl-rule); }
```

- [ ] **Step 3: Register**

In `index.ts`, import `BoldTemplate` and set the `bold` entry's `component: BoldTemplate`.

- [ ] **Step 4: Verify**

Run from `apps/web`: `bunx tsc --noEmit -p tsconfig.json && bun test src/templates`
Expected: clean.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/templates/BoldTemplate.tsx apps/web/src/templates/invoice-templates.css apps/web/src/templates/index.ts
git commit -m "feat(templates): bold template"
```

---

### Task 9: Ledger template

**Files:**
- Create: `apps/web/src/templates/LedgerTemplate.tsx`
- Modify: `apps/web/src/templates/invoice-templates.css` (append)
- Modify: `apps/web/src/templates/index.ts` (the `ledger` entry)

- [ ] **Step 1: Component**

```tsx
// apps/web/src/templates/LedgerTemplate.tsx
import type { InvoiceTemplateProps } from "./index";

/** Dense bordered grid. Small type. Fits long item lists on one page. */
export function LedgerTemplate({ view }: InvoiceTemplateProps) {
  return (
    <div className="invoice-tpl invoice-tpl--ledger">
      <table className="ledger-header">
        <tbody>
          <tr>
            <td className="ledger-cell ledger-cell--from">
              <p className="ledger-label">From</p>
              {view.hasSender ? (
                <>
                  <p className="ledger-strong">{view.from.heading}</p>
                  {view.from.lines.map((line, i) => <p key={i} className="ledger-pre">{line}</p>)}
                  {view.from.message && <p className="ledger-note ledger-pre">{view.from.message}</p>}
                </>
              ) : <p className="ledger-placeholder">Select a business</p>}
            </td>
            <td className="ledger-cell ledger-cell--meta">
              <p className="ledger-title">Invoice</p>
              <table className="ledger-meta">
                <tbody>
                  <tr><th>No.</th><td>{view.invoiceNumber}</td></tr>
                  {view.issueDate && <tr><th>Issued</th><td>{view.issueDate}</td></tr>}
                  {view.dueDate && <tr><th>Due</th><td>{view.dueDate}</td></tr>}
                </tbody>
              </table>
            </td>
          </tr>
          <tr>
            <td className="ledger-cell">
              <p className="ledger-label">Bill to</p>
              {view.billTo ? (
                <>
                  <p className="ledger-strong">{view.billTo.name}</p>
                  {view.billTo.address && <p className="ledger-pre">{view.billTo.address}</p>}
                  {view.billTo.email && <p>{view.billTo.email}</p>}
                  {view.billTo.message && <p className="ledger-note ledger-pre">{view.billTo.message}</p>}
                </>
              ) : <p className="ledger-placeholder">Select a customer</p>}
            </td>
            <td className="ledger-cell">
              {view.shipTo ? (
                <>
                  <p className="ledger-label">Ship to</p>
                  {view.shipTo.address ? <p className="ledger-pre">{view.shipTo.address}</p>
                    : view.shipTo.sameAsBilling ? <p className="ledger-placeholder">Same as billing address</p> : null}
                  {view.shipTo.gstNumber && <p className="ledger-note">GST: {view.shipTo.gstNumber}</p>}
                </>
              ) : <p className="ledger-label">&nbsp;</p>}
            </td>
          </tr>
        </tbody>
      </table>

      <table className="ledger-items">
        <thead>
          <tr><th className="num">#</th><th>Description</th><th className="num">Qty</th><th className="num">Unit price</th><th className="num">Amount</th></tr>
        </thead>
        <tbody>
          {view.lines.map((line, i) => (
            <tr key={i} className="invoice-tpl__row">
              <td className="num ledger-muted">{i + 1}</td>
              <td className={line.isPlaceholder ? "ledger-placeholder" : undefined}>{line.description}</td>
              <td className="num">{line.quantity}</td>
              <td className="num">{line.unitPrice}</td>
              <td className="num">{line.amount}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><td colSpan={4} className="ledger-foot-label">Subtotal</td><td className="num">{view.subtotal}</td></tr>
          <tr><td colSpan={4} className="ledger-foot-label">Tax</td><td className="num">{view.tax}</td></tr>
          {view.showDiscount && <tr><td colSpan={4} className="ledger-foot-label">Discount</td><td className="num">-{view.discount}</td></tr>}
          <tr className="ledger-total"><td colSpan={4} className="ledger-foot-label">Total</td><td className="num">{view.total}</td></tr>
        </tfoot>
      </table>

      {view.note && (
        <div className="ledger-notes">
          <p className="ledger-label">Notes</p>
          <p className="ledger-pre">{view.note}</p>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Styles**

Append to `invoice-templates.css`:

```css
/* ---------- Ledger ---------- */
.invoice-tpl--ledger { --tpl-block: 2rem; --tpl-inline: 2rem; font-size: 0.78rem; line-height: 1.4; }

.ledger-header { border: 1px solid var(--tpl-ink); margin-bottom: 1.25rem; }
.ledger-cell { border: 1px solid var(--tpl-ink); padding: 0.75rem 0.9rem; vertical-align: top; width: 50%; }
.ledger-cell--meta { text-align: right; }
.ledger-title { font-size: 1.2rem; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; margin-bottom: 0.5rem; }
.ledger-meta { width: auto; margin-left: auto; font-family: var(--tpl-mono); font-size: 0.75rem; }
.ledger-meta th { text-align: right; color: var(--tpl-muted); font-weight: 500; padding: 0.1rem 0.75rem 0.1rem 0; }
.ledger-meta td { text-align: right; padding: 0.1rem 0; }
.ledger-label { font-size: 0.62rem; letter-spacing: 0.14em; text-transform: uppercase; color: var(--tpl-muted); margin-bottom: 0.35rem; }
.ledger-strong { font-weight: 700; }
.ledger-pre { white-space: pre-line; }
.ledger-note { font-size: 0.72rem; color: var(--tpl-muted); margin-top: 0.3rem; }
.ledger-muted { color: var(--tpl-muted); }
.ledger-placeholder { color: var(--tpl-faint); font-style: italic; }

.ledger-items th, .ledger-items td { border: 1px solid var(--tpl-ink); padding: 0.4rem 0.6rem; vertical-align: top; }
.ledger-items th { background: var(--tpl-cream); font-size: 0.62rem; letter-spacing: 0.14em; text-transform: uppercase; text-align: left; font-weight: 700; }
.ledger-items .num { text-align: right; font-family: var(--tpl-mono); font-variant-numeric: tabular-nums; }
.ledger-items th:nth-child(1) { width: 6%; }
.ledger-items th:nth-child(3) { width: 10%; }
.ledger-items th:nth-child(4), .ledger-items th:nth-child(5) { width: 18%; }
.ledger-items tbody tr:nth-child(even) td { background: #f7f3ea; }
.ledger-foot-label { text-align: right; color: var(--tpl-muted); font-size: 0.7rem; letter-spacing: 0.1em; text-transform: uppercase; }
.ledger-total td { font-weight: 700; background: var(--tpl-cream); }
.ledger-total .ledger-foot-label { color: var(--tpl-ink); }

.ledger-notes { margin-top: 1.25rem; border: 1px solid var(--tpl-ink); padding: 0.75rem 0.9rem; }
```

- [ ] **Step 3: Register**

In `index.ts`, import `LedgerTemplate` and set the `ledger` entry's `component: LedgerTemplate`.

- [ ] **Step 4: Verify**

Run from `apps/web`: `bunx tsc --noEmit -p tsconfig.json && bun test src/templates`
Expected: clean.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/templates/LedgerTemplate.tsx apps/web/src/templates/invoice-templates.css apps/web/src/templates/index.ts
git commit -m "feat(templates): ledger template"
```

---

### Task 10: Editorial template

**Files:**
- Create: `apps/web/src/templates/EditorialTemplate.tsx`
- Modify: `apps/web/src/templates/invoice-templates.css` (append)
- Modify: `apps/web/src/templates/index.ts` (the `editorial` entry)

- [ ] **Step 1: Component**

```tsx
// apps/web/src/templates/EditorialTemplate.tsx
import type { InvoiceTemplateProps } from "./index";

/** Centered serif header, double rules, cream paper, italic notes. */
export function EditorialTemplate({ view }: InvoiceTemplateProps) {
  return (
    <div className="invoice-tpl invoice-tpl--editorial">
      <header className="editorial-head">
        {view.hasSender ? (
          <>
            <h1 className="editorial-name">{view.from.heading}</h1>
            <p className="editorial-contact">{view.from.lines.join("  ·  ")}</p>
          </>
        ) : (
          <h1 className="editorial-name editorial-placeholder">Your business</h1>
        )}
      </header>

      <div className="editorial-rule" />

      <section className="editorial-meta">
        <p><span className="editorial-label">Invoice</span>{view.invoiceNumber}</p>
        {view.issueDate && <p><span className="editorial-label">Issued</span>{view.issueDate}</p>}
        {view.dueDate && <p><span className="editorial-label">Due</span>{view.dueDate}</p>}
      </section>

      <section className={`editorial-parties${view.shipTo ? " editorial-parties--two" : ""}`}>
        <div>
          <p className="editorial-label">Billed to</p>
          {view.billTo ? (
            <>
              <p className="editorial-strong">{view.billTo.name}</p>
              {view.billTo.address && <p className="editorial-pre">{view.billTo.address}</p>}
              {view.billTo.email && <p>{view.billTo.email}</p>}
              {view.billTo.message && <p className="editorial-note editorial-pre">{view.billTo.message}</p>}
            </>
          ) : <p className="editorial-placeholder">Select a customer</p>}
        </div>
        {view.shipTo && (
          <div>
            <p className="editorial-label">Shipped to</p>
            {view.shipTo.address ? <p className="editorial-pre">{view.shipTo.address}</p>
              : view.shipTo.sameAsBilling ? <p className="editorial-placeholder">Same as billing address</p> : null}
            {view.shipTo.gstNumber && <p className="editorial-note">GST: {view.shipTo.gstNumber}</p>}
          </div>
        )}
      </section>

      <table className="editorial-table">
        <thead>
          <tr><th>Description</th><th className="num">Qty</th><th className="num">Price</th><th className="num">Amount</th></tr>
        </thead>
        <tbody>
          {view.lines.map((line, i) => (
            <tr key={i} className="invoice-tpl__row">
              <td className={line.isPlaceholder ? "editorial-placeholder" : undefined}>{line.description}</td>
              <td className="num">{line.quantity}</td>
              <td className="num">{line.unitPrice}</td>
              <td className="num">{line.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="editorial-totals">
        <p><span>Subtotal</span><span>{view.subtotal}</span></p>
        <p><span>Tax</span><span>{view.tax}</span></p>
        {view.showDiscount && <p><span>Discount</span><span>-{view.discount}</span></p>}
        <div className="editorial-rule editorial-rule--tight" />
        <p className="editorial-total"><span>Total</span><span>{view.total}</span></p>
      </section>

      {(view.note || view.from.message) && (
        <section className="editorial-notes">
          {view.note && <p className="editorial-pre">{view.note}</p>}
          {view.from.message && <p className="editorial-pre editorial-note">{view.from.message}</p>}
        </section>
      )}

      <footer className="editorial-footer">With thanks</footer>
    </div>
  );
}
```

- [ ] **Step 2: Styles**

Append to `invoice-templates.css`:

```css
/* ---------- Editorial ---------- */
.invoice-tpl--editorial { background: #fbf6ea; --tpl-block: 3rem; --tpl-inline: 3rem; font-size: 0.88rem; }

.editorial-head { text-align: center; margin-bottom: 1.25rem; }
.editorial-name { font-family: var(--tpl-serif); font-weight: 500; font-size: 2.1rem; letter-spacing: -0.01em; line-height: 1.1; margin: 0 0 0.5rem; }
.editorial-contact { font-size: 0.78rem; color: var(--tpl-muted); letter-spacing: 0.02em; }

.editorial-rule { border-top: 1px solid var(--tpl-ink); border-bottom: 1px solid var(--tpl-ink); height: 3px; margin: 0 0 1.5rem; }
.editorial-rule--tight { margin: 0.6rem 0; width: 280px; margin-left: auto; }

.editorial-meta { display: flex; justify-content: center; gap: 2.5rem; margin-bottom: 2.75rem; font-family: var(--tpl-serif); font-size: 0.95rem; }
.editorial-label { font-family: var(--tpl-sans); font-size: 0.65rem; letter-spacing: 0.2em; text-transform: uppercase; color: var(--tpl-muted); margin-right: 0.6rem; display: inline-block; margin-bottom: 0.4rem; }

.editorial-parties { display: grid; grid-template-columns: 1fr; gap: 2rem; margin-bottom: 2.75rem; }
.editorial-parties--two { grid-template-columns: 1fr 1fr; }
.editorial-parties .editorial-label { display: block; }
.editorial-strong { font-family: var(--tpl-serif); font-size: 1.05rem; font-weight: 500; }
.editorial-pre { white-space: pre-line; }
.editorial-note { font-style: italic; color: var(--tpl-muted); font-size: 0.82rem; margin-top: 0.4rem; }
.editorial-placeholder { color: var(--tpl-faint); font-style: italic; }

.editorial-table th { font-family: var(--tpl-sans); font-size: 0.65rem; letter-spacing: 0.2em; text-transform: uppercase; color: var(--tpl-muted); font-weight: 500; text-align: left; padding: 0 0 0.6rem; border-bottom: 1px solid var(--tpl-ink); }
.editorial-table td { padding: 0.85rem 0; border-bottom: 1px dotted var(--tpl-rule-strong); vertical-align: top; }
.editorial-table .num { text-align: right; font-variant-numeric: tabular-nums; }
.editorial-table th:nth-child(2) { width: 10%; }
.editorial-table th:nth-child(3), .editorial-table th:nth-child(4) { width: 20%; }

.editorial-totals { margin-top: 1.5rem; margin-left: auto; width: 280px; }
.editorial-totals p { display: flex; justify-content: space-between; color: var(--tpl-muted); margin-bottom: 0.4rem; }
.editorial-totals p span:last-child { color: var(--tpl-ink); font-variant-numeric: tabular-nums; }
.editorial-total { font-family: var(--tpl-serif); font-size: 1.3rem; }
.editorial-total span { color: var(--tpl-ink) !important; }

.editorial-notes { margin-top: 3rem; text-align: center; font-style: italic; color: var(--tpl-muted); max-width: 32rem; margin-left: auto; margin-right: auto; }
.editorial-footer { margin-top: auto; padding-top: 2.5rem; text-align: center; font-family: var(--tpl-serif); font-style: italic; color: var(--tpl-faint); font-size: 0.9rem; }
```

- [ ] **Step 3: Register**

In `index.ts`, import `EditorialTemplate` and set the `editorial` entry's `component: EditorialTemplate`. Remove the "Tasks 6-10 replace" comment since all six now have their own component.

- [ ] **Step 4: Verify**

Run from `apps/web`: `bunx tsc --noEmit -p tsconfig.json && bun test src/templates`
Expected: clean.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/templates/EditorialTemplate.tsx apps/web/src/templates/invoice-templates.css apps/web/src/templates/index.ts
git commit -m "feat(templates): editorial template"
```

---

### Task 11: Template picker

**Files:**
- Create: `apps/web/src/templates/sample.ts`
- Create: `apps/web/src/components/TemplatePicker.tsx`
- Modify: `apps/web/src/templates/invoice-templates.css` (append)

**Interfaces:**
- Consumes: `INVOICE_TEMPLATES`, `InvoiceTemplateId`, `resolveTemplateId` from `../templates`; `buildInvoiceView` from `../lib/invoiceView`.
- Produces:

```ts
export const SAMPLE_INVOICE_VIEW: InvoiceView;   // templates/sample.ts
export interface TemplatePickerProps {
  value: string | undefined;
  onChange: (id: InvoiceTemplateId) => void;
  disabled?: boolean;
  disabledHint?: string;
  label?: string;             // default "Template"
}
export function TemplatePicker(props: TemplatePickerProps): ReactElement;
```

- [ ] **Step 1: Sample data**

```ts
// apps/web/src/templates/sample.ts
import { buildInvoiceView, type InvoiceView } from "../lib/invoiceView";

/** Static data for picker thumbnails. Realistic lengths so layouts show honestly. */
export const SAMPLE_INVOICE_VIEW: InvoiceView = buildInvoiceView({
  invoice: {
    invoiceNumber: "INV-0042",
    issueDate: "2026-09-03",
    dueDate: "2026-10-03",
    note: "Payment due within 30 days. Thank you.",
    taxCents: 0,
    discountCents: 0,
    lineItems: [
      { description: "Brand identity design", quantity: 1, unitPriceCents: 240000 },
      { description: "Website build, 5 pages", quantity: 1, unitPriceCents: 380000 },
      { description: "Hosting setup", quantity: 2, unitPriceCents: 15000 },
    ],
  },
  customer: {
    name: "Northwind Traders",
    billingAddress: "12 Harbour Street\nAuckland 1010",
    email: "accounts@northwind.example",
    showShippingAddress: false,
  },
  business: {
    name: "Studio Meridian",
    address: "4 Lantern Lane\nWellington 6011",
    email: "hello@meridian.example",
    phone: "+64 4 555 0199",
  },
  currencySymbol: "$",
});
```

- [ ] **Step 2: Picker component**

```tsx
// apps/web/src/components/TemplatePicker.tsx
import { INVOICE_TEMPLATES, resolveTemplateId, type InvoiceTemplateId } from "../templates";
import { SAMPLE_INVOICE_VIEW } from "../templates/sample";

export interface TemplatePickerProps {
  value: string | undefined;
  onChange: (id: InvoiceTemplateId) => void;
  disabled?: boolean;
  disabledHint?: string;
  label?: string;
}

// Thumbnail box in CSS px. The template renders at full A4 width and is
// scaled down with a transform, so the thumbnail is the real template and
// cannot go stale.
const THUMB_WIDTH = 132;
const THUMB_HEIGHT = 176;
const PAGE_WIDTH = 794;
const SCALE = THUMB_WIDTH / PAGE_WIDTH;

export function TemplatePicker({ value, onChange, disabled = false, disabledHint, label = "Template" }: TemplatePickerProps) {
  const selected = resolveTemplateId(value);

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const idx = INVOICE_TEMPLATES.findIndex((t) => t.id === selected);
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      onChange(INVOICE_TEMPLATES[(idx + 1) % INVOICE_TEMPLATES.length].id);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      onChange(INVOICE_TEMPLATES[(idx - 1 + INVOICE_TEMPLATES.length) % INVOICE_TEMPLATES.length].id);
    }
  };

  return (
    <div className="template-picker">
      <div className="template-picker__head">
        <span className="field-label">{label}</span>
        {disabled && disabledHint && <span className="template-picker__hint">{disabledHint}</span>}
      </div>
      <div
        className={`template-picker__strip${disabled ? " template-picker__strip--disabled" : ""}`}
        role="radiogroup"
        aria-label={label}
        onKeyDown={onKeyDown}
      >
        {INVOICE_TEMPLATES.map((entry) => {
          const Template = entry.component;
          const isSelected = entry.id === selected;
          return (
            <button
              key={entry.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              tabIndex={isSelected ? 0 : -1}
              disabled={disabled}
              title={entry.description}
              className={`template-thumb${isSelected ? " template-thumb--selected" : ""}`}
              onClick={() => onChange(entry.id)}
            >
              <span className="template-thumb__frame" style={{ width: THUMB_WIDTH, height: THUMB_HEIGHT }} aria-hidden="true">
                <span
                  className="template-thumb__page"
                  style={{ width: PAGE_WIDTH, transform: `scale(${SCALE})` }}
                >
                  <Template view={SAMPLE_INVOICE_VIEW} />
                </span>
              </span>
              <span className="template-thumb__name">{entry.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
```

Add `import type React from "react";` at the top for the `React.KeyboardEvent` type.

- [ ] **Step 3: Picker styles**

Append to `invoice-templates.css`:

```css
/* ---------- Picker ---------- */
.template-picker { margin-bottom: 1rem; }
.template-picker__head { display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; margin-bottom: 0.5rem; }
.template-picker__hint { font-size: 0.75rem; color: var(--text-tertiary); }
.template-picker__strip { display: flex; gap: 0.75rem; overflow-x: auto; padding: 0.25rem 0.25rem 0.5rem; }
.template-picker__strip--disabled { opacity: 0.6; }

.template-thumb {
  flex: 0 0 auto;
  display: flex; flex-direction: column; align-items: center; gap: 0.4rem;
  background: none; border: 0; padding: 0; cursor: pointer;
  color: var(--text-secondary); font: inherit; font-size: 0.75rem;
}
.template-thumb:disabled { cursor: not-allowed; }
.template-thumb__frame {
  display: block; overflow: hidden; position: relative;
  border-radius: 4px; border: 2px solid var(--border-color); background: #fffdf8;
  transition: border-color 120ms ease, box-shadow 120ms ease;
}
.template-thumb:hover:not(:disabled) .template-thumb__frame { border-color: var(--border-hover); }
.template-thumb--selected .template-thumb__frame { border-color: var(--ring); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ring) 25%, transparent); }
.template-thumb--selected .template-thumb__name { color: var(--text-main); font-weight: 600; }
.template-thumb:focus-visible .template-thumb__frame { outline: 2px solid var(--ring); outline-offset: 2px; }
.template-thumb__page { display: block; transform-origin: top left; pointer-events: none; }
/* The scaled page needs a full A4 height so short samples still fill the box. */
.template-thumb__page .invoice-tpl { min-height: 1123px; }
```

- [ ] **Step 4: Typecheck**

Run from `apps/web`: `bunx tsc --noEmit -p tsconfig.json`
Expected: clean.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/templates/sample.ts apps/web/src/components/TemplatePicker.tsx apps/web/src/templates/invoice-templates.css
git commit -m "feat(templates): template picker with live thumbnails"
```

---

### Task 12: PDF pipeline

**Files:**
- Modify: `apps/web/src/lib/pdf.ts` (whole file)
- Test: `apps/web/src/lib/pdf.test.js`
- Modify: `apps/web/package.json` (dependencies)

**Interfaces:**
- Consumes: `buildInvoiceView`, `resolveTemplate`, `loadBusinesses`, `currencySymbol`.
- Produces:

```ts
export interface RowRect { top: number; bottom: number }
export function sliceIntoPages(contentHeight: number, pageHeight: number, rows: RowRect[]): number[];
export async function generateInvoicePDF(invoice: any, business?: Business | null): Promise<void>;
```

- [ ] **Step 1: Swap dependencies**

Run from `apps/web`:

```bash
bun add html2canvas@^1.4.1
bun remove jspdf-autotable
```

Confirm `apps/web/package.json` lists `html2canvas` and no longer lists `jspdf-autotable`. `bun.lock` at the repo root changes too.

- [ ] **Step 2: Write the failing slicer tests**

```js
// apps/web/src/lib/pdf.test.js
import { describe, expect, test } from "bun:test";
import { sliceIntoPages } from "./pdf";

describe("sliceIntoPages", () => {
  test("short content is one page", () => {
    expect(sliceIntoPages(500, 1000, [])).toEqual([0]);
    expect(sliceIntoPages(1000, 1000, [])).toEqual([0]);
  });

  test("cuts at page height when no row straddles the cut", () => {
    expect(sliceIntoPages(2500, 1000, [{ top: 100, bottom: 200 }])).toEqual([0, 1000, 2000]);
  });

  test("nudges a cut up to the top of a straddling row", () => {
    const rows = [{ top: 950, bottom: 1050 }];
    expect(sliceIntoPages(1500, 1000, rows)).toEqual([0, 950]);
  });

  test("never cuts inside any row", () => {
    const rows = [];
    for (let top = 100; top < 3000; top += 70) rows.push({ top, bottom: top + 60 });
    const cuts = sliceIntoPages(3000, 1000, rows);
    for (const cut of cuts.slice(1)) {
      const inside = rows.find((r) => r.top < cut && r.bottom > cut);
      expect(inside).toBeUndefined();
    }
  });

  test("a row taller than a page is cut rather than looping forever", () => {
    const rows = [{ top: 100, bottom: 2500 }];
    expect(sliceIntoPages(2600, 1000, rows)).toEqual([0, 1000, 2000]);
  });

  test("never nudges above the previous cut", () => {
    // Second cut wants 2000; row 1500..2100 straddles; nudge to 1500 is fine.
    // Third cut wants 2500; row 1400..2600 would nudge below the previous cut (1500), so keep 2500.
    const rows = [{ top: 1400, bottom: 2600 }];
    const cuts = sliceIntoPages(3000, 1000, rows);
    for (let i = 1; i < cuts.length; i++) expect(cuts[i]).toBeGreaterThan(cuts[i - 1]);
  });
});
```

- [ ] **Step 3: Run to verify failure**

Run from `apps/web`: `bun test src/lib/pdf.test.js`
Expected: FAIL, `sliceIntoPages` is not exported.

- [ ] **Step 4: Rewrite pdf.ts**

Replace the whole file:

```ts
// apps/web/src/lib/pdf.ts
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { currencySymbol } from "./constants";
import { loadBusinesses, type Business } from "./business";
import { buildInvoiceView } from "./invoiceView";
import { resolveTemplate } from "../templates";

// A4 at 96dpi. The template stylesheet's print stage is this wide too.
const PAGE_WIDTH_PX = 794;
const PAGE_HEIGHT_PX = Math.round((PAGE_WIDTH_PX * 297) / 210); // 1123
const CAPTURE_SCALE = 2;
const A4_MM = { w: 210, h: 297 };

export interface RowRect {
  top: number;
  bottom: number;
}

/**
 * Where each PDF page starts, in CSS px from the top of the content. A cut
 * that would land inside a row moves up to that row's top, unless doing so
 * would not advance past the previous cut (a row taller than a page).
 */
export function sliceIntoPages(contentHeight: number, pageHeight: number, rows: RowRect[]): number[] {
  const cuts = [0];
  let last = 0;
  while (last + pageHeight < contentHeight) {
    let cut = last + pageHeight;
    const straddled = rows.find((r) => r.top < cut && r.bottom > cut);
    // Nudge up to the row's top so it prints whole — but only when the row
    // fits on a page at all. A row taller than a page can never be rescued,
    // and nudging to its top would push every later cut back to the same
    // place, emitting a run of near-empty pages.
    if (straddled && straddled.top > last && straddled.bottom - straddled.top <= pageHeight) {
      cut = straddled.top;
    }
    cuts.push(cut);
    last = cut;
  }
  return cuts;
}

/**
 * Resolve once React has committed the template into the stage. Bounded so a
 * render that never commits fails the capture instead of hanging the download.
 */
function waitForMount(stage: HTMLElement, maxFrames = 60): Promise<void> {
  return new Promise((resolve, reject) => {
    let frames = 0;
    const tick = () => {
      if (stage.querySelector(".invoice-tpl")) return resolve();
      if (++frames > maxFrames) return reject(new Error("Invoice template did not render"));
      requestAnimationFrame(tick);
    };
    tick();
  });
}

/** Row rectangles relative to the stage, for the slicer. */
function measureRows(stage: HTMLElement): RowRect[] {
  const stageTop = stage.getBoundingClientRect().top;
  return Array.from(stage.querySelectorAll<HTMLElement>(".invoice-tpl__row")).map((el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top - stageTop, bottom: r.bottom - stageTop };
  });
}

/**
 * Capture a mounted node into an A4 jsPDF document. Isolated so a server-side
 * renderer can replace this one function later without touching templates.
 */
async function renderNodeToPdf(stage: HTMLElement): Promise<jsPDF> {
  const rows = measureRows(stage);
  const contentHeight = stage.scrollHeight;

  const canvas = await html2canvas(stage, {
    scale: CAPTURE_SCALE,
    backgroundColor: "#ffffff",
    useCORS: true,
    logging: false,
    windowWidth: PAGE_WIDTH_PX,
  });

  const cuts = sliceIntoPages(contentHeight, PAGE_HEIGHT_PX, rows);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pxToMm = A4_MM.w / PAGE_WIDTH_PX;

  cuts.forEach((start, i) => {
    const end = i + 1 < cuts.length ? cuts[i + 1] : contentHeight;
    const sliceHeight = Math.max(1, end - start);

    const slice = document.createElement("canvas");
    slice.width = canvas.width;
    slice.height = Math.round(sliceHeight * CAPTURE_SCALE);
    const ctx = slice.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, slice.width, slice.height);
    ctx.drawImage(
      canvas,
      0, Math.round(start * CAPTURE_SCALE), canvas.width, slice.height,
      0, 0, slice.width, slice.height
    );

    if (i > 0) doc.addPage();
    doc.addImage(slice.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, A4_MM.w, sliceHeight * pxToMm);
  });

  return doc;
}

/**
 * `business` is the sender to use for an unsaved draft. A saved invoice carries
 * its own From snapshot, which always wins.
 */
export const generateInvoicePDF = async (invoice: any, business?: Business | null) => {
  let fallback = business ?? null;
  if (!fallback && !invoice.fromName && !invoice.businessId) {
    // Only reached for a draft with no sender passed in: resolve the account
    // default rather than printing a blank From block.
    const { businesses, defaultBusinessId } = await loadBusinesses();
    fallback = businesses.find((b) => b._id === defaultBusinessId) ?? businesses[0] ?? null;
  }

  const view = buildInvoiceView({
    invoice,
    business: fallback,
    currencySymbol: currencySymbol(invoice.currency),
  });
  const Template = resolveTemplate(invoice.template).component;

  // Off screen, real DOM, real stylesheet. Detached containers do not lay out.
  const stage = document.createElement("div");
  stage.className = "invoice-tpl-print-stage";
  document.body.appendChild(stage);
  const root = createRoot(stage);

  try {
    root.render(createElement(Template, { view }));
    // A bare setTimeout(0) is not a commit guarantee under React 18's
    // concurrent root — wait for the node to actually exist. fonts.ready then
    // keeps the first PDF of a session from being drawn in a fallback face.
    await waitForMount(stage);
    if (document.fonts?.ready) await document.fonts.ready;

    const doc = await renderNodeToPdf(stage);
    doc.save(`${invoice.invoiceNumber}.pdf`);
  } finally {
    root.unmount();
    stage.remove();
  }
};
```

- [ ] **Step 5: Run the slicer tests and typecheck**

Run from `apps/web`: `bun test src/lib/pdf.test.js && bunx tsc --noEmit -p tsconfig.json`
Expected: 6 tests pass. Typecheck clean. If `document.fonts` is flagged, `lib` already includes `DOM`; the optional chaining handles older browsers.

Two of the slicer tests are worth tracing by hand before you trust a green run:

- "a row taller than a page": rows `[{100, 2500}]`, page 1000. The row is 2400 tall, so the fits-on-a-page guard rejects the nudge every time and the cuts stay `[0, 1000, 2000]`. Without that guard the first cut would collapse to 100 and the PDF would emit a run of near-empty pages — that is the bug the guard exists for.
- "never nudges above the previous cut": rows `[{1400, 2600}]`, page 1000. Also taller than a page, so no nudge fires and the cuts are `[0, 1000, 2000]` — strictly increasing, which is all the test asserts.

- [ ] **Step 6: Manual PDF check**

With the dev servers running, open any saved invoice and click Download PDF. Open the file. Expected: one page that matches the on-screen classic preview, paper background, no dark theme colors even if the app is in dark mode. Then create an invoice with 40 line items and download it. Expected: two or more pages, and no row cut in half across the page boundary.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/lib/pdf.ts apps/web/src/lib/pdf.test.js apps/web/package.json bun.lock
git commit -m "feat(templates): render PDFs from the template component"
```

---

### Task 13: Wire the create and edit page

**Files:**
- Modify: `apps/web/src/CreateInvoice.tsx` (schema ~line 23, prefill type ~line 45, state ~line 74, loadData ~line 122, recurring payload ~line 310, invoice payload ~line 344, right column ~line 808)

**Interfaces:**
- Consumes: `TemplatePicker`, `INVOICE_TEMPLATE_IDS`, `resolveTemplateId`, `DEFAULT_TEMPLATE_ID` from `./templates`.

- [ ] **Step 1: Imports**

Add:

```ts
import { TemplatePicker } from "./components/TemplatePicker";
import { INVOICE_TEMPLATE_IDS, DEFAULT_TEMPLATE_ID, resolveTemplateId } from "./templates";
```

- [ ] **Step 2: Form field**

In `invoiceSchema`, after `note`:

```ts
  template: z.enum(INVOICE_TEMPLATE_IDS),
```

In `useForm` `defaultValues`, after `invoiceNumber: "",`:

```ts
      template: DEFAULT_TEMPLATE_ID,
```

Add to `InvoicePrefill` (optional, so the assistant may later suggest one):

```ts
  template?: string;
```

- [ ] **Step 3: Track whether the invoice being edited is still a draft**

Next to the other `useState` calls:

```ts
  // Template is frozen once an invoice is issued; the picker locks then.
  const [editingStatus, setEditingStatus] = useState<string>("draft");
  const templateLocked = Boolean(invoiceId) && editingStatus !== "draft";
```

In `loadData`, inside `if (inv) {` before `reset({`:

```ts
          setEditingStatus(inv.status ?? "draft");
```

and inside the `reset({ ... })` object, after `note: inv.note,`:

```ts
            template: resolveTemplateId(inv.template),
```

In the `else` branch for new invoices, after the `if (preferred) setValue("businessId", preferred._id);` line:

```ts
        // The account default pre-selects the picker. Classic when unset.
        setValue("template", resolveTemplateId(userRes.user?.defaultInvoiceTemplate));
```

and inside `if (prefill) {`, after the `note` line:

```ts
          if (prefill.template) setValue("template", resolveTemplateId(prefill.template));
```

- [ ] **Step 4: Payloads**

In `recurringPayload`, after `interval: recurringInterval,`:

```ts
            template: data.template,
```

In the invoice `payload`, after `note: data.note,`:

```ts
        template: data.template,
```

`pdfData` in `handleDownloadPDF` spreads `...data` from `allValues`, so it already carries `template`. `createdInvoiceData` spreads the payload, so the post-save Download PDF button does too.

- [ ] **Step 5: Picker above the preview**

Replace the right column:

```tsx
        {/* RIGHT COLUMN: PREVIEW */}
        <div className="preview-section preview-panel">
           <TemplatePicker
              value={watch("template")}
              onChange={(id) => setValue("template", id, { shouldDirty: true })}
              disabled={templateLocked}
              disabledHint="Template is locked once an invoice is issued"
           />
           <InvoicePreview
              data={allValues}
              customer={selectedCustomer}
              business={selectedBusiness}
              currencySymbol={symbol}
              template={allValues.template}
           />
        </div>
```

- [ ] **Step 6: Typecheck and try it**

Run from `apps/web`: `bunx tsc --noEmit -p tsconfig.json`
Expected: clean.

In the app: open Create Invoice. The picker shows six thumbnails with Classic selected. Click Bold; the preview re-renders in Bold. Save. Reopen the invoice for editing; Bold is still selected. Change the invoice status to Sent from the viewer, then edit again; the picker is greyed out with the lock hint. Download PDF from the create page after picking Ledger; the PDF is in Ledger.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/CreateInvoice.tsx
git commit -m "feat(templates): pick a template on the invoice form"
```

---

### Task 14: Wire the viewer and Settings

**Files:**
- Modify: `apps/web/src/ViewInvoice.tsx` (~line 333)
- Modify: `apps/web/src/Settings.tsx` (state ~line 21, loadSettings ~line 33, handleSave ~line 47, preferences grid ~line 125)

- [ ] **Step 1: Viewer passes the template**

In `ViewInvoice.tsx`, change the preview call to:

```tsx
         <InvoicePreview
           data={preparedInvoice}
           customer={customerData}
           currencySymbol={symbol}
           template={invoice.template}
         />
```

`handleDownload` calls `generateInvoicePDF(invoice)`, which reads `invoice.template` itself. Nothing else changes. Received invoices go through the same code, so the Inbox shows the sender's template.

- [ ] **Step 2: Settings default template**

In `Settings.tsx` add imports:

```ts
import { TemplatePicker } from "./components/TemplatePicker";
import { DEFAULT_TEMPLATE_ID, resolveTemplateId, type InvoiceTemplateId } from "./templates";
```

State, next to `defaultCurrency`:

```ts
  const [defaultTemplate, setDefaultTemplate] = useState<InvoiceTemplateId>(DEFAULT_TEMPLATE_ID);
```

In `loadSettings`, after the theme line:

```ts
      setDefaultTemplate(resolveTemplateId(res.user?.defaultInvoiceTemplate));
```

In `handleSave`, change the update call to:

```ts
      await usersApi.updateSettings({ defaultCurrency, theme: themeSelection, defaultInvoiceTemplate: defaultTemplate });
```

In the preferences `settings-grid`, after the Theme `settings-field` div, add:

```tsx
            <div className="settings-field settings-field--wide">
              <TemplatePicker
                label="Default invoice template"
                value={defaultTemplate}
                onChange={setDefaultTemplate}
              />
              <p className="settings-help">Pre-selected on new invoices. Each invoice can still pick its own.</p>
            </div>
```

Append to `invoice-templates.css` so the picker spans the grid:

```css
.settings-grid .settings-field--wide { grid-column: 1 / -1; }
```

- [ ] **Step 3: Typecheck and try it**

Run from `apps/web`: `bunx tsc --noEmit -p tsconfig.json`
Expected: clean.

In the app: Settings shows the picker. Choose Editorial and save. Open Create Invoice; Editorial is pre-selected. Open an existing Bold invoice in the viewer; it renders Bold, and Download PDF produces Bold. Open the History side panel; the preview has no extra padding and renders the invoice's template.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/ViewInvoice.tsx apps/web/src/Settings.tsx apps/web/src/templates/invoice-templates.css
git commit -m "feat(templates): viewer renders the saved template; default in Settings"
```

---

### Task 15: Full verification

**Files:** none new.

- [ ] **Step 1: All automated checks**

From the repo root:

```bash
bun test convex/lib
bunx tsc --noEmit -p convex/tsconfig.json
bunx tsc --noEmit -p apps/api/tsconfig.json
cd apps/web && bun test && bun run build
```

Expected: every test passes, every typecheck is clean, the Vite build succeeds. `bun run build` in `apps/web` runs `tsc -b` first, so it doubles as the strict web typecheck.

- [ ] **Step 2: Manual checklist**

With `bun run dev:web`, `bun run dev:api` and `bunx convex dev` running:

1. Each of the six templates renders on the create page in light theme, then in dark theme. Paper stays light in both.
2. Download a PDF from each template. Each PDF matches its preview.
3. A 40-line invoice downloads as two or more pages with no row split.
4. Edit an issued invoice: the picker is locked with the hint. Saving still works.
5. Settings default pre-selects on a new invoice.
6. A recurring schedule created with Ledger generates a Ledger invoice (set `generateFirstImmediately`, which the form already does).
7. A received invoice in the Inbox renders in the sender's template, and its PDF matches.
8. The History side panel preview has normal gutters.

- [ ] **Step 3: Record results**

Note any failure with the exact template and step in the PR description. Do not mark the plan complete with a failing item.

- [ ] **Step 4: Final commit if anything changed during verification**

```bash
git status --short  # confirm only files from this plan are staged
git add <only the files you touched>
git commit -m "fix(templates): verification follow-ups"
```

Then invoke `superpowers:finishing-a-development-branch`.
