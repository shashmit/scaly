import { expect, test } from "bun:test";
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import schema from "./schema";
import { api, internal } from "./_generated/api";

/** Whole-flow regressions: each test is a path a person takes through the app. */
const modules = {
  "./_generated/server.ts": () => import("./_generated/server"),
  "./invoices.ts": () => import("./invoices"),
  "./payments.ts": () => import("./payments"),
  "./customers.ts": () => import("./customers"),
  "./businesses.ts": () => import("./businesses"),
  "./recurring.ts": () => import("./recurring"),
  "./users.ts": () => import("./users"),
};
const today = () => new Date().toISOString().slice(0, 10);
const lineItems = [{ description: "Service", quantity: 1, unitPriceCents: 10000 }];

/** Two unrelated accounts, each with one business. */
async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async ctx => ({
    aliceId: await ctx.db.insert("users", { clerkUserId: "flow-alice", name: "Alice", email: "alice@example.test", defaultCurrency: "USD" }),
    bobId: await ctx.db.insert("users", { clerkUserId: "flow-bob", name: "Bob", email: "bob@example.test", defaultCurrency: "USD" }),
  }));
  const alice = t.withIdentity({ subject: "flow-alice" });
  const bob = t.withIdentity({ subject: "flow-bob" });
  const aliceBusinessId = await alice.mutation(api.businesses.create, { name: "Alice Studio", billingAddress: "1 A St" });
  const bobBusinessId = await bob.mutation(api.businesses.create, { name: "Bob Traders", billingAddress: "2 B St" });
  return { t, ...ids, alice, bob, aliceBusinessId, bobBusinessId };
}

const rejection = async (operation: Promise<unknown>) => {
  try { await operation; } catch (error) { return error as Error; }
  throw new Error("expected the operation to be refused");
};

test("business-rule refusals carry their message as ConvexError data, which production does not redact", async () => {
  const f = await fixture();
  const customerId = await f.alice.mutation(api.customers.create, { name: "Acme" });
  const invoiceId = await f.alice.mutation(api.invoices.create, { customerId, currency: "USD", lineItems });
  await f.alice.mutation(api.invoices.updateStatus, { invoiceId, status: "sent" });
  for (const operation of [
    () => f.alice.mutation(api.customers.remove, { customerId }),
    () => f.alice.mutation(api.invoices.create, { customerId, currency: "ZZZ", lineItems }),
    () => f.alice.mutation(api.invoices.updateStatus, { invoiceId, status: "draft" }),
    () => f.alice.mutation(api.payments.record, { invoiceId, amountCents: 10001, paidAt: today(), operationId: "over" }),
    () => f.alice.mutation(api.recurring.create, { customerId, currency: "USD", interval: "monthly", startDate: "2026-02-30", lineItems }),
    () => f.bob.mutation(api.invoices.remove, { invoiceId }),
  ]) {
    const error = await rejection(operation());
    expect(error).toBeInstanceOf(ConvexError);
    // convex-test JSON-encodes string data; errorHandler.test.ts covers the wire format.
    expect((error as ConvexError<string>).data).toContain(error.message);
  }
});

test("an automatic invoice number skips numbers typed by hand", async () => {
  const f = await fixture();
  const customerId = await f.alice.mutation(api.customers.create, { name: "Acme" });
  const create = (invoiceNumber?: string) => f.alice.mutation(api.invoices.create, { customerId, currency: "USD", lineItems, invoiceNumber });
  await create();
  await create("INV-0002");
  await create("INV-0003");
  await create();
  const numbers = (await f.alice.query(api.invoices.list, {})).map(invoice => invoice.invoiceNumber).sort();
  expect(numbers).toEqual(["INV-0001", "INV-0002", "INV-0003", "INV-0004"]);
});

test("saving a schedule without moving its date keeps the original billing day", async () => {
  const f = await fixture();
  const customerId = await f.alice.mutation(api.customers.create, { name: "Acme" });
  const { recurringId } = await f.alice.mutation(api.recurring.create, { customerId, currency: "USD", interval: "monthly", startDate: "2025-01-31", generateFirstImmediately: false, lineItems });
  const run = (date: string) => f.t.mutation(internal.recurring.generateOccurrence, { id: recurringId, expectedRunDate: date, cutoffDate: "2025-12-31" });
  const schedule = () => f.t.run(ctx => ctx.db.get(recurringId));
  await run("2025-01-31");
  expect((await schedule())?.nextRunDate).toBe("2025-02-28");
  // The edit form always sends the date it was opened with.
  await f.alice.mutation(api.recurring.update, { id: recurringId, nextRunDate: "2025-02-28", note: "Thanks" });
  await run("2025-02-28");
  expect((await schedule())?.nextRunDate).toBe("2025-03-31");
  // Choosing a different date does move the billing day.
  await f.alice.mutation(api.recurring.update, { id: recurringId, nextRunDate: "2025-04-10" });
  await run("2025-04-10");
  expect((await schedule())?.nextRunDate).toBe("2025-05-10");
});

