import { describe, expect, test } from "bun:test";
import { buildInvoiceView, formatMoney } from "./invoiceView";

const draftLines = [
  { description: "Design", quantity: 2, unitPrice: 150 },
  { description: "", quantity: 1, unitPrice: 0 },
];
const savedLines = [
  { description: "Design", quantity: 2, unitPriceCents: 15000, amountCents: 30000 },
];

test("fractional preview rows round half up before summing", () => {
  const view = buildInvoiceView({ invoice: { lineItems: [
    { description: "first", quantity: 0.5, unitPriceCents: 1 },
    { description: "second", quantity: 0.5, unitPriceCents: 1 },
  ] }, currencySymbol: "$" });
  expect(view.lines.map(line => line.amount)).toEqual(["$0.01", "$0.01"]);
  expect(view.subtotal).toBe("$0.02");
});

describe("formatMoney", () => {
  test("two decimals with a symbol", () => {
    expect(formatMoney(12345, "$")).toBe("$123.45");
    expect(formatMoney(0, "€")).toBe("€0.00");
  });
});

describe("sender", () => {
  test("snapshot wins over the live business", () => {
    const view = buildInvoiceView({
      invoice: { fromName: "Snapshot Co", lineItems: savedLines, currency: "USD" },
      business: { name: "Live Co" },
      currencySymbol: "$",
    });
    expect(view.from.heading).toBe("Snapshot Co");
    expect(view.hasSender).toBe(true);
  });
  test("live business used when there is no snapshot", () => {
    const view = buildInvoiceView({
      invoice: { businessId: "b1", lineItems: draftLines },
      business: { name: "Live Co", email: "hi@live.co" },
      currencySymbol: "$",
    });
    expect(view.from.heading).toBe("Live Co");
    expect(view.from.lines).toEqual(["hi@live.co"]);
  });
  test("no sender at all", () => {
    const view = buildInvoiceView({ invoice: { lineItems: [] }, currencySymbol: "$" });
    expect(view.hasSender).toBe(false);
  });
});

describe("customer", () => {
  test("null when no customer", () => {
    const view = buildInvoiceView({ invoice: { lineItems: [] }, currencySymbol: "$" });
    expect(view.billTo).toBeNull();
    expect(view.shipTo).toBeNull();
  });
  test("bill to address hidden by toggle", () => {
    const view = buildInvoiceView({
      invoice: { lineItems: [] },
      customer: { name: "Acme", billingAddress: "1 Main St", showBillingAddress: false },
      currencySymbol: "$",
    });
    expect(view.billTo.name).toBe("Acme");
    expect(view.billTo.address).toBe("");
  });
  test("ship to dropped when hidden", () => {
    const view = buildInvoiceView({
      invoice: { lineItems: [] },
      customer: { name: "Acme", shippingAddress: "2 Dock Rd", showShippingAddress: false },
      currencySymbol: "$",
    });
    expect(view.shipTo).toBeNull();
  });
  test("ship to says same as billing only when billing shows and shipping is blank", () => {
    const same = buildInvoiceView({
      invoice: { lineItems: [] },
      customer: { name: "Acme", billingAddress: "1 Main St" },
      currencySymbol: "$",
    });
    expect(same.shipTo).toEqual({ address: "", sameAsBilling: true, gstNumber: "" });

    const hiddenBilling = buildInvoiceView({
      invoice: { lineItems: [] },
      customer: { name: "Acme", billingAddress: "1 Main St", showBillingAddress: false },
      currencySymbol: "$",
    });
    expect(hiddenBilling.shipTo.sameAsBilling).toBe(false);

    const explicit = buildInvoiceView({
      invoice: { lineItems: [] },
      customer: { name: "Acme", billingAddress: "1 Main St", shippingAddress: "2 Dock Rd", gstNumber: "GST1" },
      currencySymbol: "$",
    });
    expect(explicit.shipTo).toEqual({ address: "2 Dock Rd", sameAsBilling: false, gstNumber: "GST1" });
  });
  test("saved invoice without a customer object reads its own snapshot", () => {
    const view = buildInvoiceView({
      invoice: {
        customerName: "Snap Customer",
        customerAddress: "9 Old Rd",
        customerEmail: "a@b.c",
        showShippingAddress: false,
        lineItems: savedLines,
      },
      currencySymbol: "$",
    });
    expect(view.billTo).toEqual({ name: "Snap Customer", address: "9 Old Rd", email: "a@b.c", phone: "", message: "" });
    expect(view.shipTo).toBeNull();
  });
  test("phone carries through from a live customer and from a snapshot", () => {
    const withCustomer = buildInvoiceView({
      invoice: { lineItems: [] },
      customer: { name: "Acme", phone: "+1 555 010 1234" },
      currencySymbol: "$",
    });
    expect(withCustomer.billTo.phone).toBe("+1 555 010 1234");

    const withSnapshot = buildInvoiceView({
      invoice: { customerName: "Snap Customer", customerPhone: "+1 555 999 0000", lineItems: [] },
      currencySymbol: "$",
    });
    expect(withSnapshot.billTo.phone).toBe("+1 555 999 0000");
  });
});

