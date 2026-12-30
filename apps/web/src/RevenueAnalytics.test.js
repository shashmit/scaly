import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as revenueAnalytics from "./RevenueAnalytics";

describe("revenue breakdown", () => {
  test("shows only months backed by recorded payments", () => {
    const months = [
      { month: "2026-09", revenue: 0, count: 0 },
      { month: "2026-08", revenue: 12500, count: 2 },
      { month: "2026-07", revenue: 0, count: 0 },
    ];

    expect(revenueAnalytics.recordedRevenueMonths?.(months)).toEqual([
      { month: "2026-08", revenue: 12500, count: 2 },
    ]);
  });

  test("keeps a real payment month even when currency conversion has no rate", () => {
    const months = [{ month: "2026-09", revenue: 0, count: 1 }];

    expect(revenueAnalytics.recordedRevenueMonths?.(months)).toEqual(months);
  });
});

const ledgerOf = (overrides = {}) => ({ analytics: [], chartData: [], allChartData: [], kpisByType: {}, ...overrides });
const view = (ledger) => renderToStaticMarkup(createElement(revenueAnalytics.AnalyticsLedgerView, { ledger, currency: "USD" }));

describe("analytics", () => {
  const months = [{ month: "2026-08", revenue: 21000, count: 1 }, { month: "2026-09", revenue: 42000, count: 2 }];

  test("shows cash received, its warnings and the months behind it", () => {
    const html = view(ledgerOf({
      analytics: months, chartData: months, allChartData: months,
      kpisByType: { kpi_month_revenue: { valueCents: 42000, trend: "+100%" } },
      reportingWarnings: ["A total is incomplete."],
    }));
    for (const text of ["Received this month", "$420.00", "+100%", "vs last month", "Sep 2026", "$210.00", "A total is incomplete."]) expect(html).toContain(text);
    expect(html).not.toContain("Paid this month");
  });

  test("growth from an empty month is not dressed up as a doubling", () => {
    const chart = [{ month: "2026-08", revenue: 0, count: 0 }, months[1]];
    const html = view(ledgerOf({ analytics: chart, chartData: chart, allChartData: chart, kpisByType: { kpi_month_revenue: { valueCents: 42000, trend: "+100%" } } }));
    expect(html).not.toContain("+100%");
    expect(html).toContain("So far this month");
  });

  test("with no payments the figures read zero and the page says what to do", () => {
    const html = view(ledgerOf());
    expect(html).toContain("$0.00");
    expect(html).toContain("No payments received yet");
    expect(html).not.toContain("month-chart");
  });
});
