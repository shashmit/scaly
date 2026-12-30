import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_DASHBOARD_LAYOUT, KPIWidget, RecentInvoicesWidget, RevenueTrendWidget, WidgetPicker, comparableTrend, toDashboardLayout } from "./DashboardWidgets";

const noop = () => {};
const props = { invoices: [], selectedInvoices: [], toggleSelection: noop, toggleSelectAll: noop, onNewInvoice: noop, onDownloadSelected: async () => {}, onViewInvoice: noop, onEditInvoice: noop };

test("the default dashboard is three KPIs plus recent invoices", () => {
  expect(DEFAULT_DASHBOARD_LAYOUT).toEqual(["kpi_outstanding", "kpi_overdue", "kpi_paid", "recent_invoices"]);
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

test("dashboard widget picker groups invoices and money received", () => {
  const html = renderToStaticMarkup(createElement(WidgetPicker, {
    selected: ["kpi_month_revenue", "recent_invoices"],
    onToggle: noop,
  }));

  expect(html).toContain("Money received");
  expect(html).toContain("Invoices");
  expect(html).toContain('aria-pressed="true"');
  expect(html).toContain('aria-pressed="false"');
});

test("the monthly chart asks for a payment before there is one", () => {
  const html = renderToStaticMarkup(createElement(RevenueTrendWidget, { chartData: [{ month: "2026-09", revenue: 0 }], currency: "USD", onOpen: noop }));
  expect(html).toContain("Received by month");
  expect(html).toContain("Record a payment on an issued invoice");
  expect(html).not.toContain("month-chart");
});

test("a layout saved before the Paid widgets were removed still loads", () => {
  expect(toDashboardLayout(["kpi_month_paid", "kpi_outstanding", "spending_trend", "recent_invoices"])).toEqual(["kpi_outstanding", "recent_invoices"]);
});

test("a trend needs a month to compare with", () => {
  expect(comparableTrend("+100%", [{ revenue: 0 }, { revenue: 500 }])).toBeUndefined();
  expect(comparableTrend("+25%", [{ revenue: 400 }, { revenue: 500 }])).toBe("+25%");
  expect(comparableTrend("Current balance", [{ revenue: 400 }, { revenue: 500 }])).toBeUndefined();
});

test("the outstanding figure says in words how much is late, not only in colour", () => {
  const html = renderToStaticMarkup(createElement(KPIWidget, { label: "Outstanding", value: "$100.00", split: { lateCents: 4000, totalCents: 10000, caption: "$40.00 of it is overdue" } }));
  expect(html).toContain("$40.00 of it is overdue");
  expect(html).toContain("kpi-split");
});
