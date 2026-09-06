import { expect, test } from "bun:test";
import { getFunctionName } from "convex/server";
import { createInvoiceTools } from "./tools";
import { convexTest } from "convex-test";
import schema from "../../../../../convex/schema";
import { api } from "../../../../../convex/_generated/api";

const fakeConvex = (handlers: Record<string, (args: any) => any>) => ({
  mutation: async (ref: any, args: any) => {
    const name = getFunctionName(ref);
    if (!(name in handlers)) throw new Error(`Unexpected mutation ${name}`);
    return handlers[name](args);
  },
  query: async (ref: any, args: any) => {
    const name = getFunctionName(ref);
    if (!(name in handlers)) throw new Error(`Unexpected query ${name}`);
    return handlers[name](args);
  },
}) as any;

test("createCustomer saves supplied details and normalizes currency", async () => {
  let saved: any;
  const { tools } = createInvoiceTools({ convex: fakeConvex({
    "customers:create": (args) => { saved = args; return "c1"; },
  }), defaultCurrency: "USD" });
  const result = await tools.createCustomer.execute!({ name: " Northwind ", currency: "inr", showBillingAddress: false }, {} as any);
  expect(saved).toEqual({ name: "Northwind", currency: "INR", showBillingAddress: false });
  expect(result).toMatchObject({ status: "created", customerId: "c1", name: "Northwind" });
});

test("invoice and recurring drafts retain extracted currency over the account default", async () => {
  const { tools, getProposal, getRecurringProposal } = createInvoiceTools({
    convex: fakeConvex({}), defaultCurrency: "USD",
  });
  const details = { customerName: "Synthetic customer", currency: "INR",
    lineItems: [{ description: "Design", quantity: 1, unitPriceCents: 4000000 }] };
  const invoice = await tools.proposeInvoice.execute!(details, {} as any);
  expect(invoice).toMatchObject({ currency: "INR", total: 40000 });
  expect(getProposal()?.currency).toBe("INR");
  const recurring = await tools.proposeRecurringInvoice.execute!({ ...details, interval: "monthly" }, {} as any);
  expect(recurring).toMatchObject({ currency: "INR", total: 40000 });
  expect(getRecurringProposal()?.currency).toBe("INR");
});

test("customer currency edits normalize the specified currency without changing amounts or other fields", async () => {
  let saved: any;
  const { tools } = createInvoiceTools({ convex: fakeConvex({
    "customers:update": (args) => { saved = args; },
  }), defaultCurrency: "USD" });
  await tools.updateCustomer.execute!({ customerId: "c1", changes: { currency: "eur" } }, {} as any);
  expect(saved).toEqual({ customerId: "c1", currency: "EUR" });
});

test("updateCustomer preserves omitted fields and allows clearing text and disabling addresses", async () => {
  let saved: any;
  const { tools } = createInvoiceTools({ convex: fakeConvex({
    "customers:update": (args) => { saved = args; },
  }), defaultCurrency: "USD" });
  const result = await tools.updateCustomer.execute!({ customerId: "c1", changes: {
    email: "", showShippingAddress: false, name: undefined,
  } }, {} as any);
  expect(saved).toEqual({ customerId: "c1", email: "", showShippingAddress: false });
  expect(result).toEqual({ status: "updated", customerId: "c1", changedFields: ["email", "showShippingAddress"] });
});

test("customer tools reject invalid details before writing", async () => {
  const { tools } = createInvoiceTools({ convex: fakeConvex({}), defaultCurrency: "USD" });
  for (const input of [ { name: " " }, { name: "Northwind", email: "invalid" },
    { name: "Northwind", paymentTermsDays: -1 }, { name: "Northwind", message: "x".repeat(801) } ]) {
    await expect(tools.createCustomer.execute!(input, {} as any)).rejects.toThrow();
  }
  await expect(tools.updateCustomer.execute!({ customerId: "c1", changes: {} }, {} as any)).rejects.toThrow("Provide at least one field");
});

test("customer write failures propagate without success or retry", async () => {
  let calls = 0;
  const fail = () => { calls++; throw new Error("Customer not found or access denied"); };
  const { tools } = createInvoiceTools({ convex: fakeConvex({
    "customers:update": fail, "customers:create": fail,
  }), defaultCurrency: "USD" });
  await expect(tools.updateCustomer.execute!({ customerId: "other-user-customer", changes: { name: "Changed" } }, {} as any)).rejects.toThrow("access denied");
  await expect(tools.createCustomer.execute!({ name: "Northwind" }, {} as any)).rejects.toThrow("access denied");
  expect(calls).toBe(2);
});