test("a weekly schedule switched to monthly bills on its current day, not the day it began", async () => {
  const f = await fixture();
  const customerId = await f.alice.mutation(api.customers.create, { name: "Acme" });
  const { recurringId } = await f.alice.mutation(api.recurring.create, { customerId, currency: "USD", interval: "weekly", startDate: "2025-01-31", generateFirstImmediately: false, lineItems });
  const run = (date: string) => f.t.mutation(internal.recurring.generateOccurrence, { id: recurringId, expectedRunDate: date, cutoffDate: "2025-12-31" });
  await run("2025-01-31");
  await f.alice.mutation(api.recurring.update, { id: recurringId, nextRunDate: "2025-02-07", interval: "monthly" });
  await run("2025-02-07");
  expect((await f.t.run(ctx => ctx.db.get(recurringId)))?.nextRunDate).toBe("2025-03-07");
});

test("clearing a customer's details removes them, and a name is always kept", async () => {
  const f = await fixture();
  const customerId = await f.alice.mutation(api.customers.create, { name: "Acme", email: "old@example.test", phone: "1", currency: "EUR" });
  await f.alice.mutation(api.customers.update, { customerId, name: "Acme", email: "", phone: "", currency: "" });
  const customer = await f.alice.query(api.customers.get, { customerId });
  expect(customer?.name).toBe("Acme");
  expect(customer?.email).toBeUndefined();
  expect(customer?.phone).toBeUndefined();
  expect(customer?.currency).toBeUndefined();
  await expect(f.alice.mutation(api.customers.update, { customerId, name: "  " })).rejects.toThrow("name");
});

test("the default business must be one of your own and not archived", async () => {
  const f = await fixture();
  await expect(f.alice.mutation(api.users.updateSettings, { defaultBusinessId: f.bobBusinessId })).rejects.toThrow("access denied");
  await f.alice.mutation(api.businesses.archive, { businessId: f.aliceBusinessId, archived: true });
  await expect(f.alice.mutation(api.users.updateSettings, { defaultBusinessId: f.aliceBusinessId })).rejects.toThrow("archived");
});

test("a discount larger than the invoice says so", async () => {
  const f = await fixture();
  const customerId = await f.alice.mutation(api.customers.create, { name: "Acme" });
  await expect(f.alice.mutation(api.invoices.create, { customerId, currency: "USD", discountCents: 10001, lineItems })).rejects.toThrow("Discount cannot exceed subtotal plus tax");
});

test("issue, part-pay, settle with TDS, and deleting it takes the cash back out", async () => {
  const f = await fixture();
  const customerId = await f.alice.mutation(api.customers.create, { name: "Bob Traders" });
  const invoiceId = await f.alice.mutation(api.invoices.create, { customerId, currency: "USD", issueDate: today(), lineItems });
  await f.alice.mutation(api.invoices.updateStatus, { invoiceId, status: "sent" });
  await f.alice.mutation(api.payments.record, { invoiceId, amountCents: 4000, paidAt: today(), operationId: "part" });
  await expect(f.alice.mutation(api.invoices.updateStatus, { invoiceId, status: "void" })).rejects.toThrow("settlements");
  await f.alice.mutation(api.payments.record, { invoiceId, amountCents: 5000, withholdingCents: 1000, withholdingRate: 10, withholdingBaseCents: 10000, paidAt: today(), operationId: "rest" });
  const detail = await f.alice.query(api.payments.detail, { invoiceId });
  expect(detail.balance).toEqual({ cashCents: 9000, withheldCents: 1000, remainingCents: 0 });
  expect((await f.alice.query(api.invoices.get, { invoiceId }))?.status).toBe("paid");
  const cash = async () => (await f.alice.query(api.payments.getRevenueAnalyticsComputed, {})).analytics[0].revenue;
  expect(await cash()).toBe(9000);
  await f.alice.mutation(api.invoices.remove, { invoiceId });
  expect(await cash()).toBe(0);
});

test("businesses are returned without their retired connect code", async () => {
  const f = await fixture();
  await f.t.run(ctx => ctx.db.patch(f.aliceBusinessId, { connectCode: "SCLABCDEFGH" }));
  const row = await f.alice.query(api.businesses.get, { businessId: f.aliceBusinessId });
  expect(row?.name).toBe("Alice Studio");
  expect(row).not.toHaveProperty("connectCode");
});
