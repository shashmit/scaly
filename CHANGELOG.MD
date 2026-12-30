# Changelog

This document covers changes made since Friday, September 4, 2026 at 4:00 PM IST. It includes committed work and the current uncommitted working tree.

## December 31, 2026 — Workspace redesign, connections removed

### Removed

- Sending invoices to another business inside Scaly: connect codes, connections, "Raised on me", and payment reports. Share the PDF instead. Nothing stored was deleted, and old inbox links open the invoice list.
- The "Paid" side of Analytics, which only counted invoices received that way.
- The `direction` filter in the MCP `list_invoices` tool.

### Changed

- Every signed-in screen is redesigned in the landing page's colours, light and dark. Lists sit on the page rather than in cards, and orange is reserved for money that is late.
- The dashboard opens with what you are owed and how much of it is late. The assistant sits below the figures.
- Invoices is one list with a status filter, a due date, and what is left on part-paid invoices. "By client" groups it.
- Customers shows the invoices and total billed for each client. It also says who is who: customers are the people you bill, and Business is your own business, the one you bill from.
- Monthly cash is drawn as columns. The smoothed line it replaces could dip below zero between quiet months.
- Rupees are the default currency. Accounts that never chose one in Settings now report in INR; saved choices are untouched.
- Trends against an empty month no longer read "+100%".
- Setup is a full-screen page, and the assistant opens beside your work instead of over it.
- On a phone, lists read as two-line rows and nothing scrolls sideways.

## December 30, 2026 — Landing page

- The headline sits in the sky of the poster, so the tram and road are no longer covered. "Create an account" leads; "Sign in" is in the header.
- Visitors can write an invoice on the page in any of the seven real templates, then follow that same invoice from draft to paid. Nothing they type is stored.
- Seven stacked feature cards became one section, and the page is about a quarter shorter.
- Removed the styles the old sections used, and retouched a flaw in the hero artwork.

## December 30, 2026 — Flow audit

### Fixed

- Refusals from the backend now reach the reader in production instead of a generic error.
- Automatic invoice numbers skip any number already typed by hand.
- An invoice that fails to load for editing shows an error with Retry, never a blank form that could overwrite it.
- Percentage tax rounds in decimal. The buyer's GST number still prints when ship-to is hidden.
- Editing a schedule in a short month no longer moves its billing day for good.
- Clearing a customer field saves, and editing a customer no longer pins their currency to USD.
- Archived businesses are listed and can be restored. Re-entering a connect code brings back a deleted customer.
- Chat drafts keep their currency and due date, and open even when the editor is already on screen.
- Lists refresh after a payment, ignore stale filter results, and "select all" covers only the rows shown.

### Changed

- An invoice with a reported payment waiting for an answer cannot be voided or revised until it is confirmed or rejected.
- The recipient's list reads a new `by_sent_to_user` index, so deploy Convex before the API and web app.

## Unreleased — December 2, 2026

### Scaly MCP

- Added a read-only Streamable HTTP MCP endpoint for invoice lists and details, customer lookup, and dashboard totals. Generate, replace, or revoke the access key in Settings.
- Updated the product guide to cover recurring drafts, connected payment reports, and MCP setup.

### Landing copy and blog

- Rewrote the landing page against what the product does today: seven templates, tax as a rate or amount, part payments and TDS, eight currencies, schedules that prepare drafts. Added an FAQ that says plainly what Scaly does not do (it does not email invoices or collect payments).
- Added a blog at `/blog` with ten guides on invoicing and getting paid. Each opens with a direct answer, ends with common questions, and is prerendered with BlogPosting, FAQPage and breadcrumb structured data.
- The blog is linked from the footer of every public page, not the header.
- The sitemap lists the blog, and the build writes `llms.txt` alongside it.

### Invoice templates redesign

- All seven templates (Classic, Modern, Minimal, Bold, Ledger, Editorial, Kami) are redrawn on shared parts (`templates/parts.tsx`), so every one prints the same fields the same way. Each leads with the amount due and the due date.
- Printed dates read "Nov 11, 2026" and carry the terms they imply ("Net 14"). A zero tax line is left out. Money is set as `$8,640.00`; an alphabetic currency code stays spaced (`CHF 1,200.00`). The server PDF follows the same rule.
- Classic now fits one A4 page for a short invoice; it used to spill onto a second.
- Multi-page PDFs keep a margin at the top and bottom of continuation pages, and every page is filled with the template's paper colour.
- Templates reflow on a phone instead of scrolling sideways.

### Invoice workspace redesign

