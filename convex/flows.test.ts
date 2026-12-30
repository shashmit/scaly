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
  "./connections.ts": () => import("./connections"),
  "./recurring.ts": () => import("./recurring"),
  "./users.ts": () => import("./users"),
};
const today = () => new Date().toISOString().slice(0, 10);
const lineItems = [{ description: "Service", quantity: 1, unitPriceCents: 10000 }];

/** Two accounts, each with one business, not yet connected. */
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
  const bobCode = (await bob.query(api.businesses.get, { businessId: bobBusinessId }))!.connectCode!;
  return { t, ...ids, alice, bob, aliceBusinessId, bobBusinessId, bobCode };
}

/** Alice and Bob connected, with an invoice from Alice delivered to Bob. */
async function delivered() {
  const f = await fixture();
  const { customerId, connectionId } = await f.alice.mutation(api.connections.connect, { code: f.bobCode });
  const invoiceId = await f.alice.mutation(api.invoices.create, { customerId, currency: "USD", issueDate: today(), lineItems });
  await f.alice.mutation(api.invoices.send, { invoiceId });
  return { ...f, customerId, connectionId, invoiceId };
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
    () => f.alice.mutation(api.connections.connect, { code: "SCL-ZZZZ-ZZZZ" }),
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

test("re-entering a code restores a connected customer that was deleted", async () => {
  const f = await fixture();
  const first = await f.alice.mutation(api.connections.connect, { code: f.bobCode });
  await f.alice.mutation(api.customers.remove, { customerId: first.customerId });
  const again = await f.alice.mutation(api.connections.connect, { code: f.bobCode });
  const customer = await f.alice.query(api.customers.get, { customerId: again.customerId });
  expect(customer).toMatchObject({ name: "Bob Traders", connectionId: first.connectionId, linkedBusinessId: f.bobBusinessId });
  expect((await f.alice.query(api.connections.listMine, {}))[0].myCustomerId).toBe(again.customerId);
  // The restored customer is a working delivery target, and nothing was duplicated.
  const invoiceId = await f.alice.mutation(api.invoices.create, { customerId: again.customerId, currency: "USD", lineItems });
  expect((await f.alice.mutation(api.invoices.send, { invoiceId })).recipientBusinessName).toBe("Bob Traders");
  expect(await f.alice.query(api.customers.list, {})).toHaveLength(1);
  expect(await f.bob.query(api.customers.list, {})).toHaveLength(1);
});

test("a deleted account can be neither connected to nor sent invoices", async () => {
  const f = await fixture();
  const { customerId } = await f.alice.mutation(api.connections.connect, { code: f.bobCode });
  const invoiceId = await f.alice.mutation(api.invoices.create, { customerId, currency: "USD", lineItems });
  await f.bob.mutation(api.users.softDelete, { confirmation: "delete my account" });
  await expect(f.alice.mutation(api.invoices.send, { invoiceId })).rejects.toThrow("no longer uses Scaly");
  expect((await f.alice.query(api.invoices.get, { invoiceId }))?.status).toBe("draft");

  const g = await fixture();
  await g.bob.mutation(api.users.softDelete, { confirmation: "delete my account" });
  await expect(g.alice.mutation(api.connections.connect, { code: g.bobCode })).rejects.toThrow("doesn't match any business");
});

test("deleting a business ends its connections instead of leaving them active", async () => {
  const f = await fixture();
  await f.alice.mutation(api.connections.connect, { code: f.bobCode });
  await f.bob.mutation(api.businesses.remove, { businessId: f.bobBusinessId });
  expect((await f.alice.query(api.connections.listMine, {}))[0].status).toBe("revoked");
});

test("an invoice cannot be voided or revised while a reported payment awaits an answer", async () => {
  const f = await delivered();
  const reportId = await f.bob.mutation(api.payments.report, { invoiceId: f.invoiceId, amountCents: 10000, paidAt: today(), operationId: "report" });
  await expect(f.alice.mutation(api.invoices.updateStatus, { invoiceId: f.invoiceId, status: "void" })).rejects.toThrow("reported payment");
  await expect(f.alice.mutation(api.invoices.revise, { invoiceId: f.invoiceId })).rejects.toThrow("reported payment");
  await f.alice.mutation(api.payments.rejectReport, { reportId, operationId: "reject" });
  await f.alice.mutation(api.invoices.revise, { invoiceId: f.invoiceId });
  expect((await f.alice.query(api.invoices.get, { invoiceId: f.invoiceId }))?.status).toBe("void");
});

test("received invoices are listed newest first whatever their status", async () => {
  const f = await delivered();
  const later = await f.alice.mutation(api.invoices.create, { customerId: f.customerId, currency: "USD", lineItems });
  await f.alice.mutation(api.invoices.send, { invoiceId: later });
  await f.t.run(ctx => ctx.db.patch(later, { status: "overdue" }));
  const list = async (status?: "sent") => (await f.bob.query(api.invoices.listReceived, { limit: 10, ...(status ? { status } : {}) } as any)).invoices.map(invoice => invoice._id);
  expect(await list()).toEqual([later, f.invoiceId]);
  await f.t.run(async ctx => { await ctx.db.patch(later, { status: "paid" }); });
  expect(await list()).toEqual([later, f.invoiceId]);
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

test("connect, send, part-pay, report with TDS, settle, and both sides agree", async () => {
  const f = await delivered();
  await f.alice.mutation(api.payments.record, { invoiceId: f.invoiceId, amountCents: 4000, paidAt: today(), operationId: "part" });
  const reportId = await f.bob.mutation(api.payments.report, { invoiceId: f.invoiceId, amountCents: 5000, withholdingCents: 1000, withholdingRate: 10, withholdingBaseCents: 10000, paidAt: today(), operationId: "rest" });
  await f.alice.mutation(api.payments.confirmReport, { reportId, operationId: "confirm" });
  for (const side of [f.alice, f.bob]) {
    const detail = await side.query(api.payments.detail, { invoiceId: f.invoiceId });
    expect(detail.balance).toEqual({ cashCents: 9000, withheldCents: 1000, remainingCents: 0 });
  }
  expect((await f.bob.query(api.invoices.getReceived, { invoiceId: f.invoiceId }))?.status).toBe("paid");
  expect((await f.alice.query(api.payments.getRevenueAnalyticsComputed, {})).received.analytics[0].revenue).toBe(9000);
  expect((await f.bob.query(api.payments.getRevenueAnalyticsComputed, {})).paid.analytics[0].revenue).toBe(9000);
  await f.alice.mutation(api.invoices.remove, { invoiceId: f.invoiceId });
  expect((await f.bob.query(api.invoices.listReceived, {})).invoices).toEqual([]);
  expect((await f.alice.query(api.payments.getRevenueAnalyticsComputed, {})).received.analytics[0].revenue).toBe(0);
});
