# Scaly

Scaly is invoicing and payment tracking for freelancers and small teams. Create an invoice by hand or ask the assistant for a proposal. Issue it, share a PDF or deliver it to a connected Scaly business, then record cash and any withholding against the balance.

## What Scaly does

- **Invoices and customers.** Bill from multiple business profiles in eight currencies. Set payment terms, tax, and discounts. Preview and export one of seven PDF templates.
- **Payments and reporting.** Record full or partial payments with TDS. Check outstanding balances and review confirmed cash received or paid across the past 12 months.
- **Connected businesses.** Exchange invoices inside Scaly and confirm payment reports submitted by recipients. Share PDFs yourself when invoicing customers outside Scaly.
- **Recurring billing.** Schedule drafts for review and issuance. A schedule can run weekly, monthly, quarterly, every six months, or yearly.
- **AI.** Propose invoices and recurring schedules, extract details from a PDF or image, and ask questions about invoice activity. Use [Scaly MCP](docs/mcp.md) to give your own AI client read-only access to supported records.

## Develop locally

The Bun workspace contains a React and Vite web app (`apps/web`), an Express API (`apps/api`), and the Convex backend (`convex`). Clerk supplies identity. The API uses the Vercel AI SDK with OpenRouter for the built-in assistant.

1. Install dependencies with `bun install --frozen-lockfile`.
2. Set up a Convex deployment and a Clerk JWT template named `convex` with audience `convex`. Set `CLERK_JWT_ISSUER_DOMAIN` in the Convex deployment and start `bun run convex:dev`.
3. In `apps/web/.env.local`, set `VITE_CONVEX_URL` and `VITE_CLERK_PUBLISHABLE_KEY`. Vite proxies `/api` to port 3001 in development.
4. Copy [the API environment example](apps/api/.env.example) to `apps/api/.env.local`, then set `CONVEX_URL` and `CLERK_SECRET_KEY`. Set `OPENROUTER_API_KEY` to enable the built-in assistant. The rest of the app, including MCP, works without that key.
5. Run `bun run dev:api` and `bun run dev:web` in separate terminals.

Run `bun test`, `bun run typecheck`, and `bun run build:web` to verify changes. See [QA and live verification](docs/qa.md) for prerequisites and isolated test setup.

## Documentation

- [Product guide](https://www.scaly.site/document)
- [Scaly MCP setup and tools](docs/mcp.md)
- [REST API](apps/api/README.md)
- [Financial workflows](docs/financial-workflows.md)
- [Original SaaS plan](docs/saas-invoicing-plan.md)

## License

MIT
