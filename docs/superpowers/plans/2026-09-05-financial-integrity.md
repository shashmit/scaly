# Financial integrity implementation plan

Goal: implement the user-approved financial correctness, withholding, reliability, navigation and PDF improvements.

Architecture: Convex owns validation, invoice lifecycle, payments, immutable reporting snapshots and audit events. Express authenticates and forwards. The UI displays cash and withholding separately; recipient payment reports require issuer confirmation.

## Decisions

- Issued documents are immutable. Drafts may be edited/deleted. Unsettled issued invoices may be replaced atomically with a linked draft; the old invoice is retained as void. Paid invoices require a future explicit refund/credit workflow, never destructive rewriting.
- Payment settlement = cash + withholding. Withholding percentages and bases are entered by the user; no tax-law rate is inferred. Pending reports do not affect balances or cash reporting.
- Money uses the existing cents representation. Fractional quantities round half up per line; integer cents and real dates are validated in Convex.
- Payment FX snapshots are saved in the owner's reporting currency. Legacy missing snapshots are disclosed, not reconstructed with current rates.
- Existing schema fields remain compatible; additions are optional or new tables. No production migrations or deployment in this task.

## Tasks

- [x] Financial helpers and backend regression tests: lock lifecycle, validate amounts/dates/currency, subtract settlements, use payment dates, implement payment reports/confirmation and events.
- [x] Retry-safe atomic AI confirmation and persisted quotas; recurrence ownership, anchored dates and bounded batches.
- [x] Invoice editor tax/discount controls and payment/withholding UI (invoice_ui agent).
- [x] URL navigation, split loading responsibilities and invalidation (navigation agent).
- [x] Searchable shared/server PDF rendering (pdf agent).
- [x] Integrate API contracts, run backend/frontend tests and type checks; inspect complete diff and document rollout limits.

Review: resolved independent findings on required direct-mutation retry IDs, undeletable revision links, and explicit legacy unverified settlement presentation. See `docs/financial-workflows.md` for deployment compatibility and historical-data limitations. Concurrent edits to landing/onboarding/settings outside this task were preserved.

## Verification

Use synthetic fixtures only. Regressions: paid edits and reopening rejected; 100000 invoice less 60000 cash leaves 40000; prior-month invoice collected this month appears this month; 90000 cash + 10000 withholding settles 100000; cross-user calls fail; duplicates do not duplicate payments/invoices; failed atomic confirmation leaves no customer; January 31 recurrence retains month-end anchor; past cash reports do not move when rates refresh; long PDFs preserve searchable text.
