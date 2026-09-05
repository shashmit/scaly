import { expect, test } from "bun:test";
import { getFunctionName } from "convex/server";
import { createInvoiceTools } from "./tools";

const fakeConvex = (handlers: Record<string, (args: any) => any>) => ({
  query: async (ref: any, args: any) => {
    const name = getFunctionName(ref);
    if (!(name in handlers)) throw new Error(`Unexpected query ${name}`);
    return handlers[name](args);
  },
}) as any;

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
