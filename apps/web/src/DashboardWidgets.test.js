import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_DASHBOARD_LAYOUT, RecentInvoicesWidget } from "./DashboardWidgets";

const noop = () => {};
const props = { invoices: [], customers: [], selectedInvoices: [], toggleSelection: noop, toggleSelectAll: noop, onNewInvoice: noop, onDownloadSelected: async () => {}, onViewInvoice: noop, onEditInvoice: noop, userCurrency: "USD" };

test("the default dashboard is three KPIs plus recent invoices", () => {
  expect(DEFAULT_DASHBOARD_LAYOUT).toEqual(["kpi_overdue", "kpi_outstanding", "kpi_paid", "recent_invoices"]);
});

test("recent invoices no longer carries its own New invoice button", () => {
  const invoice = { _id: "i1", invoiceNumber: "INV-1", customerName: "Meridian", status: "sent", totalCents: 1000, currency: "USD", issueDate: "2026-09-01" };
  const html = renderToStaticMarkup(createElement(RecentInvoicesWidget, { ...props, invoices: [invoice] }));
  expect(html).toContain("Recent invoices");
  expect(html).not.toContain("New invoice");
});

test("an empty recent invoices widget still offers to create the first one", () => {
  const html = renderToStaticMarkup(createElement(RecentInvoicesWidget, props));
  expect(html).toContain("Create your first invoice");
});
