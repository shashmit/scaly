import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HistoryTable } from "./HistoryTable";
import { ledgerTabFor } from "../lib/invoiceLedger";

const noop = () => {};

const invoice = {
  _id: "j1",
  invoiceNumber: "INV-014",
  customerName: "Meridian",
  fromName: "Kettle Works",
  issueDate: "2026-01-02",
  dueDate: "2026-02-01",
  totalCents: 12000,
  currency: "USD",
  statusLabel: "Overdue",
  statusClass: "status-overdue",
};

const table = (view, invoices) =>
  renderToStaticMarkup(
    createElement(HistoryTable, {
      tab: ledgerTabFor(view),
      invoices,
      selectedInvoiceId: null,
      onSelect: noop,
      empty: createElement("p", null, "nothing here"),
    }),
  );

test("the raised side heads its list with the client column", () => {
  const html = table("history", [invoice]);
  expect(html).toContain("<th>Client</th>");
  expect(html).not.toContain("<th>Due</th>");
  expect(html).toContain("Meridian");
  expect(html).toContain("$120.00");
});

test("the received side heads its list with the sender and the due date", () => {
  const html = table("inbox", [invoice]);
  expect(html).toContain("<th>From</th>");
  expect(html).toContain("<th>Due</th>");
  expect(html).toContain("Kettle Works");
  expect(html).toContain("Feb 1, 2026");
  expect(html).not.toContain("<th>Client</th>");
});

test("status renders as a pill carrying its class on both sides", () => {
  const pill = '<span class="status-pill status-overdue">Overdue</span>';
  expect(table("history", [invoice])).toContain(pill);
  expect(table("inbox", [invoice])).toContain(pill);
});

test("the selected row is marked for the split view", () => {
  const html = renderToStaticMarkup(
    createElement(HistoryTable, {
      tab: ledgerTabFor("history"),
      invoices: [invoice],
      selectedInvoiceId: "j1",
      onSelect: noop,
      empty: null,
    }),
  );
  expect(html).toContain("history-row--selected");
  expect(html).toContain('aria-current="true"');
});

test("the empty state spans however many columns the side has", () => {
  expect(table("history", [])).toContain('colSpan="5"');
  expect(table("inbox", [])).toContain('colSpan="6"');
  expect(table("inbox", [])).toContain("nothing here");
});
