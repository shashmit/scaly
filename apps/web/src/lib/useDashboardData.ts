import { useEffect, useMemo, useState } from "react";
import { api } from "../../../../convex/_generated/api";
import { withStatusMeta } from "../../../../shared/invoiceStatus";
import { onboardingStepsNeeded, type OnboardingStep } from "./onboarding";
import { liveErrorMessage, reportDeletedAccount, useLiveQuery, useWorkspaceSession } from "./convexLive";
import type { BusinessList, Customer, DashboardKpis, InvoiceRow, Kpi, RevenueAnalytics, User } from "./types";
import type { Doc } from "../../../../convex/_generated/dataModel";

type ChartPoint = { month: string; revenue: number };

const empty = {
  invoices: [] as InvoiceRow[], customers: [] as Customer[],
  dashboardKpisByType: {} as Record<string, Kpi>, analyticsKpisByType: {} as Record<string, Kpi>, paidKpisByType: {} as Record<string, Kpi>,
  revenueChart: { chartData: [] as ChartPoint[], maxChartRevenue: 1 },
  spendingChart: { chartData: [] as ChartPoint[], maxChartRevenue: 1 },
  userCurrency: "USD", userName: "", inboxCount: 0,
  user: null as User | null, reportingWarnings: [] as string[],
};

export type DashboardSources = {
  invoices: Doc<"invoices">[];
  customers: Customer[];
  kpis: DashboardKpis;
  analytics: RevenueAnalytics;
  user: User | null;
  businesses: BusinessList;
  inboxCount: number;
};

/**
 * Shapes the raw query results into what the dashboard renders, and works out
 * which setup steps the account still needs. Pure, so it is tested directly.
 *
 * Businesses come from their own live query rather than the memoised
 * `loadBusinesses` cache: that cache is module state, and sign-out is a
 * client-side redirect, so a new account created in the same tab used to
 * inherit the previous account's businesses and skip the "create your
 * business" onboarding step.
 */
export function buildDashboardSnapshot(sources: DashboardSources) {
  const { kpis, analytics, user } = sources;
  return {
    data: {
      invoices: sources.invoices.map(withStatusMeta),
      customers: sources.customers,
      dashboardKpisByType: (kpis.kpisByType ?? {}) as Record<string, Kpi>,
      analyticsKpisByType: (analytics.received?.kpisByType ?? analytics.analyticsKpisByType ?? {}) as Record<string, Kpi>,
      paidKpisByType: (analytics.paid?.kpisByType ?? analytics.paidKpisByType ?? {}) as Record<string, Kpi>,
      revenueChart: { chartData: (analytics.chartData ?? []) as ChartPoint[], maxChartRevenue: analytics.maxChartRevenue || 1 },
      spendingChart: { chartData: (analytics.paid?.chartData ?? []) as ChartPoint[], maxChartRevenue: analytics.paid?.maxChartRevenue || 1 },
      userCurrency: kpis.currency || user?.defaultCurrency || "USD",
      userName: user?.name || "",
      user,
      inboxCount: sources.inboxCount,
      reportingWarnings: [...new Set<string>([...(kpis.reportingWarnings ?? []), ...(analytics.reportingWarnings ?? [])])],
    },
    onboardingSteps: onboardingStepsNeeded({
      businesses: sources.businesses.businesses ?? [],
      customers: sources.customers,
      invoices: sources.invoices,
      user,
    }),
  };
}

/**
 * Everything the dashboard and the sidebar show, as live subscriptions. The
 * figures update by themselves when an invoice or payment changes, so there is
 * no refetch on focus and no "data changed" event to wait for.
 */
export function useDashboardData(_isLoaded: boolean, _userId: string | null | undefined) {
  const session = useWorkspaceSession();
  const on = session.ready ? {} : "skip";
  const invoices = useLiveQuery(api.invoices.list, on);
  const customers = useLiveQuery(api.customers.list, on);
  const kpis = useLiveQuery(api.invoices.getDashboardKpis, on);
  const analytics = useLiveQuery(api.payments.getRevenueAnalyticsComputed, on);
  const user = useLiveQuery(api.users.me, on);
  const businesses = useLiveQuery(api.businesses.list, on);
  // The inbox badge is secondary: if its read fails, the rest still renders.
  const inbox = useLiveQuery(api.invoices.receivedUnpaidCount, on);
  const [lastInboxCount, setLastInboxCount] = useState(0);
  useEffect(() => { if (inbox.data) setLastInboxCount(inbox.data.count); }, [inbox.data]);

  const failure = session.error ?? invoices.error ?? customers.error ?? kpis.error ?? analytics.error ?? user.error ?? businesses.error;
  useEffect(() => { if (failure) reportDeletedAccount(failure); }, [failure]);

  const snapshot = useMemo(() => {
    if (!invoices.data || !customers.data || !kpis.data || !analytics.data || user.data === undefined || !businesses.data) return null;
    return buildDashboardSnapshot({
      invoices: invoices.data, customers: customers.data, kpis: kpis.data, analytics: analytics.data,
      user: user.data, businesses: businesses.data, inboxCount: inbox.data?.count ?? lastInboxCount,
    });
  }, [invoices.data, customers.data, kpis.data, analytics.data, user.data, businesses.data, inbox.data, lastInboxCount]);

  // The setup wizard keeps the steps it started with: creating the business in
  // step one must not make that step vanish from under the person doing it.
  const [onboardingSteps, setOnboardingSteps] = useState<OnboardingStep[]>([]);
  const neededSteps = snapshot?.onboardingSteps.join(",") ?? "";
  useEffect(() => {
    if (!snapshot) return;
    setOnboardingSteps(previous => (previous.length ? previous : snapshot.onboardingSteps));
    // Only a change in what is needed should re-open the wizard.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [neededSteps]);

  // Subscriptions keep themselves current; callers that used to trigger a
  // refetch after a write can keep calling this, and it resolves at once.
  const loadData = () => Promise.resolve();

  return {
    ...(snapshot?.data ?? empty),
    loading: !snapshot && !failure,
    error: failure ? liveErrorMessage(failure) : null,
    onboardingSteps, setOnboardingSteps, loadData,
  };
}
