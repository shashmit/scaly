import { expect, test } from "bun:test";
import { calculateSettlement, createOperationIdentity, allowedInvoiceTransitions } from "./paymentForm";

test("TDS uses the explicitly chosen base and leaves partial cash intact", () => {
  expect(calculateSettlement({ grossCents: 5000, baseCents: 10000, rate: 10, remainingCents: 12000 }))
    .toEqual({ amountCents: 4000, withholdingCents: 1000 });
});
test("fractional withholding rounds half up to a cent", () => {
  expect(calculateSettlement({ grossCents: 100, baseCents: 105, rate: 10, remainingCents: 100 }))
    .toEqual({ amountCents: 89, withholdingCents: 11 });
});
test("decimal TDS percentages do not lose the half cent to binary floating point", () => {
  expect(calculateSettlement({ grossCents: 250, baseCents: 250, rate: 64.6, remainingCents: 250 }))
    .toEqual({ amountCents: 88, withholdingCents: 162 });
});
test("rejects excess withholding, overpayments, empty and invalid settlements", () => {
  for (const input of [
    { grossCents: 100, baseCents: 2000, rate: 10, remainingCents: 100 },
    { grossCents: 101, baseCents: 100, rate: 0, remainingCents: 100 },
    { grossCents: 0, baseCents: 100, rate: 0, remainingCents: 100 },
    { grossCents: 100, baseCents: 100, rate: NaN, remainingCents: 100 },
  ]) expect(() => calculateSettlement(input)).toThrow();
});
test("keeps operation IDs for retries and renews on edits or success", () => {
  const identity = createOperationIdentity();
  const first = identity.forPayload("first");
  expect(identity.forPayload("first")).toBe(first);
  expect(identity.forPayload("changed")).not.toBe(first);
  const changed = identity.forPayload("changed");
  identity.succeeded();
  expect(identity.forPayload("changed")).not.toBe(changed);
});
test("paid cannot be set directly and issued invoices cannot return to draft", () => {
  expect(allowedInvoiceTransitions("draft")).toEqual(["sent", "void"]);
  expect(allowedInvoiceTransitions("sent")).toEqual(["overdue", "void"]);
  expect(allowedInvoiceTransitions("overdue")).toEqual(["void"]);
  expect(allowedInvoiceTransitions("paid")).toEqual([]);
  expect(allowedInvoiceTransitions("void")).toEqual([]);
});

test("a settlement with the TDS toggle off ignores the rate and base fields entirely", () => {
  const result = calculateSettlement({ grossCents: 90000, baseCents: NaN, rate: NaN, remainingCents: 100000, deductTds: false });
  expect(result).toEqual({ amountCents: 90000, withholdingCents: 0 });
});

test("a settlement with the TDS toggle on still validates the rate", () => {
  expect(() => calculateSettlement({ grossCents: 90000, baseCents: 100000, rate: NaN, remainingCents: 100000, deductTds: true })).toThrow();
});
