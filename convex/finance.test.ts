import { expect, test } from "bun:test";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api } from "./_generated/api";

const modules = {
  "./_generated/server.ts": () => import("./_generated/server"),
  "./invoices.ts": () => import("./invoices"),
  "./payments.ts": () => import("./payments"),
  "./recurring.ts": () => import("./recurring"),
  "./ai.ts": () => import("./ai"),
};
export async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const userId = await ctx.db.insert("users", { clerkUserId: "owner", name: "Example owner", email: "owner@example.test", defaultCurrency: "USD" });
    const recipientId = await ctx.db.insert("users", { clerkUserId: "recipient", name: "Example recipient", email: "recipient@example.test" });
    const customerId = await ctx.db.insert("customers", { userId, name: "Example customer" });
    const otherCustomerId = await ctx.db.insert("customers", { userId: recipientId, name: "Other customer" });
    const businessId = await ctx.db.insert("businesses", { userId, name: "Example issuer" });
    const invoiceId = await ctx.db.insert("invoices", { userId, customerId, businessId, fromName: "Example issuer", invoiceNumber: "INV-TEST", currency: "USD", subtotalCents: 100000, taxCents: 0, discountCents: 0, totalCents: 100000, status: "sent", issueDate: "2020-01-01", dueDate: "2020-02-01", sentToUserId: recipientId });
    return { userId, recipientId, customerId, otherCustomerId, businessId, invoiceId };
  });
  return { t, owner: t.withIdentity({ subject: "owner" }), recipient: t.withIdentity({ subject: "recipient" }), ...ids };
}

test("issued invoices cannot be repriced or returned to draft", async () => {
  const f = await fixture();
  await expect(f.owner.mutation(api.invoices.update, { invoiceId: f.invoiceId, customerId: f.customerId, invoiceNumber: "INV-TEST", currency: "USD", lineItems: [{ description: "Changed", quantity: 1, unitPriceCents: 200000 }] })).rejects.toThrow();
  await expect(f.owner.mutation(api.invoices.updateStatus, { invoiceId: f.invoiceId, status: "draft" })).rejects.toThrow();
});

test("partial cash reduces outstanding and collecting an old invoice counts this month", async () => {
  const f = await fixture();
  await f.owner.mutation(api.payments.record, { operationId: "test-payment", invoiceId: f.invoiceId, amountCents: 60000, paidAt: new Date().toISOString().slice(0,10) });
  const kpis = await f.owner.query(api.invoices.getDashboardKpis, {});
  expect(kpis.totals.outstandingAmount).toBe(40000);
  expect(kpis.kpisByType.kpi_paid.valueCents).toBe(60000);
});

test("direct payment mutation rejects negative fractional and invalid dates", async () => {
  const f = await fixture();
  for (const amountCents of [-1, 0, 1.5]) {
    await expect(f.owner.mutation(api.payments.record, { operationId: "test-payment", invoiceId: f.invoiceId, amountCents, paidAt: "2026-01-01" })).rejects.toThrow();
  }
  await expect(f.owner.mutation(api.payments.record, { operationId: "test-payment", invoiceId: f.invoiceId, amountCents: 10, paidAt: "2026-02-30" })).rejects.toThrow();
});

test("recurrence cannot copy another user's customer", async () => {
  const f = await fixture();
  await expect(f.owner.mutation(api.recurring.create, { customerId: f.otherCustomerId, businessId: f.businessId, currency: "USD", interval: "monthly", startDate: "2099-01-01", lineItems: [{ description: "Service", quantity: 1, unitPriceCents: 100 }] })).rejects.toThrow();
});

test("withholding settles the invoice but only confirmed cash is revenue, retries are safe", async () => {
  const f = await fixture();
  const args = { invoiceId: f.invoiceId, amountCents: 90000, withholdingCents: 10000, withholdingRate: 10, withholdingBaseCents: 100000, paidAt: new Date().toISOString().slice(0,10), operationId: "payment-1" };
  const reportId = await f.recipient.mutation(api.payments.report, args);
  expect((await f.owner.query(api.invoices.getDashboardKpis, {})).totals.outstandingAmount).toBe(100000);
  await f.owner.mutation(api.payments.confirmReport, { reportId, operationId: "confirm-1" });
  await f.owner.mutation(api.payments.confirmReport, { reportId, operationId: "confirm-1" });
  const detail = await f.owner.query(api.payments.detail, { invoiceId: f.invoiceId });
  expect(detail.payments).toHaveLength(1);
  expect(detail.balance).toEqual({ cashCents: 90000, withheldCents: 10000, remainingCents: 0 });
  const kpis = await f.owner.query(api.invoices.getDashboardKpis, {});
  expect(kpis.totals.outstandingAmount).toBe(0);
  expect(kpis.kpisByType.kpi_paid.valueCents).toBe(90000);
});

