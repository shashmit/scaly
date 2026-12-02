# Scaly MCP

Scaly exposes four read-only tools over Model Context Protocol (MCP). You can use them to ask an AI client about invoices, customer names, and dashboard totals.

The [public MCP guide](https://www.scaly.site/document/mcp) includes copyable client configuration, request examples, and troubleshooting.

## Connect

1. Sign in to Scaly and go to **Settings → Scaly MCP → Generate key**. Copy the key when it appears. Scaly stores a digest and displays the plaintext only when it creates the key.
2. Add a remote **Streamable HTTP** server in a client that accepts custom bearer authentication. Use `https://www.scaly.site/api/mcp` on the hosted app or `http://localhost:3001/api/mcp` when running the API locally.
3. Set the request header `Authorization: Bearer YOUR_SCALY_MCP_KEY`. Use your client’s secret or environment-variable support to store the key.

For Codex, make `SCALY_MCP_KEY` available to the Codex process and add this configuration.

```toml
[mcp_servers.scaly]
url = "https://www.scaly.site/api/mcp"
bearer_token_env_var = "SCALY_MCP_KEY"
```

Matching the app and API matters when you run locally or use a preview deployment. Generate the key in the Scaly workspace that talks to the same Convex deployment as the MCP endpoint.

Every key grants its client access to the connected account’s supported records, including invoices across its business profiles. Scaly supports one active key per account. **Replace key** invalidates the old key, and **Revoke key** disconnects any clients using it.

## Tools

| Tool | Input | Returns |
| --- | --- | --- |
| `list_invoices` | Optional `direction` (`outgoing` or `received`), `status` (`draft`, `sent`, `overdue`, `paid`, or `void`), outgoing `customerId`, `cursor`, and `limit`. Defaults to 20 outgoing invoices, with a maximum of 50 per page. | Invoice IDs, numbers, parties, dates, currencies, totals, and statuses. Pass `nextCursor` back with the same filters to fetch more. |
| `get_invoice` | `invoiceId` from the invoice list. | Invoice summary, line items, totals, and settlement balance for an issued invoice. Includes cash, withholding, the remaining amount, and any legacy unverified settlement. |
| `find_customers` | `search` by name and an optional `limit` from 1 to 50. | Matching customer IDs, names, and saved billing currencies. |
| `get_dashboard_summary` | None. | Outstanding, overdue, and not-yet-overdue balances, cash received this month, and any reporting warnings. |

Values ending in `Cents` are stored as hundredths of a currency unit for every supported currency, including JPY. Interpret a value using the currency returned with it. Dashboard amounts use the reporting currency in Settings.

Example prompts include “Show my overdue invoices,” “What’s the balance on invoice INV-0042?” and “How much cash have I received this month?”

## Self-hosting

Deploy the Convex functions and schema along with the API and web app so that key management and the tool data route are available together. The API derives the Convex HTTP Actions URL from a standard `.convex.cloud` deployment. Set `CONVEX_SITE_URL` explicitly for local Convex or custom hosts.

The public MCP route authenticates every request. Convex independently resolves the key and checks account ownership in each tool query. Key management requires the regular Clerk account token and is available under `/api/mcp-key`. MCP clients supply a generated Scaly key and can use the four query tools through `/api/mcp`.

For local API development, start `bun run dev:api` and point your client at port 3001. For a basic connection check, connect with your MCP client and confirm it discovers all four tools before asking it to run one.
