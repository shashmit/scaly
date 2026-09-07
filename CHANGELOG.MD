# Changelog

This document covers changes made since Friday, September 4, 2026 at 4:00 PM IST. It includes committed work and the current uncommitted working tree.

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
