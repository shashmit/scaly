import { expect, test } from "bun:test";
import { resolveApiBaseUrl, proposalTotalCents } from "./api";

test("uses the same origin when production has no configured API URL", () => {
  expect(resolveApiBaseUrl(undefined, false)).toBe("");
});

test("AI proposal totals use line rounding and preserve adjustments", () => {
  expect(proposalTotalCents({ customerName: "Test", currency: "USD", taxCents: 125, discountCents: 50, lineItems: [
    { description: "first", quantity: 0.5, unitPriceCents: 1 },
    { description: "second", quantity: 0.5, unitPriceCents: 1 },
  ] })).toBe(77);
});
