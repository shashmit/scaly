# Verification with synthetic data

Run deterministic checks on every change:

```sh
bun install --frozen-lockfile
bun test
bun run typecheck
bun run qa:typecheck
bun run build:web
```

Live checks are separate commands. Missing configuration or an incomplete run exits nonzero; it is never reported as a pass. Existing production configuration is not a QA deployment.

## Live AI currency evaluations

```sh
bun run qa:ai
```

`bun run qa:verify` runs deterministic tests and both type checks before the live evaluation. Browser and auth deployment checks remain explicit separate commands because they require isolated infrastructure.

This command runs from `apps/api`, so it uses the same locally configured OpenRouter key and model as the API. It does not connect to Convex. The production prompt and tool definitions are exercised with synthetic customer/business lookups; mutations are disabled. No credentials need to be pasted into a terminal command or chat.

Install Poppler (`pdftoppm`) first. `bun run qa:fixtures` generates three one-page synthetic PDFs and PNG renders under `.qa-artifacts/fixtures`. Currency appears only as ₹, € or $; fixture filenames supplied to the model do not reveal the intended answer.

The suite checks PDF rupee extraction, PNG euro extraction, ambiguous dollar image and prompt clarification, symbol-bearing text prompts, reuse of actual extracted history, a quantity edit, and an explicit EUR override. The persisted-text-only follow-up matches production conversation history. Assertions inspect actual proposals and numeric amounts, not just claims in the assistant's text.

Each invocation permits at most 24 provider requests, 700 output tokens per request, three tool steps per turn, no SDK retries, and a 45-second timeout per turn. This is a request/output-token budget, not a guaranteed dollar cap; pricing and document input tokens depend on the configured provider. Review `.qa-artifacts/ai-eval.json` for actual usage and results. Only synthetic responses are saved. The targeted diagnostic command `bun run --cwd apps/api src/lib/ai/evals/live.ts --dollar-only` uses the same bounds and writes `ai-eval-dollar.json`.

Do not run the live suite repeatedly to hide a failed case. Keep the first failure, investigate it, and identify any changed prompt/model before rerunning. A passing sample is evidence for those cases, not a guarantee of all future model behavior.

## Signed-in browser QA

Provision an isolated Scaly frontend/API and Convex deployment, with a Clerk **development** instance and the `convex` JWT template configured. Enable email/password sign-in and create two disposable users with distinct `+clerk_test` email addresses. This suppresses Clerk test email delivery. The runner signs in through the actual UI and uses Clerk's testing token only to bypass bot detection; it does not mock authentication or API routes.

Configure these names in a local ignored `.env.qa` file or a secret manager (values must stay out of source control and reports):

- `QA_ISOLATED=1`
- `QA_BASE_URL`: isolated frontend/API origin; never the production site.
- `QA_CONVEX_URL`: the matching isolated backend.
- `QA_CLERK_PUBLISHABLE_KEY`, `QA_CLERK_SECRET_KEY`: development keys for that frontend.
- `QA_OWNER_EMAIL`, `QA_OWNER_PASSWORD`
- `QA_OTHER_EMAIL`, `QA_OTHER_PASSWORD`

Then run:

```sh
bunx playwright install chromium
bun --env-file=.env.qa run qa:browser
```

The project setup fails before opening a browser if configuration is missing. The flow verifies both real logins and matching API/Convex identities; creates a temporary sender business; adds and edits a customer through the form; reloads to verify persistence; attaches a synthetic PDF; checks INR extraction and the draft; confirms it; reloads the invoice; verifies the browser UUID download; and checks that the second account cannot read the customer/invoice/PDF or edit the customer.

The flow makes two live chat requests and has no test retries. To impose a provider spending cap for the browser environment, provision its API with a budget-limited QA provider key. The standalone evaluation request cap does not govern the separately deployed API.

Cleanup targets only the invoice/customer created in the run, archives its temporary business, and restores the onboarding setting. Synthetic chat history and archived business records remain in the disposable deployment. Interrupted or failed requests may leave additional synthetic records; reset that deployment separately when needed. There are no automatic account deletions or broad cleanup operations.

Login sessions remain in memory. The metadata-only reporter intentionally excludes raw Playwright errors, traces, request headers, screenshots and saved authentication state. Results are in `.qa-artifacts/browser-report.json`. For local debugging, add narrowly scoped assertions/step labels; do not enable credential-bearing traces in CI.

Reference: [Clerk's Playwright testing setup](https://clerk.com/docs/guides/development/testing/playwright/overview).

## Anonymous access probe

Use a short-lived `QA_OWNER_TOKEN` issued from the disposable owner's Clerk `convex` template, configured locally without displaying it. The runner also requires `QA_ISOLATED=1` and `QA_CONVEX_URL`.

```sh
bun --env-file=.env.qa run qa:auth
```

The probe first requires a successful authenticated query and a readable synthetic customer fixture. It then tests anonymous reads and update/delete operations against that fixture. Only the known unauthenticated error is accepted; network, timeout, missing-function and validation errors fail verification. `users.me` alone may return null. An empty list or successful mutation is a failure, even if its result is undefined.

No hard-coded customer IDs, anonymous provisioning, account settings writes, or production deletion probes remain. Anonymous creation and cross-account mutation denial are covered in `scripts/qa/authIntegration.test.ts` using an in-memory Convex backend. The live probe prints operation names and verdicts only, suppresses Convex logging, and attempts fixture cleanup under the authenticated owner. Exit 0 means the selected probes passed; exit 1 means failure/incomplete verification; exit 2 means missing setup.