test("cash FX snapshot does not change when rates refresh", async () => {
  const f = await fixture();
  await f.t.run(async ctx => {
    await ctx.db.patch(f.invoiceId, { currency: "EUR" });
    await ctx.db.insert("rates", { currency: "EUR", rate: 2, lastUpdated: "2026-01-01" });
  });
  await f.owner.mutation(api.payments.record, { invoiceId: f.invoiceId, amountCents: 60000, paidAt: new Date().toISOString().slice(0,10), operationId: "fx-1" });
  await f.t.run(async ctx => { const rate = await ctx.db.query("rates").first(); await ctx.db.patch(rate!._id, { rate: 4 }); });
  const analytics = await f.owner.query(api.payments.getRevenueAnalyticsComputed, {});
  expect(analytics.analytics[0].revenue).toBe(30000);
});

test("AI confirmation is atomic and retries return the same invoice", async () => {
  const f = await fixture();
  const args = { operationId: "proposal-1", proposal: { customerName: "New customer", currency: "USD", lineItems: [{ description: "Service", quantity: 1, unitPriceCents: 10000 }] } };
  const first = await f.owner.mutation(api.invoices.confirmProposal, args);
  const second = await f.owner.mutation(api.invoices.confirmProposal, args);
  expect(first).toEqual(second);
  expect(await f.t.run(ctx => ctx.db.query("customers").collect())).toHaveLength(3);
  await expect(f.owner.mutation(api.invoices.confirmProposal, { ...args, proposal: { ...args.proposal, customerName: "Changed" } })).rejects.toThrow();
  await expect(f.owner.mutation(api.invoices.confirmProposal, { operationId: "invalid", proposal: { ...args.proposal, customerName: "Must roll back", discountCents: 20000 } })).rejects.toThrow();
  expect(await f.t.run(ctx => ctx.db.query("customers").collect())).toHaveLength(3);
});

test("owner payment retries cannot duplicate cash or reuse IDs for other amounts", async () => {
  const f = await fixture();
  const args = { invoiceId: f.invoiceId, amountCents: 60000, paidAt: new Date().toISOString().slice(0,10), operationId: "same-payment" };
  expect(await f.owner.mutation(api.payments.record, args)).toBe(await f.owner.mutation(api.payments.record, args));
  await expect(f.owner.mutation(api.payments.record, { ...args, amountCents: 20000 })).rejects.toThrow();
  expect((await f.owner.query(api.payments.detail, { invoiceId: f.invoiceId })).payments).toHaveLength(1);
});

test("recipient can read a shared ledger but cannot record or confirm cash", async () => {
  const f = await fixture();
  const payment = { invoiceId: f.invoiceId, amountCents: 100000, paidAt: new Date().toISOString().slice(0,10), operationId: "recipient-report" };
  await expect(f.recipient.mutation(api.payments.record, payment)).rejects.toThrow();
  const reportId = await f.recipient.mutation(api.payments.report, payment);
  await expect(f.recipient.mutation(api.payments.confirmReport, { reportId, operationId: "forged-confirm" })).rejects.toThrow();
  expect((await f.recipient.query(api.payments.detail, { invoiceId: f.invoiceId })).reports).toHaveLength(1);
  await expect(f.t.withIdentity({ subject: "unknown" }).query(api.payments.detail, { invoiceId: f.invoiceId })).rejects.toThrow();
  await f.owner.mutation(api.payments.rejectReport, { reportId, operationId: "reject-1" });
  await expect(f.owner.mutation(api.payments.confirmReport, { reportId, operationId: "late-confirm" })).rejects.toThrow();
});