test("listCustomers returns distinct ids for customers with the same name", async () => {
  const { tools } = createInvoiceTools({ convex: fakeConvex({
    "customers:list": () => [ { _id: "c1", name: "Northwind", email: "one@example.com" },
      { _id: "c2", name: "Northwind", email: "two@example.com" } ],
  }), defaultCurrency: "USD" });
  const result = await tools.listCustomers.execute!({}, {} as any);
  expect(result).toMatchObject({ count: 2, customers: [
    { id: "c1", name: "Northwind", email: "one@example.com" },
    { id: "c2", name: "Northwind", email: "two@example.com" },
  ] });
});

test("customer tools persist through authenticated mutations and reject another account's customer", async () => {
  const t = convexTest(schema, {
    "./_generated/server.ts": () => import("../../../../../convex/_generated/server"),
    "./customers.ts": () => import("../../../../../convex/customers"),
  });
  await t.run(async (ctx) => {
    await ctx.db.insert("users", { clerkUserId: "customer-tools-owner", name: "Test owner", email: "owner@example.test" });
    await ctx.db.insert("users", { clerkUserId: "customer-tools-other", name: "Test other", email: "other@example.test" });
  });
  const owner = t.withIdentity({ subject: "customer-tools-owner" });
  const other = t.withIdentity({ subject: "customer-tools-other" });
  const { tools } = createInvoiceTools({ convex: owner as any, defaultCurrency: "USD" });
  await tools.createCustomer.execute!({ name: "Synthetic customer", phone: "original", email: "customer@example.test" }, {} as any);
  const [customer] = await owner.query(api.customers.list, {});
  await tools.updateCustomer.execute!({ customerId: customer._id, changes: { phone: "updated" } }, {} as any);
  expect(await owner.query(api.customers.get, { customerId: customer._id })).toMatchObject({ phone: "updated", email: "customer@example.test" });
  expect(await other.query(api.customers.list, {})).toEqual([]);
  const otherTools = createInvoiceTools({ convex: other as any, defaultCurrency: "USD" }).tools;
  await expect(otherTools.updateCustomer.execute!({ customerId: customer._id, changes: { name: "Unauthorized" } }, {} as any)).rejects.toThrow("access denied");
  expect(await owner.query(api.customers.get, { customerId: customer._id })).toMatchObject({ name: "Synthetic customer" });
});

test("proposeRecurringInvoice only records a draft and reports the cadence", async () => {
  const { tools, getProposal, getRecurringProposal } = createInvoiceTools({ convex: fakeConvex({}), defaultCurrency: "USD" });
  const result = await (tools as any).proposeRecurringInvoice.execute({
    customerName: "Northwind", currency: "USD", interval: "monthly", startDate: "2026-10-01",
    lineItems: [{ description: "Retainer", quantity: 1, unitPriceCents: 250000 }],
  }, { toolCallId: "t1", messages: [] });
  expect(result).toMatchObject({ status: "awaiting_user_confirmation", customerName: "Northwind", interval: "monthly", startDate: "2026-10-01", total: 2500 });
  expect(getRecurringProposal()?.interval).toBe("monthly");
  expect(getProposal()).toBeNull();
});

test("listRecurringSchedules names the customer instead of leaking ids", async () => {
  const { tools } = createInvoiceTools({
    convex: fakeConvex({
      "recurring:list": () => [{ _id: "r1", customerId: "c1", currency: "USD", interval: "monthly", nextRunDate: "2026-10-01", status: "active",
        lineItems: [{ description: "Retainer", quantity: 1, unitPriceCents: 250000 }] }],
      "customers:list": () => [{ _id: "c1", name: "Northwind" }],
    }),
    defaultCurrency: "USD",
  });
  const result = await (tools as any).listRecurringSchedules.execute({}, { toolCallId: "t2", messages: [] });
  expect(result).toEqual({ count: 1, schedules: [{ customerName: "Northwind", interval: "monthly", nextRunDate: "2026-10-01", status: "active", total: 2500, currency: "USD", lineItemCount: 1 }] });
  expect(JSON.stringify(result)).not.toContain("c1");
});
