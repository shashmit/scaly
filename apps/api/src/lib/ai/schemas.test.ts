import { expect, test } from "bun:test";
import { recurringProposalSchema, confirmRecurringSchema } from "./schemas";

const base = { customerName: "Northwind", currency: "USD", lineItems: [{ description: "Retainer", quantity: 1, unitPriceCents: 250000 }] };

test("a recurring proposal needs a supported interval and a calendar start date", () => {
  expect(recurringProposalSchema.safeParse({ ...base, interval: "monthly" }).success).toBe(true);
  expect(recurringProposalSchema.safeParse({ ...base, interval: "monthly", startDate: "2026-10-01" }).success).toBe(true);
  expect(recurringProposalSchema.safeParse(base).success).toBe(false);
  expect(recurringProposalSchema.safeParse({ ...base, interval: "daily" }).success).toBe(false);
  expect(recurringProposalSchema.safeParse({ ...base, interval: "monthly", startDate: "Oct 1" }).success).toBe(false);
});

test("confirming a recurring proposal carries the reviewed ids and operation id", () => {
  const parsed = confirmRecurringSchema.parse({ operationId: "m1", conversationId: "conv", proposal: { ...base, interval: "weekly" }, resolved: { customerId: "c1" } });
  expect(parsed.proposal.interval).toBe("weekly");
  expect(parsed.resolved?.customerId).toBe("c1");
});
