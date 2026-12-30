import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HistoryTable } from "./HistoryTable";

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

const table = (invoices) =>
  renderToStaticMarkup(
    createElement(HistoryTable, {
      invoices,
      selectedInvoiceId: null,
      onSelect: noop,
      empty: createElement("p", null, "nothing here"),
    }),
  );

test("the list names the client, the due date and the amount", () => {
  const html = table([invoice]);
  for (const text of ["<th>Client</th>", "<th>Due</th>", "Meridian", "Feb 1, 2026", "$120.00"]) expect(html).toContain(text);
});

test("a part-paid invoice shows what is left under its total", () => {
  expect(table([{ ...invoice, remainingCents: 4000 }])).toContain('<span class="cell-note">$40.00 left</span>');
  expect(table([{ ...invoice, remainingCents: 12000 }])).not.toContain("cell-note");
});

test("each row opens from a real button, and carries its status class", () => {
  const html = table([invoice]);
  expect(html).toContain('<button type="button" class="row-link">INV-014</button>');
  expect(html).toContain('<span class="status-pill status-overdue">Overdue</span>');
});

test("the open invoice is marked in the list", () => {
  const html = renderToStaticMarkup(
    createElement(HistoryTable, {
      invoices: [invoice],
      selectedInvoiceId: "j1",
      onSelect: noop,
      empty: null,
    }),
  );
  expect(html).toContain("history-row--selected");
  expect(html).toContain('aria-current="true"');
});

test("an empty list shows its empty state instead of a bare table header", () => {
  expect(table([])).toBe("<p>nothing here</p>");
});
