import { expect, test } from "bun:test";
import express from "express";
import type { Server } from "node:http";
import { convexTest } from "convex-test";
import schema from "../../../../convex/schema";
import { invoicesRouter } from "./invoices";
import { paymentsRouter } from "./payments";

const modules = {
  "./_generated/server.ts": () => import("../../../../convex/_generated/server"),
  "./invoices.ts": () => import("../../../../convex/invoices"),
  "./payments.ts": () => import("../../../../convex/payments"),
};

async function withFinancialApi(run: (fixture: {
  invoiceId: string; customerId: string; businessId: string;
  request: (path: string, options?: { actor?: string; method?: string; body?: unknown }) => Promise<{ status: number; body: any }>;
}) => Promise<void>) {
  const backend = convexTest(schema, modules);
  const ids = await backend.run(async ctx => {
    const userId = await ctx.db.insert("users", { clerkUserId: "financial-test-owner", name: "Synthetic owner", email: "owner@example.test", defaultCurrency: "USD" });
    const recipientId = await ctx.db.insert("users", { clerkUserId: "financial-test-recipient", name: "Synthetic recipient", email: "recipient@example.test" });
    const businessId = await ctx.db.insert("businesses", { userId, name: "Synthetic issuer" });
    const customerId = await ctx.db.insert("customers", { userId, name: "Synthetic customer" });
    const invoiceId = await ctx.db.insert("invoices", {
      userId, businessId, customerId, fromName: "Synthetic issuer", customerName: "Synthetic customer", invoiceNumber: "SYNTHETIC-HTTP-001",
      currency: "USD", subtotalCents: 10000, taxCents: 0, discountCents: 0, totalCents: 10000,
      status: "sent", issueDate: "2020-01-01", dueDate: "2020-02-01", sentToUserId: recipientId,
    });
    await ctx.db.insert("invoiceLineItems", { invoiceId, description: "Synthetic service", quantity: 1, unitPriceCents: 10000, amountCents: 10000 });
    return { invoiceId, customerId, businessId };
  });
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    const actor = backend.withIdentity({ subject: `financial-test-${req.headers["x-test-actor"] ?? "owner"}` });
    req.convex = { query: (fn: any, args: any) => actor.query(fn, args), mutation: (fn: any, args: any) => actor.mutation(fn, args) };
    next();
  });
  app.use("/api/invoices", invoicesRouter);
  app.use("/api/payments", paymentsRouter);
  app.use((error: any, _req: any, res: any, _next: any) => res.status(error.statusCode ?? 400).json({ error: error.message }));
  let server!: Server;
  await new Promise<void>(resolve => { server = app.listen(0, "127.0.0.1", resolve); });
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const request = async (path: string, options: { actor?: string; method?: string; body?: unknown } = {}) => {
    const response = await fetch(`${base}${path}`, {
      method: options.method ?? "GET",
      headers: { "Content-Type": "application/json", "x-test-actor": options.actor ?? "owner" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const text = await response.text();
    return { status: response.status, body: text.startsWith("{") ? JSON.parse(text) : text };
  };
  try { await run({ ...ids, request }); }
  finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}

test("HTTP payment writes preserve TDS, partial balance and operation identity", async () => {
  await withFinancialApi(async ({ invoiceId, request }) => {
    const body = { invoiceId, amountCents: 4500, withholdingCents: 500, withholdingRate: 5, withholdingBaseCents: 10000, paidAt: "2020-01-15", method: "Bank transfer", reference: "SYNTHETIC-REFERENCE", operationId: "http-payment-1" };
    const first = await request("/api/payments", { method: "POST", body });
    expect(first.status).toBe(201);
    expect((await request("/api/payments", { method: "POST", body })).body.paymentId).toBe(first.body.paymentId);
    const ledger = await request(`/api/payments/invoice/${invoiceId}`);
    expect(ledger.status).toBe(200);
    expect(ledger.body.payments).toHaveLength(1);
    expect(ledger.body.payments[0]).toMatchObject(body);
    expect(ledger.body.balance).toEqual({ cashCents: 4500, withheldCents: 500, remainingCents: 5000 });
    expect(ledger.body.events.some((event: any) => event.kind === "payment_confirmed")).toBe(true);
    const { operationId: _operationId, ...withoutIdentity } = body;
    expect((await request("/api/payments", { method: "POST", body: withoutIdentity })).status).toBe(400);
    expect((await request(`/api/payments/invoice/${invoiceId}`)).body.payments).toHaveLength(1);
  });
});

test("HTTP access stays with the issuer and the retired inbox routes are gone", async () => {
  await withFinancialApi(async ({ invoiceId, request }) => {
    const body = { invoiceId, amountCents: 10000, paidAt: "2020-01-15", operationId: "http-forged" };
    expect((await request("/api/payments", { actor: "recipient", method: "POST", body })).status).toBe(400);
    expect((await request(`/api/payments/invoice/${invoiceId}`, { actor: "recipient" })).status).toBe(400);
    expect((await request(`/api/invoices/${invoiceId}`, { actor: "recipient" })).status).toBe(404);
    for (const [path, method] of [["/api/payments/report", "POST"], [`/api/invoices/${invoiceId}/send`, "POST"], ["/api/invoices/inbox/count", "GET"]]) {
      expect((await request(path, { method, ...(method === "POST" ? { body } : {}) })).status).toBe(404);
    }
    expect((await request("/api/invoices/history")).body.invoices[0].remainingCents).toBe(10000);
  });
});

test("HTTP invoice lifecycle preserves adjustments and produces a linked revision draft that can be deleted", async () => {
  await withFinancialApi(async ({ customerId, businessId, request }) => {
    const create = await request("/api/invoices", { method: "POST", body: {
      customerId, businessId, currency: "USD", issueDate: "2020-01-01", dueDate: "2020-02-01", taxCents: 125, discountCents: 50,
      lineItems: [{ description: "Fractional service", quantity: 0.5, unitPriceCents: 101 }],
    } });
    expect(create.status).toBe(201);
    const id = create.body.invoiceId;
    const draft = (await request(`/api/invoices/${id}`)).body.invoice;
    expect(draft).toMatchObject({ status: "draft", taxCents: 125, discountCents: 50, subtotalCents: 51, totalCents: 126, businessId });
    const update = await request(`/api/invoices/${id}`, { method: "PUT", body: {
      customerId, businessId, invoiceNumber: draft.invoiceNumber, currency: "USD", issueDate: "2020-01-01", dueDate: "2020-02-01",
      lineItems: [{ description: "Edited fractional service", quantity: 0.5, unitPriceCents: 101 }],
    } });
    expect(update.status).toBe(200);
    expect((await request(`/api/invoices/${id}`)).body.invoice).toMatchObject({ taxCents: 125, discountCents: 50, totalCents: 126 });
    expect((await request(`/api/invoices/${id}/status`, { method: "PATCH", body: { status: "sent" } })).status).toBe(200);
    expect((await request(`/api/invoices/${id}/status`, { method: "PATCH", body: { status: "draft" } })).status).toBe(400);
    const revised = await request(`/api/invoices/${id}/revise`, { method: "POST" });
    expect(revised.status).toBe(200);
    const revision = (await request(`/api/invoices/${revised.body.invoiceId}`)).body.invoice;
    expect(revision).toMatchObject({ status: "draft", revisedFromId: id, taxCents: 125, discountCents: 50, subtotalCents: 51, totalCents: 126 });
    expect((await request(`/api/invoices/${id}`)).body.invoice).toMatchObject({ status: "void", revisedToId: revised.body.invoiceId });
    expect((await request(`/api/invoices/${id}/revise`, { method: "POST" })).body.invoiceId).toBe(revised.body.invoiceId);
    expect((await request(`/api/invoices/${revised.body.invoiceId}`, { method: "DELETE" })).status).toBe(200);
    expect((await request(`/api/invoices/${id}`)).body.invoice.revisedToId).toBeUndefined();
  });
});
