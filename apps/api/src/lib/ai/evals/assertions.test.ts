import { expect, test } from "bun:test";
import { CallBudget, checkAnalysis, checkClarification, checkDraft } from "./assertions";

test("evaluation catches default-currency substitution and amount changes", () => {
  const proposal = { currency: "INR", lineItems: [{ description: "Design", quantity: 1, unitPriceCents: 125000 }] };
  expect(checkDraft({ text: "", proposal }, "INR")).toBe(true);
  expect(checkDraft({ text: "INR", proposal: { ...proposal, currency: "USD" } }, "INR")).toBe(false);
  expect(checkDraft({ text: "", proposal: { ...proposal, lineItems: [{ ...proposal.lineItems[0], unitPriceCents: 1250 }] } }, "INR")).toBe(false);
  expect(checkClarification({ text: "Which currency does $ mean: USD or CAD?" })).toBe(true);
  expect(checkClarification({ text: "Which currency?", proposal })).toBe(false);
  expect(checkAnalysis({ text: "Currency: INR (₹)\nTotal 1,250.00" }, "INR")).toBe(true);
  expect(checkAnalysis({ text: "Currency: USD\nTotal 1,250.00" }, "INR")).toBe(false);
});

test("the call budget rejects the next call before it reaches the provider", () => {
  const budget = new CallBudget(2);
  budget.reserve(); budget.reserve();
  expect(() => budget.reserve()).toThrow("budget exhausted");
  expect(budget.calls).toBe(2);
});
