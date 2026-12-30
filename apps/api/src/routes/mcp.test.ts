import { expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { convexTest } from "convex-test";
import { api } from "../../../../convex/_generated/api";
import schema from "../../../../convex/schema";
import { MCP_KEY_PREFIX } from "../../../../shared/mcpKey";
import app from "../app";

const modules = {
  "./_generated/server.ts": () => import("../../../../convex/_generated/server"),
  "./http.ts": () => import("../../../../convex/http"),
  "./mcp.ts": () => import("../../../../convex/mcp"),
};

test("MCP tools enforce account boundaries and check the key on every HTTP request", async () => {
  const convex = convexTest(schema, modules);
  const owner = convex.withIdentity({ subject: "mcp-owner" });
  const recipient = convex.withIdentity({ subject: "mcp-recipient" });
  const { ownerId, invoiceId, otherInvoiceId } = await convex.run(async ({ db }) => {
    const ownerId = await db.insert("users", { clerkUserId: "mcp-owner", name: "Owner", email: "", defaultCurrency: "USD" });
    const recipientId = await db.insert("users", { clerkUserId: "mcp-recipient", name: "Recipient", email: "", defaultCurrency: "USD" });
    const customerId = await db.insert("customers", { userId: ownerId, name: "Kaveri Studio", currency: "USD" });
    const otherCustomerId = await db.insert("customers", { userId: recipientId, name: "Kaveri Unrelated" });
    const terms = { currency: "USD", subtotalCents: 1000, taxCents: 0, discountCents: 0, totalCents: 1000, status: "overdue" as const };
    const invoiceId = await db.insert("invoices", { ...terms, invoiceNumber: "INV-OWN", customerId, userId: ownerId, sentToUserId: recipientId });
    await db.insert("invoices", { ...terms, invoiceNumber: "INV-OWN-2", customerId, userId: ownerId });
    const otherInvoiceId = await db.insert("invoices", { ...terms, invoiceNumber: "INV-PRIVATE", customerId: otherCustomerId, userId: recipientId });
    await db.insert("invoiceLineItems", { invoiceId, description: "Design", quantity: 2, unitPriceCents: 500, amountCents: 1000 });
    return { ownerId, invoiceId, otherInvoiceId };
  });

  const makeKey = () => MCP_KEY_PREFIX + randomBytes(32).toString("base64url");
  const digest = (key: string) => createHash("sha256").update(key).digest("hex");
  const key = makeKey();
  const recipientKey = makeKey();
  await expect(convex.mutation(api.mcp.rotateKey, { digest: digest(key) })).rejects.toThrow("Unauthenticated");
  await owner.mutation(api.mcp.rotateKey, { digest: digest(key) });
  await recipient.mutation(api.mcp.rotateKey, { digest: digest(recipientKey) });

  const backend = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: async request => convex.fetch(new URL(request.url).pathname, {
      method: request.method,
      headers: request.headers,
      body: await request.text(),
    }),
  });
  const previousSite = process.env.CONVEX_SITE_URL;
  process.env.CONVEX_SITE_URL = backend.url.origin;
  const http = app.listen(0, "127.0.0.1");
  const client = new Client({ name: "scaly-test", version: "0.1.0" });
  const recipientClient = new Client({ name: "scaly-recipient-test", version: "0.1.0" });

  try {
    await once(http, "listening");
    const address = http.address();
    if (!address || typeof address === "string") throw new Error("API server did not bind a port.");
    const url = new URL(`http://127.0.0.1:${address.port}/api/mcp`);
    const request = (token?: string, origin?: string) => fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(origin && { Origin: origin }),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
    });
    const connect = (mcp: Client, token: string) => mcp.connect(new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }));

    expect((await request()).status).toBe(401);
    expect((await request(makeKey())).status).toBe(401);
    expect((await request(key, "https://example.test")).status).toBe(403);
    await connect(client, key);
    const { tools } = await client.listTools();
    expect(tools.map(tool => tool.name).sort()).toEqual(["find_customers", "get_dashboard_summary", "get_invoice", "list_invoices"]);
    expect(tools.every(tool => tool.annotations?.readOnlyHint)).toBe(true);

    const page = async (limit: number, cursor?: unknown) => {
      const result = await client.callTool({ name: "list_invoices", arguments: { status: "overdue", limit, cursor } });
      return result.structuredContent as { invoices: unknown[]; nextCursor: string | null };
    };
    const firstPage = await page(1);
    const cursor = firstPage.nextCursor;
    expect(typeof cursor).toBe("string");
    const nextPage = await page(2, cursor);
    expect(firstPage.invoices).toHaveLength(1);
    expect(nextPage.invoices).toHaveLength(1);
    expect(nextPage.invoices).not.toEqual(firstPage.invoices);
    expect(nextPage.nextCursor).toBeNull();
    expect(await client.callTool({ name: "list_invoices", arguments: { limit: 100 } })).toMatchObject({ isError: true });

    const customers = await client.callTool({ name: "find_customers", arguments: { search: "Kaveri" } });
    expect(customers.structuredContent).toMatchObject({ customers: [expect.objectContaining({ name: "Kaveri Studio", currency: "USD" })] });
    const dashboard = await client.callTool({ name: "get_dashboard_summary" });
    expect(dashboard.structuredContent).toMatchObject({ currency: "USD", totalOutstandingCents: 2000, overdueCents: 2000 });
    expect(await client.callTool({ name: "get_invoice", arguments: { invoiceId: otherInvoiceId } })).toMatchObject({ isError: true });

    await connect(recipientClient, recipientKey);
    // An invoice once sent to this account inside Scaly is not readable by it.
    const own = await recipientClient.callTool({ name: "list_invoices", arguments: {} });
    expect(own.structuredContent).toMatchObject({ invoices: [{ invoiceId: otherInvoiceId }] });
    expect(await recipientClient.callTool({ name: "get_invoice", arguments: { invoiceId } })).toMatchObject({ isError: true });
    const detail = await client.callTool({ name: "get_invoice", arguments: { invoiceId } });
    expect(detail.structuredContent).toMatchObject({
      invoiceNumber: "INV-OWN",
      lineItems: [expect.objectContaining({ description: "Design" })],
      balance: { remainingCents: 1000 },
    });

    const replacement = makeKey();
    await owner.mutation(api.mcp.rotateKey, { digest: digest(replacement) });
    expect((await request(key)).status).toBe(401);
    expect((await request(replacement)).status).toBe(200);
    await owner.mutation(api.mcp.revokeKey, {});
    expect((await request(replacement)).status).toBe(401);
    expect(await owner.query(api.mcp.keyStatus, {})).toEqual({ active: false });

    await owner.mutation(api.mcp.rotateKey, { digest: digest(replacement) });
    await convex.run(({ db }) => db.patch(ownerId, { deletedAt: "2026-01-01" }));
    expect((await request(replacement)).status).toBe(401);
    expect((await request(recipientKey)).status).toBe(200);
  } finally {
    await Promise.all([client.close(), recipientClient.close()]);
    http.close();
    await backend.stop(true);
    if (previousSite === undefined) delete process.env.CONVEX_SITE_URL;
    else process.env.CONVEX_SITE_URL = previousSite;
  }
});
