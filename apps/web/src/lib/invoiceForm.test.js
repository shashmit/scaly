import { describe, test, expect } from "bun:test";
import { calculateInvoiceForm, hasAdjustments, ADJUSTMENTS_HINT } from "./invoiceForm";

test("draft totals preserve tax and discount and round each fractional line", () => {
  const result = calculateInvoiceForm({ tax: 1.25, discount: 0.5, lineItems: [
    { description: "first", quantity: 0.5, unitPrice: 0.01 },
    { description: "second", quantity: 0.5, unitPrice: 0.01 },
  ] });
  expect(result.lineItems.map(item => item.amountCents)).toEqual([1, 1]);
  expect(result.subtotalCents).toBe(2);
  expect(result.taxCents).toBe(125);
  expect(result.discountCents).toBe(50);
  expect(result.totalCents).toBe(77);
});

test("tax and discount are collapsed by default and expanded only when an invoice already has either", () => {
  expect(hasAdjustments({})).toBe(false);
  expect(hasAdjustments({ taxCents: 0, discountCents: 0 })).toBe(false);
  expect(hasAdjustments({ taxCents: 500 })).toBe(true);
  expect(hasAdjustments({ discountCents: 250 })).toBe(true);
});

test("totals work without tax or discount when the toggle is off", () => {
  const result = calculateInvoiceForm({ lineItems: [{ description: "service", quantity: 2, unitPrice: 10 }] });
  expect(result.taxCents).toBe(0);
  expect(result.discountCents).toBe(0);
  expect(result.totalCents).toBe(2000);
});

test("the adjustments hint explains the discount limit including tax", () => {
  expect(ADJUSTMENTS_HINT).toBe("Check quantities and amounts. Discount cannot exceed subtotal plus tax.");
});

describe("tax entered as a rate", () => {
  test("a rate becomes whole cents of the subtotal", async () => {
    const { taxFromRate } = await import("./invoiceForm");
    expect(taxFromRate(767251, 10)).toBe(76725);
    expect(taxFromRate(100000, 12.5)).toBe(12500);
    expect(taxFromRate(100000, 0)).toBe(0);
    expect(taxFromRate(0, 18)).toBe(0);
  });

  test("a stored amount that is a tidy percentage is shown as that rate", async () => {
    const { inferTaxRate } = await import("./invoiceForm");
    expect(inferTaxRate(800000, 64000)).toBe(8);
    expect(inferTaxRate(100000, 12500)).toBe(12.5);
  });

  test("an amount that is not a tidy percentage stays an amount", async () => {
    const { inferTaxRate } = await import("./invoiceForm");
    expect(inferTaxRate(1000000, 12345)).toBeNull();
    expect(inferTaxRate(100000, 0)).toBeNull();
    expect(inferTaxRate(0, 500)).toBeNull();
  });
});

describe("payment terms", () => {
  test("dates that match a standard term select it; anything else is custom", async () => {
    const { termFor, termLabel } = await import("./invoiceForm");
    expect(termFor("2026-11-11", "2026-11-25")).toBe("14");
    expect(termFor("2026-11-11", "2026-11-26")).toBe("custom");
    expect(termFor("2026-11-11", "2026-11-11")).toBe("0");
    expect(termLabel("2026-11-11", "2026-11-25")).toBe("Net 14");
    expect(termLabel("2026-11-11", "2026-11-11")).toBe("Due on receipt");
    expect(termLabel("2026-11-11", undefined)).toBe("Not set");
  });
});

test("a percentage tax rounds half up in decimal, not in floating point", async () => {
  const { taxFromRate } = await import("./invoiceForm");
  // 1.4% of 102.50 is exactly 1.435.
  expect(taxFromRate(10250, 1.4)).toBe(144);
});

describe("opening a chat draft", () => {
  test("without a due date the default term stands", async () => {
    const { prefillTerm } = await import("./invoiceForm");
    expect(prefillTerm("2026-11-11", { issueDate: "2026-12-01" })).toBeNull();
    expect(prefillTerm("2026-11-11", { issueDate: "2026-12-01", dueDate: "2026-12-15" })).toBe("14");
    expect(prefillTerm("2026-11-11", { dueDate: "2026-11-11" })).toBe("0");
  });

  test("the draft's currency wins for its own customer only", async () => {
    const { currencyForCustomer } = await import("./invoiceForm");
    const draft = { customerId: "a", currency: "USD" };
    expect(currencyForCustomer({ _id: "a", currency: "EUR" }, draft)).toBe("USD");
    expect(currencyForCustomer({ _id: "b", currency: "EUR" }, draft)).toBe("EUR");
    expect(currencyForCustomer({ _id: "b" }, draft)).toBeNull();
    expect(currencyForCustomer(undefined, draft)).toBeNull();
  });
});
