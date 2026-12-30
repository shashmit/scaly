import { expect, test } from "bun:test";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api } from "./_generated/api";
import { MISSING_RATE_WARNING } from "./lib/customerTotals";

const modules = {
  "./_generated/server.ts": () => import("./_generated/server"),
  "./invoices.ts": () => import("./invoices"),
};

async function fixture(defaultCurrency?: string) {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => {
    const userId = await ctx.db.insert("users", { clerkUserId: "totals-owner", name: "Owner", email: "owner@example.test", defaultCurrency });
    const otherId = await ctx.db.insert("users", { clerkUserId: "totals-other", name: "Other", email: "other@example.test" });
    const acmeId = await ctx.db.insert("customers", { userId, name: "Acme" });
    const globexId = await ctx.db.insert("customers", { userId, name: "Globex" });
    const strangerId = await ctx.db.insert("customers", { userId: otherId, name: "Stranger" });
    return { userId, otherId, acmeId, globexId, strangerId };
  });
  return { t, ...ids, owner: t.withIdentity({ subject: "totals-owner" }) };
}

/** A minimally valid invoice row; totals here are the saved figures. */
const invoiceRow = (userId: any, customerId: any, over: Record<string, unknown> = {}) => ({
  userId,
  customerId,
  invoiceNumber: "INV-0001",
  currency: "USD",
  subtotalCents: 10_000,
  taxCents: 0,
  discountCents: 0,
  totalCents: 10_000,
  status: "sent" as const,
  issueDate: "2026-01-01",
  ...over,
});

test("clients are rolled up with their invoice counts and totals", async () => {
  const f = await fixture("USD");
  await f.t.run(async ctx => {
    await ctx.db.insert("invoices", invoiceRow(f.userId, f.acmeId, { invoiceNumber: "INV-1", customerName: "Acme", totalCents: 10_000 }));
    await ctx.db.insert("invoices", invoiceRow(f.userId, f.acmeId, { invoiceNumber: "INV-2", customerName: "Acme", totalCents: 5_000, issueDate: "2026-02-01" }));
    await ctx.db.insert("invoices", invoiceRow(f.userId, f.globexId, { invoiceNumber: "INV-3", customerName: "Globex", totalCents: 30_000 }));
  });

  const result = await f.owner.query(api.invoices.listCustomerTotals, {});
  expect(result.currency).toBe("USD");
  expect(result.warnings).toEqual([]);
  expect(result.customers).toEqual([
    { customerId: f.globexId, name: "Globex", invoiceCount: 1, totalCents: 30_000, lastIssueDate: "2026-01-01" },
    { customerId: f.acmeId, name: "Acme", invoiceCount: 2, totalCents: 15_000, lastIssueDate: "2026-02-01" },
  ]);
});

test("another user's invoices never appear in the rollup", async () => {
  const f = await fixture();
  await f.t.run(async ctx => {
    await ctx.db.insert("invoices", invoiceRow(f.otherId, f.strangerId, { customerName: "Stranger", totalCents: 99_000 }));
  });
  expect(await f.owner.query(api.invoices.listCustomerTotals, {})).toMatchObject({ customers: [] });
});

test("every status counts toward a client's billed total", async () => {
  const f = await fixture("USD");
  await f.t.run(async ctx => {
    for (const status of ["draft", "sent", "overdue", "paid", "void"] as const) {
      await ctx.db.insert("invoices", invoiceRow(f.userId, f.acmeId, { invoiceNumber: `INV-${status}`, customerName: "Acme", status, totalCents: 1_000 }));
    }
  });
  const result = await f.owner.query(api.invoices.listCustomerTotals, {});
  expect(result.customers[0]).toMatchObject({ invoiceCount: 5, totalCents: 5_000 });
});

test("totals convert into the user's reporting currency and warn when a rate is missing", async () => {
  const f = await fixture("EUR");
  await f.t.run(async ctx => {
    await ctx.db.insert("invoices", invoiceRow(f.userId, f.acmeId, { invoiceNumber: "INV-1", customerName: "Acme", currency: "EUR", totalCents: 10_000 }));
    await ctx.db.insert("invoices", invoiceRow(f.userId, f.acmeId, { invoiceNumber: "INV-2", customerName: "Acme", currency: "USD", totalCents: 10_000, reportingCurrency: "EUR", reportingRate: 0.9 }));
    await ctx.db.insert("invoices", invoiceRow(f.userId, f.acmeId, { invoiceNumber: "INV-3", customerName: "Acme", currency: "JPY", totalCents: 500_000 }));
  });

  const result = await f.owner.query(api.invoices.listCustomerTotals, {});
  expect(result.currency).toBe("EUR");
  expect(result.customers[0]).toMatchObject({ invoiceCount: 3, totalCents: 19_000 });
  expect(result.warnings).toEqual([MISSING_RATE_WARNING]);
});

test("an account with no invoices reports no clients, in rupees until it picks a currency", async () => {
  const f = await fixture();
  expect(await f.owner.query(api.invoices.listCustomerTotals, {})).toEqual({ currency: "INR", customers: [], warnings: [] });
});
