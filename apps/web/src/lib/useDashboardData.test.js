import { expect, test } from "bun:test";
import { businessesApi, customersApi, dashboardApi, invoicesApi, usersApi } from "./api";
import { invalidateBusinesses, loadBusinesses, setBusinessCacheOwner } from "./business";
import { fetchDashboardSnapshot } from "./useDashboardData";

const stub = (target, name, impl) => {
  const original = target[name];
  target[name] = impl;
  return () => { target[name] = original; };
};

const emptyAccount = () => [
  stub(invoicesApi, "list", async () => ({ invoices: [] })),
  stub(customersApi, "list", async () => ({ customers: [] })),
  stub(dashboardApi, "getMetrics", async () => ({ kpisByType: {} })),
  stub(dashboardApi, "getAnalytics", async () => ({ analyticsKpisByType: {}, chartData: [] })),
  stub(usersApi, "getMe", async () => ({ user: { name: "New" } })),
  stub(invoicesApi, "inboxCount", async () => ({ count: 0 })),
];

test("a brand-new account is asked for a business first, even after another account used this tab", async () => {
  const restores = emptyAccount();
  let businessReads = 0;
  restores.push(stub(businessesApi, "list", async () => {
    businessReads++;
    // First read: the previous account, which already had a sender business.
    if (businessReads === 1) return { businesses: [{ _id: "synthetic-old", name: "Old Co" }], defaultBusinessId: "synthetic-old" };
    return { businesses: [], defaultBusinessId: null };
  }));
  try {
    setBusinessCacheOwner("synthetic-account-old");
    await loadBusinesses(); // primes the module cache as the previous account would
    const snapshot = await fetchDashboardSnapshot(0);
    expect(snapshot.onboardingSteps).toEqual(["business", "customer"]);
    expect(snapshot.onboardingSteps[0]).toBe("business");
  } finally {
    restores.forEach(restore => restore());
    setBusinessCacheOwner(null);
    invalidateBusinesses();
  }
});

test("an account with a business is only asked for a customer", async () => {
  const restores = emptyAccount();
  restores.push(stub(businessesApi, "list", async () => ({ businesses: [{ _id: "b1" }], defaultBusinessId: "b1" })));
  try {
    const snapshot = await fetchDashboardSnapshot(0);
    expect(snapshot.onboardingSteps).toEqual(["customer"]);
  } finally {
    [...restores].reverse().forEach(restore => restore());
  }
});

test("dashboard snapshot keeps paid KPIs and spending chart for selectable widgets", async () => {
  const restores = emptyAccount();
  restores.push(stub(businessesApi, "list", async () => ({ businesses: [{ _id: "b1" }], defaultBusinessId: "b1" })));
  restores.push(stub(dashboardApi, "getAnalytics", async () => ({
    analyticsKpisByType: {},
    chartData: [],
    paid: {
      kpisByType: { kpi_month_paid: { valueCents: 42000, trend: "+10%" } },
      chartData: [{ month: "2026-09", revenue: 42000, count: 2 }],
      maxChartRevenue: 42000,
    },
  })));
  try {
    const snapshot = await fetchDashboardSnapshot(0);
    expect(snapshot.data.paidKpisByType.kpi_month_paid.valueCents).toBe(42000);
    expect(snapshot.data.spendingChart).toEqual({
      chartData: [{ month: "2026-09", revenue: 42000, count: 2 }],
      maxChartRevenue: 42000,
    });
  } finally {
    [...restores].reverse().forEach(restore => restore());
  }
});
