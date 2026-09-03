# Invoice templates: six designs to pick from

**Date:** 2026-09-03
**Status:** Draft for review

## Problem

Every Scaly invoice looks the same. The on-screen preview is one hardcoded React component, and the PDF is a separate hand-drawn jsPDF routine that mirrors it. A user cannot make an invoice look like their brand, and any change to the look has to be made twice.

## Goal

The user picks one of six templates per invoice. The preview, the invoice viewer, the recipient's Inbox view and the downloaded PDF all show that template. A default template in Settings pre-selects the picker. Each template is built once, as a React component, and the PDF is produced from the same markup.

## Decisions already made

| Question | Decision |
|---|---|
| PDF fidelity | **PDF matches the chosen template.** The hand-drawn jsPDF code is replaced by an HTML-to-PDF capture of the same React component. |
| Where the choice lives | **Per invoice, with a user default.** Issued invoices keep the look they were issued with. Recurring schedules pin a template too. |
| What varies between templates | **Layout, type and a fixed palette per template.** No accent color control, no logo upload. |
| PDF mechanism | **Client-side capture** with html2canvas into jsPDF. Same download experience as today, no server changes. Text in the PDF is raster. |
| Roster | Classic (current), Modern, Minimal, Bold, Ledger, Editorial. |

## Non-goals (this iteration)

- Logo upload or brand color per business.
- Vector or selectable text in the PDF. The capture step is isolated so a server-side renderer can replace it later.
- Custom or user-authored templates.
- Changing the template of an invoice after it leaves draft.
- Emailing PDFs.

## The six templates

All six render the same content with the same rules as today: the sender snapshot wins over the live business, Ship To is dropped entirely when hidden, Bill To address obeys its toggle, and business and customer messages print under their blocks. Only presentation differs.

| Id | Name | Look |
|---|---|---|
| `classic` | Classic | The current layout, moved over unchanged. Default for every existing invoice and for accounts with no default set. |
| `modern` | Modern | Full-width ink (`#12173f`) header band holding business name, invoice number and dates in cream (`#f6e4be`) type. Table header row filled in the same ink. Sans-serif, tight, corporate. |
| `minimal` | Minimal | Almost no rules or fills. Small-caps labels, generous whitespace, a single hairline above a very large total. Numerals in a tabular monospace stack. |
| `bold` | Bold | Oversized "INVOICE" wordmark across the top. Terracotta (`#d4581c`) on the invoice number and the total block. Heavy weights, high contrast. |
| `ledger` | Ledger | Dense and gridded. Every table cell bordered, small type, compact spacing. Sender and customer in a two-column boxed header. Fits long line-item lists on one page. |
| `editorial` | Editorial | Centered serif header with the business name large, thin double rules, cream paper background, italic notes. |

Colors are fixed hex values from the existing brand palette. Templates do not read theme CSS variables, so a template looks the same in light and dark mode and inside the PDF capture. Fonts are the ones the app already loads.

## Data model

### `invoices`

Add one optional field:

```ts
template: v.optional(v.union(
  v.literal("classic"), v.literal("modern"), v.literal("minimal"),
  v.literal("bold"), v.literal("ledger"), v.literal("editorial")
)),
```

Optional so existing rows need no migration. Every reader treats absent as `classic`.

**Freezing rule.** `template` follows the sender snapshot rule in `invoices.update`: it may change while `status === "draft"`. Once the invoice has left draft, an update that supplies a different template throws the same style of error the sender and customer identity check throws. An update that omits `template` leaves it unchanged.

### `users`

Add `defaultInvoiceTemplate` with the same optional union. Absent means `classic`.

### `recurringInvoices`

Add `template` with the same optional union. Pinned when the schedule is created, like `businessId`. `processRecurring` copies it onto each generated invoice. When absent, generation falls back to the owning user's `defaultInvoiceTemplate`, then `classic`, and writes the resolved value onto the invoice so the invoice is self-describing.

### Received invoices

The recipient reads the same row, so the Inbox viewer and its PDF use the sender's template with no extra work.

## API

The template enum is defined once in the API as a zod enum and reused:

- `createInvoiceSchema` and the update schema in `apps/api/src/routes/invoices.ts`: `template` optional.
- `createRecurringSchema` in `apps/api/src/routes/recurring.ts`: `template` optional.
- The settings schema in `apps/api/src/routes/users.ts`: `defaultInvoiceTemplate` optional.
- The corresponding Convex mutations gain matching `v.union` validators and pass the value through. `users.updateSettings` writes it only when supplied, like `theme`.

No new routes. `GET /api/invoices/:id` and the list endpoints already return whole rows, so `template` flows to the client automatically.

## Web architecture

### Shared view model: `apps/web/src/lib/invoiceView.ts`

One function, `buildInvoiceView(input)`, turns either input shape into a single plain object that templates render from:

- **Draft input:** form values, the selected customer row, the selected business row, and the currency symbol. Prices arrive as decimal amounts.
- **Saved input:** an invoice row with its snapshots and line items. Prices arrive in cents.

It resolves the sender with the existing `senderFor` and `businessLines`, applies `showBillingAddress` and `showShippingAddress` (absent means show), decides whether Ship To shows "Same as billing address", and computes subtotal, tax, discount and total. Money is formatted once here. Today this logic lives twice, in the preview and in the PDF, with slightly different money handling. After this change it lives here only.

The view model type is exported so templates and tests share it.

### Registry: `apps/web/src/templates/index.ts`

```ts
export const INVOICE_TEMPLATES = [
  { id: "classic", name: "Classic", description: "...", component: ClassicTemplate },
  ...
] as const;
export type InvoiceTemplateId = (typeof INVOICE_TEMPLATES)[number]["id"];
export const DEFAULT_TEMPLATE: InvoiceTemplateId = "classic";
export function resolveTemplate(id: string | undefined | null) // unknown or absent -> classic entry
```

Everything that needs the list reads from here: the picker, Settings, the renderer, and the PDF. Adding a seventh template is one component file plus one registry line.

### Template components: `apps/web/src/templates/<Id>Template.tsx`

Each template is a pure function of the view model. No hooks, no fetching, no app CSS variables. Root element carries `invoice-tpl invoice-tpl--<id>`. Table rows carry `invoice-tpl__row` so the PDF slicer can measure them. `ClassicTemplate` is the current preview markup with its inline theme variables replaced by fixed palette values, so it renders identically inside the capture.

### Stylesheet: `apps/web/src/templates/invoice-templates.css`

One file, one class namespace per template. Imported once from `main.tsx`. Existing `.invoice-preview*` rules in `styles.css` that are purely about the classic look move here under the classic namespace; the rules about the side-panel gutters stay in `styles.css` because they are about the panel, not the template.

### Renderer: `apps/web/src/InvoicePreview.tsx`

Becomes a thin shell. Props are today's props plus `template?: string`. It builds the view model, resolves the template, and renders the component. The create page and the invoice viewer keep working with one new prop each.

### Picker: `apps/web/src/components/TemplatePicker.tsx`

Six thumbnails in a horizontal strip, each a fixed-size clipped box containing the real template component rendered with static sample data and scaled down with a CSS transform. Thumbnails cannot go stale because they are the template. Props: `value`, `onChange`, `disabled`, `disabledHint`. Keyboard accessible as a radio group.

Placement:

- **Create and edit page:** above the preview panel. Disabled with the hint "Template is locked once an invoice is issued" when the invoice being edited is not a draft.
- **Settings:** a "Default invoice template" row next to currency and theme. Saves through the existing settings call.
- **Recurring form:** the same picker. A schedule is created from the "Repeat this invoice" checkbox on the invoice form, not from `RecurringInvoices.tsx` (which only lists, pauses and edits existing schedules), so the one picker on the create page covers both cases and the chosen template is sent on the recurring payload.

### Preselection

| Context | Initial value |
|---|---|
| New invoice | user `defaultInvoiceTemplate`, else `classic` |
| Edit invoice | the invoice's own `template`, else `classic` |
| New recurring schedule | user `defaultInvoiceTemplate`, else `classic` |
| Viewer and Inbox | the invoice's own `template`, else `classic` |

