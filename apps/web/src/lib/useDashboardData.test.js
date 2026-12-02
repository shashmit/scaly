import { expect, test } from "bun:test";
import { buildDashboardSnapshot } from "./useDashboardData";

// What each live query returns for an account with nothing in it yet.
const emptyAccount = (overrides = {}) => ({
  invoices: [],
  customers: [],
  kpis: { currency: "USD", reportingWarnings: [], kpisByType: {} },
  analytics: { reportingWarnings: [], chartData: [], maxChartRevenue: 1, analyticsKpisByType: {}, paidKpisByType: {} },
  user: { name: "New" },
  businesses: { businesses: [], defaultBusinessId: null },
  inboxCount: 0,
  ...overrides,
});

test("a brand-new account is asked for a business first, then a customer", () => {
  const snapshot = buildDashboardSnapshot(emptyAccount());
  expect(snapshot.onboardingSteps).toEqual(["business", "customer"]);
});

test("setup steps come from this account's own businesses, including archived ones not counting", () => {
  const archivedOnly = buildDashboardSnapshot(emptyAccount({ businesses: { businesses: [{ _id: "b0", archived: true }], defaultBusinessId: null } }));
  expect(archivedOnly.onboardingSteps[0]).toBe("business");
});

test("an account with a business is only asked for a customer", () => {
  const snapshot = buildDashboardSnapshot(emptyAccount({ businesses: { businesses: [{ _id: "b1" }], defaultBusinessId: "b1" } }));
  expect(snapshot.onboardingSteps).toEqual(["customer"]);
});

test("an account that skipped the customer step is not asked again", () => {
  const snapshot = buildDashboardSnapshot(emptyAccount({
    user: { name: "New", onboardingCustomerSkipped: true },
    businesses: { businesses: [{ _id: "b1" }], defaultBusinessId: "b1" },
  }));
  expect(snapshot.onboardingSteps).toEqual([]);
});

test("dashboard snapshot keeps paid KPIs and spending chart for selectable widgets", () => {
  const snapshot = buildDashboardSnapshot(emptyAccount({
    analytics: {
      reportingWarnings: [],
      analyticsKpisByType: {},
      chartData: [],
      paid: {
        kpisByType: { kpi_month_paid: { valueCents: 42000, trend: "+10%" } },
        chartData: [{ month: "2026-09", revenue: 42000, count: 2 }],
        maxChartRevenue: 42000,
      },
    },
  }));
  expect(snapshot.data.paidKpisByType.kpi_month_paid.valueCents).toBe(42000);
  expect(snapshot.data.spendingChart).toEqual({
    chartData: [{ month: "2026-09", revenue: 42000, count: 2 }],
    maxChartRevenue: 42000,
  });
});

test("invoices read straight from the database get the same status presentation the API adds", () => {
  const snapshot = buildDashboardSnapshot(emptyAccount({
    invoices: [{ _id: "i1", status: "void" }, { _id: "i2", status: "draft" }, { _id: "i3", status: "not-a-status" }],
  }));
  expect(snapshot.data.invoices.map(({ statusLabel, statusClass }) => [statusLabel, statusClass])).toEqual([
    ["Void", "cancelled"], ["Draft", "draft"], ["Unknown", "draft"],
  ]);
});

test("the reporting currency follows the KPI query, and warnings from both reads are merged once", () => {
  const warning = "Some receivables have no saved exchange rate for this reporting currency; totals exclude those amounts.";
  const snapshot = buildDashboardSnapshot(emptyAccount({
    kpis: { currency: "INR", reportingWarnings: [warning], kpisByType: {} },
    analytics: { reportingWarnings: [warning, "Another"], chartData: [], maxChartRevenue: 1 },
    inboxCount: 3,
  }));
  expect(snapshot.data.userCurrency).toBe("INR");
  expect(snapshot.data.reportingWarnings).toEqual([warning, "Another"]);
  expect(snapshot.data.inboxCount).toBe(3);
});