- The invoice editor is one sheet (parties, line items, invoice settings, message and options) with a summary rail beside it: line totals, subtotal, tax, the amount due, dates, who is billed and the save action. The side-by-side live preview is replaced by **Preview invoice**, which shows the customer's copy and is where the template is chosen.
- Payment terms (Due on receipt, Net 7/14/30/60, or a custom date) drive the due date and follow the invoice date.
- Tax can be entered as a percentage of the subtotal, kept in step as lines change, or as a fixed amount. It is still stored as an amount; a saved amount that is a tidy percentage is shown as that rate.
- Discount is added on demand instead of sitting behind a shared tax-and-discount toggle.
- The open invoice uses the same header and rail: breadcrumb, title with status, quiet actions, and payments and activity drawn as the summary rail.

### Stability and operations

- Added CI (`.github/workflows/ci.yml`): tests, typecheck and the web build on every push and pull request.
- The exchange-rate job is an internal action. It was public, so anyone could trigger it. A failed fetch now fails the cron run instead of reporting success with stale rates.
- API errors are logged as structured JSON with a request id, returned as `x-request-id` and included in 5xx responses.
- Uncaught browser errors are reported to `POST /api/client-errors` and logged the same way. A crashed screen shows a recovery message instead of a blank page.
- The landing page, meta description and structured data no longer claim payment reminders or automatic sending, which the product does not do.

### Performance and SEO

- The landing page and manual no longer download the workspace. Entry JavaScript went from 298 kB to 88 kB gzipped.
- The landing page renders immediately instead of blanking while the auth library loads.
- Fonts are self-hosted and subset; the hero image is served as AVIF/WebP at two widths.
- Unknown URLs return a real 404 page. Workspace routes are served an empty shell (`app.html`) rather than the prerendered landing page.
- The sitemap carries `lastmod`. Hashed assets and fonts are cached long-term.

### Data layer

- The dashboard and sidebar read live from Convex (`lib/convexLive.ts`): figures update on their own when data changes, with no refetch on focus. Writes still go through the API.
- `getDashboardKpis` reads only open invoices' payments and the last two months of cash. The all-time total moved to `getAllTimeCash`, used by the assistant.
- `/api/dashboard/analytics` no longer recomputes the dashboard KPIs on every call.
- Web types derive from the Convex schema (`lib/types.ts`); the API client's read responses are typed.
- Deploy note: release the Convex functions and the API together (`getAllTimeCash` is new, `totals.totalRevenue` is gone).

### Invoicing

- An invoice opened from the dashboard, the assistant, a schedule or a payment report now uses the same workspace as one opened from the Invoices list: the document in one column, payments and activity beside it. The cramped dashboard split view is gone.
- Saving an invoice lands on the invoice itself instead of the dashboard. A draft's page shows **Edit**, **Download PDF** and **Issue invoice** directly; issuing and voiding ask for confirmation.
- The editor shows each line's amount and running totals, offers one-click payment terms, rejects a due date before the issue date beside the field, and asks before discarding typed work. Turning on **Repeat this invoice** hides the number and date fields a schedule ignores.
- The Invoices list can be narrowed by status (`/history?status=overdue`), and the Overdue, Outstanding and Not-yet-overdue dashboard tiles open it already filtered.
- Recent invoices rows open the invoice on click; **Edit** appears only on drafts.
- Invoice documents and PDFs print money with thousands separators (`$ 8,640.00`).
- A draft or void invoice no longer reads as "Outstanding" or "Settled" in its payments panel.

### Interface consistency

- Money and dates are formatted by one module (`lib/format.ts`); lists show `Oct 12, 2026` rather than raw ISO dates.
- Removed monospace and small uppercase labels from the app chrome, decorative eyebrows, resting shadows and chart gradients. Status pills, table headers and KPI labels are sentence case.
- Load failures and warnings share one `Notice` component with a retry action.
- KPI tiles fill their row and only say "vs last month" when the figure is a comparison.
- The sidebar keeps **Invoices** selected while creating, editing or viewing an invoice and on the received side.

## Unreleased — September 7, 2026

### Analytics and dashboard

- Split analytics into accessible **Received** and **Paid** tabs so incoming and outgoing cash are reported separately.
- Added received-cash KPIs, paid-cash KPIs, 12-month charts, monthly breakdowns, averages, trends, empty states, and reporting warnings.
- Added keyboard navigation for the analytics tabs using arrow, Home, and End keys.
- Added dashboard widgets for paid-this-month, payments made, average payment, and payment trend.
- Reworked the dashboard widget picker into **Money received**, **Money paid**, and **Invoices** groups with explicit selected states.
- Made received and paid dashboard widgets open the matching analytics tab.
- Added an explicit total-outstanding KPI value for the dashboard.

### Payment reporting and data integrity