## PDF pipeline: `apps/web/src/lib/pdf.ts`

`generateInvoicePDF(invoice, business?)` keeps its signature and its three callers: the create page, the invoice viewer and the bulk download loop in `App.tsx`. The body is replaced.

1. **Resolve.** Build the view model and resolve the template from `invoice.template`.
2. **Mount off screen.** Create a detached container positioned off screen at a fixed A4 width in CSS pixels (794px at 96dpi), with the template stylesheet in effect. Render the template into it with a dedicated React root. Wait for `document.fonts.ready`.
3. **Measure.** Read the bounding rectangles of every `.invoice-tpl__row` relative to the container, for the slicer.
4. **Capture.** html2canvas at scale 2.
5. **Paginate.** `sliceIntoPages(canvasHeight, pageHeight, rowRects)` returns cut positions. Each cut starts at a page-height multiple and is nudged up to the nearest row top if a row would otherwise be split. Each slice becomes one JPEG page in a jsPDF A4 document.
6. **Save** under the invoice number, as today.
7. **Unmount** the React root and remove the container, in a `finally`, so the bulk loop does not leak nodes.

The capture and paginate steps live in one function taking a DOM node and returning a jsPDF document. A future server-side renderer replaces that function only.

**Dependencies.** Add `html2canvas` to the web app. Keep `jspdf`. Remove `jspdf-autotable`, which has no remaining users.

## Error handling

- Unknown or absent template id anywhere: render classic. Never throw for presentation.
- Template change on a non-draft invoice: the API returns the mutation's error message. The picker is disabled in that state, so this only happens from a stale tab.
- html2canvas failure: `generateInvoicePDF` unmounts its off-screen stage in a `finally` and lets the error propagate, as the current jsPDF code does. The viewer and the bulk-download loop already surface it; the create page's post-save Download button discards it with `void`, which is pre-existing and out of scope here.
- Recurring schedule with a template id the registry no longer knows: the invoice stores whatever the schedule has, and rendering falls back to classic.

## Testing

Unit tests run with `bun test` in `apps/web`, matching the existing `*.test.js` style.

- `lib/invoiceView.test.js`: snapshot wins over live business, live business used when no snapshot, Ship To hidden drops the block, Ship To shown without a shipping address reads "Same as billing address" only when billing is shown, totals from cents and from decimals agree.
- `templates/index.test.js`: six entries with unique ids, `resolveTemplate` returns classic for `undefined`, `null`, `""` and an unknown id, every entry's component is a function.
- `lib/pdf.test.js`: `sliceIntoPages` with synthetic row rectangles never cuts inside a row, produces one page for short content, and never nudges a cut above the previous cut.
- Backend: a test on the pure freeze check extracted from `invoices.update` (draft allows change, non-draft rejects change, non-draft allows omission), and on the recurring template resolution order (schedule, then user default, then classic).

Manual check before merge, in the running app: every template on screen in light and dark theme, one PDF per template, a long invoice that spans two pages, an edited issued invoice showing the locked picker, and a received invoice in the Inbox.

## Files touched

| Area | Files |
|---|---|
| Schema and backend | `convex/schema.ts`, `convex/invoices.ts`, `convex/recurring.ts`, `convex/users.ts` |
| API | `apps/api/src/routes/invoices.ts`, `apps/api/src/routes/recurring.ts`, `apps/api/src/routes/users.ts`, one shared enum module |
| New web modules | `apps/web/src/lib/invoiceView.ts`, `apps/web/src/templates/index.ts`, six `apps/web/src/templates/*Template.tsx`, `apps/web/src/templates/invoice-templates.css`, `apps/web/src/components/TemplatePicker.tsx` |
| Changed web modules | `apps/web/src/InvoicePreview.tsx`, `apps/web/src/lib/pdf.ts`, `apps/web/src/CreateInvoice.tsx`, `apps/web/src/ViewInvoice.tsx`, `apps/web/src/Settings.tsx`, `apps/web/src/main.tsx`, `apps/web/src/styles.css`, `apps/web/package.json` |
