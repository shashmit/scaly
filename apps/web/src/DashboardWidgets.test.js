import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_DASHBOARD_LAYOUT, RecentInvoicesWidget, RevenueTrendWidget, WidgetPicker } from "./DashboardWidgets";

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

test("dashboard widget picker groups both sides of the money flow", () => {
  const html = renderToStaticMarkup(createElement(WidgetPicker, {
    selected: ["kpi_month_paid", "recent_invoices"],
    onToggle: noop,
  }));

  expect(html).toContain("Money received");
  expect(html).toContain("Money paid");
  expect(html).toContain("Invoices");
  expect(html).toContain('aria-pressed="true"');
  expect(html).toContain('aria-pressed="false"');
});

test("trend widget can represent outgoing payments", () => {
  const html = renderToStaticMarkup(createElement(RevenueTrendWidget, {
    title: "Payment trend",
    emptyLabel: "No payments made yet",
    tone: "paid",
    chartData: [],
  }));

  expect(html).toContain("Payment trend");
  expect(html).toContain("No payments made yet");
  expect(html).toContain("trend-widget--paid");
});
