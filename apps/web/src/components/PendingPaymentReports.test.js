import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PendingPaymentReports } from "./PendingPaymentReports";

const report = {
  reportId: "report-1", invoiceId: "invoice-1", invoiceNumber: "INV-0042", currency: "INR", payerName: "Meridian Traders",
  totalCents: 100000, amountCents: 90000, withholdingCents: 10000, withholdingRate: 10, withholdingBaseCents: 100000,
  paidAt: "2026-09-01", reportedAt: "2026-09-02T10:00:00.000Z",
};

test("renders nothing when no payments are awaiting confirmation", () => {
  expect(renderToStaticMarkup(createElement(PendingPaymentReports, { reports: [], onReview: () => {}, onOpen: () => {} }))).toBe("");
});

test("shows who paid, the invoice, the cash received and the TDS deducted, with confirm and reject actions", () => {
  const html = renderToStaticMarkup(createElement(PendingPaymentReports, { reports: [report], onReview: () => {}, onOpen: () => {} }));
  expect(html).toContain("Payments reported to you");
  expect(html).toContain("Meridian Traders");
  expect(html).toContain("INV-0042");
  expect(html).toContain("₹1,000.00");
  expect(html).toContain("₹900.00");
  expect(html).toContain("₹100.00");
  expect(html).toContain("10%");
  expect(html).toContain("Confirm");
  expect(html).toContain("Reject");
});

test("disables the actions while a review is in flight", () => {
  const html = renderToStaticMarkup(createElement(PendingPaymentReports, { reports: [report], busy: true, onReview: () => {}, onOpen: () => {} }));
  expect(html.match(/<button[^>]*disabled=""/g)?.length).toBe(2);
});