describe("lines and totals", () => {
  test("draft prices in decimals and saved prices in cents agree", () => {
    const draft = buildInvoiceView({ invoice: { lineItems: draftLines }, currencySymbol: "$" });
    const saved = buildInvoiceView({ invoice: { lineItems: savedLines }, currencySymbol: "$" });
    expect(draft.lines[0]).toEqual({ description: "Design", isPlaceholder: false, quantity: 2, unitPrice: "$150.00", amount: "$300.00" });
    expect(saved.lines[0]).toEqual(draft.lines[0]);
    expect(draft.subtotal).toBe("$300.00");
    expect(saved.total).toBe("$300.00");
  });
  test("empty description is a placeholder", () => {
    const view = buildInvoiceView({ invoice: { lineItems: draftLines }, currencySymbol: "$" });
    expect(view.lines[1].isPlaceholder).toBe(true);
    expect(view.lines[1].description).toBe("Item description...");
  });
  test("tax and discount come from the invoice", () => {
    const view = buildInvoiceView({
      invoice: { lineItems: savedLines, taxCents: 3000, discountCents: 1000 },
      currencySymbol: "$",
    });
    expect(view.tax).toBe("$30.00");
    expect(view.discount).toBe("$10.00");
    expect(view.showDiscount).toBe(true);
    expect(view.total).toBe("$320.00");
  });
  test("discount hidden at zero", () => {
    const view = buildInvoiceView({ invoice: { lineItems: savedLines }, currencySymbol: "$" });
    expect(view.showDiscount).toBe(false);
  });
  test("header fields default to empty strings and a placeholder number", () => {
    const view = buildInvoiceView({ invoice: { lineItems: [] }, currencySymbol: "$" });
    expect(view.invoiceNumber).toBe("INV-0000");
    expect(view.issueDate).toBe("");
    expect(view.note).toBe("");
  });
});

test("the buyer's GST number survives hiding the delivery address, and prints once", () => {
  const customer = { name: "Acme", gstNumber: "29ABCDE1234F1Z5" };
  const hidden = buildInvoiceView({ invoice: { lineItems: savedLines }, customer: { ...customer, showShippingAddress: false }, currencySymbol: "$" });
  expect(hidden.shipTo).toBeNull();
  expect(hidden.billTo.gstNumber).toBe("29ABCDE1234F1Z5");
  const shown = buildInvoiceView({ invoice: { lineItems: savedLines }, customer, currencySymbol: "$" });
  expect(shown.billTo.gstNumber).toBeUndefined();
  expect(shown.shipTo.gstNumber).toBe("29ABCDE1234F1Z5");
});
