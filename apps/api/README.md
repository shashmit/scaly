# Scaly API

The Express API validates inputs, supports the built-in assistant, and passes authenticated financial operations to Convex.

## Authentication

Workspace routes use `Authorization: Bearer <Clerk JWT>`. The web app requests a JWT from the Clerk `convex` template, and Convex independently verifies it and scopes each operation to the caller. The health endpoint is public.

`/api/mcp` uses a generated Scaly MCP key in the bearer header. The authenticated `/api/mcp-key` resource lets a signed-in user check, replace, or revoke that key. See the [MCP guide](../../docs/mcp.md) for client setup and the tool list.

## Routes

| Area | Endpoints |
| --- | --- |
| Health | `GET /api/health` |
| Customers | `GET /api/customers`, `POST /api/customers`, `GET`, `PATCH`, and `DELETE /api/customers/:id` |
| Businesses | `GET` and `POST /api/businesses`, `PATCH /api/businesses/:id`, plus actions for default, code rotation, and archiving |
| Connections | `GET` and `POST /api/connections`, `DELETE /api/connections/:id` |
| Invoices | `GET` and `POST /api/invoices`, `GET /api/invoices/history`, `GET /api/invoices/inbox`, `GET`, `PUT`, and `DELETE /api/invoices/:id`, plus status, send, and revise actions |
| PDF | `GET /api/documents/invoices/:id/pdf` |
| Recurring | `GET` and `POST /api/recurring`, `PATCH` and `DELETE /api/recurring/:id`, `POST /api/recurring/:id/generate` |
| Payments | `GET /api/payments/invoice/:invoiceId`, `POST /api/payments`, `POST /api/payments/report`, and payment report review routes |
| Dashboard | `GET /api/dashboard/metrics`, `GET /api/dashboard/analytics` |
| Assistant | `POST /api/ai/chat`, conversation routes, and invoice and recurring proposal confirmation |
| MCP | `POST /api/mcp` for Streamable HTTP requests, `GET`, `PUT`, and `DELETE /api/mcp-key` for key management |

Money fields ending in `Cents` use integer hundredths of the invoice currency. See the [financial workflows](../../docs/financial-workflows.md) for settlement, status, and retry behavior.

## Development

Set up [the API environment](.env.example), then run `bun run dev:api` from the repo root. The default port is 3001. Set `OPENROUTER_API_KEY` to enable the built-in AI routes.
