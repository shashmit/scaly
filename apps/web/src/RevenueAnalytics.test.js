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

describe("two-sided analytics", () => {
  test("arrow keys move between the two money-flow tabs", () => {
    expect(revenueAnalytics.nextAnalyticsMode("received", "ArrowRight")).toBe("paid");
    expect(revenueAnalytics.nextAnalyticsMode("paid", "ArrowLeft")).toBe("received");
    expect(revenueAnalytics.nextAnalyticsMode("paid", "Home")).toBe("received");
    expect(revenueAnalytics.nextAnalyticsMode("received", "End")).toBe("paid");
    expect(revenueAnalytics.nextAnalyticsMode("received", "Enter")).toBeNull();
  });

  test("exposes Paid and Received as an accessible tab set", () => {
    const html = renderToStaticMarkup(createElement(revenueAnalytics.AnalyticsTabs, {
      active: "paid",
      onChange: () => {},
    }));

    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="Money flow"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain("Received");
    expect(html).toContain("Paid");
  });

  test("paid view describes confirmed outgoing cash and labels its breakdown", () => {
    const ledger = {
      analytics: [{ month: "2026-09", revenue: 42000, count: 2 }],
      chartData: [{ month: "2026-09", revenue: 42000, count: 2 }],
      forecastData: [],
      allChartData: [{ month: "2026-09", revenue: 42000, count: 2 }],
      maxChartRevenue: 42000,
      kpisByType: {
        kpi_month_paid: { valueCents: 42000, trend: "+10%" },
        kpi_payments_made: { valueCount: 2, trend: "+100%" },
        kpi_avg_payment_made: { valueCents: 21000, trend: "-45%" },
      },
      reportingWarnings: ["A paid total is incomplete."],
    };
    const html = renderToStaticMarkup(createElement(revenueAnalytics.AnalyticsLedgerView, {
      mode: "paid",
      ledger,
      currency: "USD",
    }));

    expect(html).toContain("Paid this month");
    expect(html).toContain("Confirmed payments on invoices you received.");
    expect(html).toContain("Amount paid");
    expect(html).toContain("A paid total is incomplete.");
  });

  test("empty paid KPIs render zeroes instead of missing-value dashes", () => {
    const ledger = { analytics: [], chartData: [], forecastData: [], allChartData: [], maxChartRevenue: 1, kpisByType: {} };
    const html = renderToStaticMarkup(createElement(revenueAnalytics.AnalyticsLedgerView, { mode: "paid", ledger, currency: "USD" }));

    expect(html).toContain("$0.00");
    expect(html).not.toContain(">—<");
  });
});
