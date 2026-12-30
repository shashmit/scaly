import { expect, test } from "bun:test";
import { DEMO_DRAFT, demoAmounts, demoPrompt, demoView } from "./demo";

test("the opening invoice adds up at every stop", () => {
  expect(demoAmounts(DEMO_DRAFT)).toEqual({
    subtotalCents: 4000000, taxCents: 720000, totalCents: 4720000,
    firstCents: 2000000, withheldCents: 400000, lastCents: 2320000,
  });
});

test("whatever is typed, the payments sum to the total and never go negative", () => {
  for (const amount of ["", "abc", "-5", "0.01", "0.05", "7", "333.33", "1,250", "99999999999", "1e400"]) {
    for (const taxRate of ["", "x", "0", "7.25", "100", "900"]) {
      const a = demoAmounts({ ...DEMO_DRAFT, amount, taxRate });
      expect(a.firstCents + a.withheldCents + a.lastCents).toBe(a.totalCents);
      for (const cents of Object.values(a)) { expect(Number.isInteger(cents)).toBe(true); expect(cents).toBeGreaterThanOrEqual(0); }
      expect(() => demoView({ ...DEMO_DRAFT, amount, taxRate }, "2026-12-30", "2027-01-29")).not.toThrow();
    }
  }
});

test("the assistant prompt follows the form", () => {
  expect(demoPrompt(DEMO_DRAFT)).toBe("Invoice Kaveri Studio ₹40,000 for brand design, plus 18% GST.");
  expect(demoPrompt({ client: " ", work: "", amount: "99.5", taxRate: "", currency: "USD" })).toBe("Invoice my client $99.50 for the work.");
});
