# Financial workflows

Convex is the authoritative boundary for money, dates, ownership, status transitions, and retry identities. API validation provides earlier feedback; it is not a substitute for backend validation.

## Invoice lifecycle

Drafts can be edited. Issuing or sending locks all invoice fields. Issued unpaid invoices may become overdue or void, but cannot return to draft. A payment can settle an issued unpaid invoice; setting `paid` directly is rejected. Paid and void states are terminal.

An unpaid invoice without settlements can be revised. The original becomes void and links to a new editable draft with a new invoice number. The replacement must be issued or sent separately. Invoices with settlements cannot be rewritten or voided, and neither can one with a reported payment still waiting to be confirmed or rejected. The owner can permanently delete an invoice in any state. Deletion removes its line items, payments, reports, events, and retry records, and unlinks any revision. The invoice also disappears from the recipient's records and its payments no longer count in reporting.

## Payments and TDS

The payer enters the amount being settled, a withholding percentage, an explicit base (remaining balance, subtotal, invoice total, or custom amount), date, method, and reference. Scaly computes the withheld amount and resulting cash amount. Rates are user-entered bookkeeping information; Scaly does not choose statutory rates or file tax returns.

For a 1,000 invoice settled with 10% withholding on 1,000, the ledger records 900 cash and 100 withholding. Both settle the balance; only 900 counts as cash received.

Both sides can adjust amounts, each behind an opt-in toggle. The invoice editor accepts tax as a fixed amount or a percentage of the subtotal, with an optional discount. The payment form shows the withholding rate and base when the payer selects **Deduct TDS**.

Under **Invoices → Raised on me → Payments reported to you**, the issuer sees the payer, invoice, cash paid, and TDS deducted, with Confirm and Reject actions.

Recipient reports remain pending until the issuer confirms them. Pending/rejected reports do not change balances or revenue. Owners may also record payments directly. Every recording/report requires a stable operation ID. Reusing a key with changed data is rejected. Confirmation is idempotent by report identity.

Amounts use the existing integer-cent representation across supported currencies. Decimal quantities and percentages are interpreted as decimal values and round half up once per line/withholding calculation. Payment dates use YYYY-MM-DD or UTC ISO timestamps and cannot be future dates relative to UTC.

Legacy `manual_adjustment` and `recipient_confirmed` entries retain their historical settlement effect but are labelled unverified, never displayed as confirmed cash. This release does not modify historical production records or infer proof of payment.

## Reporting

Receivables subtract confirmed cash, withholding and retained legacy settlements. Cash collections use payment dates, not invoice issue dates. A payment stores its original currency, reporting currency, conversion rate and converted cash amount when a rate is available. Issuance also snapshots a receivable conversion rate.

Refreshing rates cannot restate saved cash reporting amounts. Missing historical rates or changing the reporting currency can leave records without a usable snapshot; warnings identify that totals exclude those amounts. Historical rates must not be fabricated by backfilling today's rate. Legacy unverified entries are excluded from cash reports with a warning.

## Recurring generation and AI

Recurring schedules retain the original calendar day (January 31 → February 28 → March 31), pinned sender/template, tax and discount. Dates are UTC. An explicit false immediate-generation option is respected. A bounded scanner queues isolated transactions, generates at most one catch-up draft per schedule per daily scan, and guards each occurrence with its expected run date. The user issues or sends each draft after review. Failed schedules pause with a visible error; no partial invoice commits.

AI confirmation atomically resolves/creates the customer, creates the invoice, records its event and persists the operation identity. A retry returns the original invoice. New clients use the proposal message ID; the API supports older clients with a deterministic request hash. Per-user AI quotas are stored transactionally in Convex, defaulting to ten requests per minute. Set `AI_RATE_LIMIT_PER_MINUTE` in the Convex environment to configure the trusted limit.

## PDFs and navigation

The web app's "Download PDF" captures the invoice's own template component (the same one the preview renders) off screen with html2canvas, so downloads match the on-screen invoice in all seven templates. Pages are images, so their text is not selectable. The authenticated `/api/documents/invoices/:id/pdf` endpoint still produces a searchable text PDF from a shared print layout for API consumers; only the issuer and addressed recipient can access it, and it is not pixel-identical to the templates. Embedded fonts support Latin, Greek, Cyrillic and the supported currency symbols. Unsupported scripts fail explicitly rather than producing missing text.

Invoice creation, detail, edit, and both history tabs have deep-linkable workspace URLs. Dashboard and sidebar data update through Convex subscriptions. Business caches are scoped to the signed-in account.

## Business addresses

Business forms provide billing and shipping addresses, with a persistent “Same as billing” option. The legacy `address` field remains a billing alias for older clients; existing records resolve it without a destructive migration. Both addresses are copied into each connected party's customer record. Address edits update active connections atomically, while revoked connections retain their last shared details until reconnection. Other customer preferences and issued invoice snapshots remain untouched. Deploy the Convex schema/functions with the API and web changes before using these fields.

## Account deletion

Settings offers account deletion after typing exactly `delete my account`. The authenticated user row receives an immutable `deletedAt` timestamp; invoices, payments and customer records remain stored. After that commit, the API permanently deletes the verified caller's Clerk identity using its existing Clerk secret. A missing Clerk identity (404) counts as success on retries; other Clerk failures return 503 and keep app access disabled with an explicit finish-deletion retry. There is no background retry: the user must retry if Clerk is unavailable. Success is reported only after Clerk deletion completes. The app clears its business cache and signs out only after this completion; incomplete deletion remains retryable even after signing in again. Active tokens lose backend access, provisioning and Clerk profile updates cannot reactivate the tombstone, and recurring invoice creation rejects deleted owners. Same-email signup provisions a fresh user under the new Clerk ID, without access to retained records; late webhooks for the old ID cannot affect it. This is soft deletion of application records, permanent deletion of the sign-in identity, not financial-data erasure or recovery.

## Verification and rollout

Profile settings edit first/last name and display verified email through the authenticated API and a Convex action. Profile photos are neither displayed nor accepted for upload, and Clerk photo URLs are no longer mirrored. Configure `CLERK_SECRET_KEY` in the Convex deployment as well as the API before releasing this change. Never put it in frontend variables. The action fetches the authoritative Clerk response and persists a timestamped mirror; signed `user.created` and `user.updated` webhooks use the same mapping. Ensure those webhook subscriptions and `CLERK_WEBHOOK_SECRET` are configured. Only the verified primary email is mirrored; email editing is not exposed. Older webhook events and token claims cannot replace a newer mirror, and deleted rows cannot reactivate. Settings reload repairs a failed mirror sync. Sync also disables Clerk's per-user frontend self-deletion flag, preserving the API's server-side deletion flow; existing users receive this restriction when they next sync their profile. To enforce this globally before that first sync, disable user self-deletion in the Clerk instance settings. No bulk identity changes are performed here.

Run `bun install --frozen-lockfile`, `bun test`, `bun run typecheck`, and `bun run build:web`. PDF extraction tests require Poppler's `pdftotext` executable. All test records are synthetic.

Deploy Convex functions/schema and the matching API/web release together: payment recording now requires operation IDs, recipient payment marking has been replaced with reporting, and the payment detail response includes balances/reports/events. Existing fields remain schema-compatible; new snapshot fields are optional. The new event, report, operation and quota tables start empty. No production deployment or historical backfill is performed by this change.