- Added payer ownership and payer-currency snapshots to confirmed payments so outgoing-payment analytics remain historically accurate when exchange rates change.
- Added payer-focused payment indexes for bounded analytics queries.
- Added an idempotent, dry-run-first migration for attaching payer information to legacy payments.
- Preserved same-currency historical amounts at a 1:1 rate and surfaced warnings when old cross-currency payments cannot be converted safely.
- Ensured paid analytics counts only confirmed cash and excludes legacy unverified declarations.

### Mobile web navigation

- Replaced the mobile sidebar/drawer with a floating five-destination bottom dock for Dashboard, Customers, Invoices, Analytics, and Account.
- Moved Recurring into the Account sheet alongside Settings, Docs, and Sign out.
- Added correct active states for invoice detail routes, Recurring, Settings, and the Account sheet.
- Matched all five navigation buttons to the same size, baseline, and selected-state treatment.
- Added iOS notch and home-indicator safe-area support through `viewport-fit=cover` and CSS environment insets.
- Added Android-friendly back-button handling so the Account sheet closes before navigation changes.
- Hid the dock while the software keyboard is open without treating collapsing mobile browser chrome as a keyboard.
- Added compact-phone, landscape, dark-theme, reduced-motion, focus, and touch-target styling.

### Landing page

- Updated the hero examples for Indian customers with INR amounts, GST-inclusive invoice copy, UPI payment details, and locally relevant customer names.
- Updated the visible examples to use Kaveri Studio and Aarna Foods.
- Corrected repeated feature-card keys used by the landing-page list.

### Tests

- Added coverage for received-versus-paid analytics, payer currency snapshots, confirmed outgoing cash, and the legacy payer migration.
- Added coverage for dashboard widget grouping, paid trend widgets, and dashboard paid-data hydration.
- Added coverage for mobile navigation structure, active states, account-sheet contents, virtual-keyboard detection, and browser-history behavior.
- Added landing-page assertions for Indian currency, tax, payment, and customer examples.

## September 7, 2026 — QA infrastructure and customer updates

Commit: `8109442` — Add QA infrastructure and customer update tool

### Added

- Added typechecking, AI evaluation, authentication probing, and Playwright browser-flow infrastructure.
- Added QA configuration, setup, reporter, fixtures, assertions, tests, and operating documentation.
- Added an AI customer-update tool with schema validation for editable customer fields.
- Added shared filename normalization with automated tests.

### Changed

- Reworked authentication verification to run against isolated QA deployments.
- Improved currency detection in invoice proposals.
- Hardened invoice attachment, document, and PDF filename handling.
- Added QA scripts, dependencies, and ignored QA artifacts.

## September 5, 2026 — Production profile sync fix

Commit: `08645bc` — Set Clerk secret on Convex production during cutover

### Fixed

- Updated the production cutover script to configure the Clerk secret in Convex, fixing Settings profile-sync requests that returned HTTP 500 responses.

## September 5, 2026 — Financial workflows and account management

Commit: `a7669ee` — Add financial integrity workflows, account deletion, and shared PDF module

### Added

- Added invoice ledger, payment recording, payment confirmation, pending-payment reports, and invoice-history components.
- Added account deletion, deleted-account, profile, and sign-out flows in Settings.
- Added the documents API and shared invoice PDF and attachment modules.
- Added reusable pagination, invoice form, invoice grouping, activity, dashboard refresh, and dashboard data utilities.
- Added backend helpers for finance calculations, ledger entries, recurrence, customer totals, business addresses, Clerk profiles, and account cleanup.
- Added broad automated coverage across API routes, AI schemas and limits, web utilities, financial workflows, profiles, recurring invoices, and account deletion.

### Changed

- Consolidated received-invoice activity into the invoice workflow and removed the standalone Inbox screen.
- Updated invoice creation, viewing, history, customer, onboarding, recurring, settings, and dashboard experiences around the new financial workflows.
- Centralized invoice PDF generation so the API and web app share the same implementation.
- Strengthened authentication, validation, error handling, idempotency, and payment-integrity behavior across API and Convex operations.

## September 5, 2026 — Conversation history and dashboard chat

Commit: `cbf7757` — Add conversation history and dashboard chat entry point

### Added

- Added persistent AI conversation history with bounded context and Convex merge logic.
- Added reusable chat composer, conversation list, and transcript components.
- Added the dashboard hero as the primary starting point for invoice-assistant conversations.
- Added tests for conversation storage, chat rendering, dashboard suggestions, and settings behavior.

### Changed

- Removed the floating chat dock in favor of the dashboard entry point.
- Updated the application shell, sidebar, forms, analytics, onboarding, settings, and landing page for the new chat flow and responsive layout.