test("paid and void are terminal and partially settled invoices cannot be voided", async () => {
  const f = await fixture();
  await f.owner.mutation(api.payments.record, { operationId: "test-payment", invoiceId: f.invoiceId, amountCents: 100, paidAt: new Date().toISOString().slice(0,10) });
  await expect(f.owner.mutation(api.invoices.updateStatus, { invoiceId: f.invoiceId, status: "void" })).rejects.toThrow();
  await expect(f.owner.mutation(api.invoices.revise, { invoiceId: f.invoiceId })).rejects.toThrow();
  for (const status of ["paid", "void"] as const) {
    await f.t.run(ctx => ctx.db.patch(f.invoiceId, { status }));
    for (const next of ["draft", "sent", "overdue", "paid", "void"] as const) {
      if (next !== status) await expect(f.owner.mutation(api.invoices.updateStatus, { invoiceId: f.invoiceId, status: next })).rejects.toThrow();
    }
    await expect(f.owner.mutation(api.payments.record, { operationId: `terminal-${status}`, invoiceId: f.invoiceId, amountCents: 100, paidAt: "2026-01-01" })).rejects.toThrow();
    await expect(f.owner.mutation(api.invoices.remove, { invoiceId: f.invoiceId })).rejects.toThrow();
  }
});

test("revision retains the issued document and retries return its linked draft", async () => {
  const f = await fixture();
  await f.t.run(ctx => ctx.db.insert("invoiceLineItems", { invoiceId: f.invoiceId, description: "Original service", quantity: 1, unitPriceCents: 100000, amountCents: 100000 }));
  const revision = await f.owner.mutation(api.invoices.revise, { invoiceId: f.invoiceId });
  expect(await f.owner.mutation(api.invoices.revise, { invoiceId: f.invoiceId })).toEqual(revision);
  const original = await f.owner.query(api.invoices.get, { invoiceId: f.invoiceId });
  const replacement = await f.owner.query(api.invoices.get, revision);
  expect(original?.status).toBe("void");
  expect(original?.totalCents).toBe(100000);
  expect(replacement?.status).toBe("draft");
  expect(replacement?.revisedFromId).toBe(f.invoiceId);
  expect(replacement?.sentToUserId).toBeUndefined();
});

test("Convex computes fractional lines once and rejects malformed invoice input", async () => {
  const f = await fixture();
  const args = { customerId: f.customerId, businessId: f.businessId, currency: "USD", lineItems: [{ description: "Fractional", quantity: 0.29, unitPriceCents: 50 }], taxCents: 10, discountCents: 5 };
  const invoiceId = await f.owner.mutation(api.invoices.create, args);
  expect((await f.owner.query(api.invoices.get, { invoiceId }))?.totalCents).toBe(20);
  for (const invalid of [{ currency: "ZZZ" }, { dueDate: "2026-02-30" }, { taxCents: -1 }, { discountCents: 100 }, { lineItems: [] }]) {
    await expect(f.owner.mutation(api.invoices.create, { ...args, ...invalid })).rejects.toThrow();
  }
});

test("invalid withholding and overpayments cannot settle an invoice", async () => {
  const f = await fixture();
  const payment = { operationId: "invalid-payment", invoiceId: f.invoiceId, amountCents: 90000, paidAt: new Date().toISOString().slice(0,10) };
  for (const invalid of [{ amountCents: 100001 }, { withholdingCents: -1 }, { withholdingCents: 10000, withholdingRate: 5, withholdingBaseCents: 100000 }, { paidAt: "2099-01-01" }]) {
    await expect(f.owner.mutation(api.payments.record, { ...payment, ...invalid })).rejects.toThrow();
  }
  expect((await f.owner.query(api.payments.detail, { invoiceId: f.invoiceId })).payments).toHaveLength(0);
});

test("missing historical FX is disclosed rather than translated at current rates", async () => {
  const f = await fixture();
  await f.t.run(async ctx => {
    await ctx.db.patch(f.invoiceId, { currency: "EUR" });
    await ctx.db.insert("payments", { invoiceId: f.invoiceId, userId: f.userId, amountCents: 60000, paidAt: new Date().toISOString().slice(0,10) });
    await ctx.db.insert("rates", { currency: "EUR", rate: 2, lastUpdated: "2026-01-01" });
  });
  const dashboard = await f.owner.query(api.invoices.getDashboardKpis, {});
  const analytics = await f.owner.query(api.payments.getRevenueAnalyticsComputed, {});
  expect(dashboard.reportingWarnings.length).toBeGreaterThan(0);
  expect(analytics.reportingWarnings.length).toBeGreaterThan(0);
  expect(analytics.analytics[0].revenue).toBe(0);
});

