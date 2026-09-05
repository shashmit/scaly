import { describe, expect, test } from "bun:test";
import { MISSING_RATE_WARNING, groupInvoicesByCustomer } from "./customerTotals";

const invoice = (over: Record<string, unknown> = {}) => ({
  _id: "i1",
  customerId: "c1",
  customerName: "Acme",
  currency: "USD",
  totalCents: 10_000,
  issueDate: "2026-01-01",
  ...over,
});

describe("groupInvoicesByCustomer", () => {
  test("sums a client's invoices into one row", () => {
    const { customers } = groupInvoicesByCustomer(
      [
        invoice({ _id: "i1", totalCents: 10_000 }),
        invoice({ _id: "i2", totalCents: 2_550 }),
      ],
      "USD"
    );
    expect(customers).toHaveLength(1);
    expect(customers[0].customerId).toBe("c1");
    expect(customers[0].invoiceCount).toBe(2);
    expect(customers[0].totalCents).toBe(12_550);
  });

  test("keeps separate clients apart", () => {
    const { customers } = groupInvoicesByCustomer(
      [
        invoice({ _id: "i1", customerId: "c1", customerName: "Acme", totalCents: 5_000 }),
        invoice({ _id: "i2", customerId: "c2", customerName: "Globex", totalCents: 9_000 }),
      ],
      "USD"
    );
    expect(customers.map(c => c.name)).toEqual(["Globex", "Acme"]);
  });

  test("sorts by total descending, then by name", () => {
    const { customers } = groupInvoicesByCustomer(
      [
        invoice({ _id: "i1", customerId: "c1", customerName: "Zeta", totalCents: 1_000 }),
        invoice({ _id: "i2", customerId: "c2", customerName: "Alpha", totalCents: 1_000 }),
        invoice({ _id: "i3", customerId: "c3", customerName: "Big", totalCents: 8_000 }),
      ],
      "USD"
    );
    expect(customers.map(c => c.name)).toEqual(["Big", "Alpha", "Zeta"]);
  });

  test("names the client from the most recent invoice snapshot", () => {
    const { customers } = groupInvoicesByCustomer(
      [
        invoice({ _id: "i1", customerName: "Acme Ltd", issueDate: "2026-03-01" }),
        invoice({ _id: "i2", customerName: "Acme", issueDate: "2026-01-01" }),
      ],
      "USD"
    );
    expect(customers[0].name).toBe("Acme Ltd");
    expect(customers[0].lastIssueDate).toBe("2026-03-01");
  });

  test("falls back to Unknown when no snapshot carries a name", () => {
    const { customers } = groupInvoicesByCustomer([invoice({ customerName: undefined })], "USD");
    expect(customers[0].name).toBe("Unknown");
  });

  test("converts a foreign invoice with a saved reporting rate", () => {
    const { customers, warnings } = groupInvoicesByCustomer(
      [
        invoice({ _id: "i1", currency: "USD", totalCents: 10_000 }),
        invoice({
          _id: "i2",
          currency: "EUR",
          totalCents: 10_000,
          reportingCurrency: "USD",
          reportingRate: 1.1,
        }),
      ],
      "USD"
    );
    expect(customers[0].totalCents).toBe(21_000);
    expect(warnings).toEqual([]);
  });

  test("excludes an unconvertible invoice from the total but still counts it", () => {
    const { customers, warnings } = groupInvoicesByCustomer(
      [
        invoice({ _id: "i1", currency: "USD", totalCents: 10_000 }),
        invoice({ _id: "i2", currency: "JPY", totalCents: 500_000 }),
      ],
      "USD"
    );
    expect(customers[0].totalCents).toBe(10_000);
    expect(customers[0].invoiceCount).toBe(2);
    expect(warnings).toEqual([MISSING_RATE_WARNING]);
  });

  test("reports the missing-rate warning once for many invoices", () => {
    const { warnings } = groupInvoicesByCustomer(
      [
        invoice({ _id: "i1", customerId: "c1", currency: "JPY" }),
        invoice({ _id: "i2", customerId: "c2", currency: "INR" }),
      ],
      "USD"
    );
    expect(warnings).toEqual([MISSING_RATE_WARNING]);
  });

  test("ignores a reporting rate saved against a different currency", () => {
    const { customers } = groupInvoicesByCustomer(
      [invoice({ currency: "EUR", totalCents: 10_000, reportingCurrency: "GBP", reportingRate: 0.9 })],
      "USD"
    );
    expect(customers[0].totalCents).toBe(0);
  });

  test("treats an invoice with no issue date as undated", () => {
    const { customers } = groupInvoicesByCustomer(
      [invoice({ _id: "i1", issueDate: undefined }), invoice({ _id: "i2", issueDate: "2026-02-02" })],
      "USD"
    );
    expect(customers[0].lastIssueDate).toBe("2026-02-02");
    expect(customers[0].name).toBe("Acme");
  });

  test("returns nothing for no invoices", () => {
    expect(groupInvoicesByCustomer([], "USD")).toEqual({ customers: [], warnings: [] });
  });
});
