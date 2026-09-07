import { useCallback, useEffect, useRef, useState } from "react";
import { businessesApi, customersApi, dashboardApi, invoicesApi, usersApi } from "./api";
import { onboardingStepsNeeded, type OnboardingStep } from "./onboarding";
import { affectsDashboard, createDashboardRefresh } from "./dashboardRefresh";

const empty = {
  invoices: [] as any[], customers: [] as any[],
  dashboardKpisByType: {} as Record<string, any>, analyticsKpisByType: {} as Record<string, any>, paidKpisByType: {} as Record<string, any>,
  revenueChart: { chartData: [] as Array<{ month: string; revenue: number }>, maxChartRevenue: 1 },
  spendingChart: { chartData: [] as Array<{ month: string; revenue: number }>, maxChartRevenue: 1 },
  userCurrency: "USD", userName: "", inboxCount: 0,
  user: null as any, reportingWarnings: [] as string[],
};

/**
 * One dashboard read. Businesses come straight from the API rather than the
 * memoised `loadBusinesses` cache: that cache is module state, and sign-out is a
 * client-side redirect, so a new account created in the same tab used to
 * inherit the previous account's businesses and skip the "create your business"
 * onboarding step.
 */
export async function fetchDashboardSnapshot(previousInboxCount: number) {
  const [invoices, customers, metrics, analytics, profile, businesses, inbox] = await Promise.all([
    invoicesApi.list(), customersApi.list(), dashboardApi.getMetrics(), dashboardApi.getAnalytics(),
    usersApi.getMe(), businessesApi.list(), invoicesApi.inboxCount().catch(() => null),
  ]);
  return {
    data: {
      invoices: invoices.invoices || [], customers: customers.customers || [],
      dashboardKpisByType: metrics.kpisByType || {}, analyticsKpisByType: analytics.analyticsKpisByType || {},
      paidKpisByType: analytics.paid?.kpisByType || analytics.paidKpisByType || {},
      revenueChart: { chartData: analytics.chartData || [], maxChartRevenue: analytics.maxChartRevenue || 1 },
      spendingChart: { chartData: analytics.paid?.chartData || [], maxChartRevenue: analytics.paid?.maxChartRevenue || 1 },
      userCurrency: metrics.currency || profile.user?.defaultCurrency || "USD",
      userName: profile.user?.name || "", user: profile.user,
      inboxCount: inbox?.count ?? previousInboxCount,
      reportingWarnings: [...new Set<string>([...((metrics as any).reportingWarnings || []), ...((analytics as any).reportingWarnings || [])])],
    },
    onboardingSteps: onboardingStepsNeeded({
      businesses: businesses.businesses || [], customers: customers.customers || [], invoices: invoices.invoices || [],
      user: profile.user,
    }),
  };
}

export function useDashboardData(isLoaded: boolean, userId: string | null | undefined) {
  const [snapshot, setSnapshot] = useState({ owner: userId, data: empty });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [onboardingSteps, setOnboardingSteps] = useState<OnboardingStep[]>([]);
  const refresher = useRef<ReturnType<typeof createDashboardRefresh> | null>(null);
  // Kept outside state so a failed inbox read keeps the last known count.
  const inboxCountRef = useRef(0);
  const loadData = useCallback(() => refresher.current?.refresh() ?? Promise.resolve(), []);

  useEffect(() => {
    setSnapshot({ owner: userId, data: empty });
    inboxCountRef.current = 0;
    setOnboardingSteps([]);
    setLoading(true);
    setError(null);
    if (!isLoaded || !userId) return;
    let active = true;
    const queue = createDashboardRefresh(async () => {
      try {
        const snapshot = await fetchDashboardSnapshot(inboxCountRef.current);
        if (!active) return;
        inboxCountRef.current = snapshot.data.inboxCount;
        setSnapshot({ owner: userId, data: snapshot.data });
        setOnboardingSteps(previous => previous.length ? previous : snapshot.onboardingSteps);
        setError(null);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Failed to load dashboard");
      } finally {
        if (active) setLoading(false);
      }
    });
    refresher.current = queue;
    void queue.refresh(false);
    const onFocus = () => { if (document.visibilityState !== "hidden") void queue.refresh(false); };
    const onMutation = (event: Event) => {
      if (affectsDashboard((event as CustomEvent<{ path?: string }>).detail?.path)) void queue.refresh();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("scaly:data-changed", onMutation);
    return () => {
      active = false;
      queue.dispose();
      if (refresher.current === queue) refresher.current = null;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("scaly:data-changed", onMutation);
    };
  }, [isLoaded, userId]);

  return { ...(snapshot.owner === userId ? snapshot.data : empty), loading, error, onboardingSteps, setOnboardingSteps, loadData };
}