test("legacy declarations are not labelled received cash", async () => {
  const f = await fixture();
  await f.t.run(ctx => ctx.db.insert("payments", { invoiceId: f.invoiceId, userId: f.userId, amountCents: 100000, paidAt: "2026-01-01", method: "manual_adjustment" }));
  const detail = await f.owner.query(api.payments.detail, { invoiceId: f.invoiceId });
  expect(detail.balance.cashCents).toBe(0);
  expect(detail.balance.unverifiedCents).toBe(100000);
  expect(detail.balance.remainingCents).toBe(0);
});

test("payment calls require retry identities and revision drafts preserve their links", async () => {
  const f = await fixture();
  await expect(f.owner.mutation(api.payments.record, { invoiceId: f.invoiceId, amountCents: 100, paidAt: "2026-01-01" } as any)).rejects.toThrow();
  await expect(f.owner.mutation(api.payments.record, { invoiceId: f.invoiceId, amountCents: 100, paidAt: "2026-01-01", operationId: "" })).rejects.toThrow();
  await f.t.run(ctx => ctx.db.insert("invoiceLineItems", { invoiceId: f.invoiceId, description: "Original", quantity: 1, unitPriceCents: 100000, amountCents: 100000 }));
  const revision = await f.owner.mutation(api.invoices.revise, { invoiceId: f.invoiceId });
  await expect(f.owner.mutation(api.invoices.remove, revision)).rejects.toThrow();
  expect((await f.owner.query(api.invoices.get, revision))?.status).toBe("draft");
});

test("draft updates preserve omitted tax and discount amounts", async () => {
  const f = await fixture();
  const invoiceId = await f.owner.mutation(api.invoices.create, { customerId: f.customerId, currency: "USD", taxCents: 150, discountCents: 50, lineItems: [{ description: "Service", quantity: 1, unitPriceCents: 1000 }] });
  const invoice = await f.owner.query(api.invoices.get, { invoiceId });
  await f.owner.mutation(api.invoices.update, { invoiceId, customerId: f.customerId, currency: "USD", invoiceNumber: invoice!.invoiceNumber, lineItems: [{ description: "Updated description", quantity: 1, unitPriceCents: 1000 }] });
  const updated = await f.owner.query(api.invoices.get, { invoiceId });
  expect(updated?.taxCents).toBe(150);
  expect(updated?.discountCents).toBe(50);
  expect(updated?.totalCents).toBe(1100);
});

test("issuer inbox lists pending payment reports with the payer and TDS, and counts them in the badge", async () => {
  const f = await fixture();
  const payerBusinessId = await f.t.run(ctx => ctx.db.insert("businesses", { userId: f.recipientId, name: "Payer business" }));
  await f.t.run(ctx => ctx.db.patch(f.invoiceId, { sentToBusinessId: payerBusinessId }));
  const today = new Date().toISOString().slice(0, 10);
  expect(await f.owner.query(api.payments.pendingReportsForIssuer, {})).toEqual([]);
  expect((await f.owner.query(api.invoices.receivedUnpaidCount, {})).count).toBe(0);

  const reportId = await f.recipient.mutation(api.payments.report, { invoiceId: f.invoiceId, amountCents: 90000, withholdingCents: 10000, withholdingRate: 10, withholdingBaseCents: 100000, paidAt: today, operationId: "report-1" });

  const pending = await f.owner.query(api.payments.pendingReportsForIssuer, {});
  expect(pending).toHaveLength(1);
  expect(pending[0]).toMatchObject({ reportId, invoiceId: f.invoiceId, invoiceNumber: "INV-TEST", currency: "USD", payerName: "Payer business", totalCents: 100000, amountCents: 90000, withholdingCents: 10000, withholdingRate: 10, paidAt: today });
  // The badge on the issuer's Inbox includes reports awaiting their confirmation.
  expect((await f.owner.query(api.invoices.receivedUnpaidCount, {})).count).toBe(1);
  // The payer sees nothing here: reports are notifications for the issuer only.
  expect(await f.recipient.query(api.payments.pendingReportsForIssuer, {})).toEqual([]);

  await f.owner.mutation(api.payments.confirmReport, { reportId, operationId: "confirm-1" });
  expect(await f.owner.query(api.payments.pendingReportsForIssuer, {})).toEqual([]);
  expect((await f.owner.query(api.invoices.receivedUnpaidCount, {})).count).toBe(0);
});
