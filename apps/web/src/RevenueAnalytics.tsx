import { useEffect, useState } from "react";
import { dashboardApi } from "./lib/api";
import { Loader } from "./components/Loader";
import { KPIWidget, comparableTrend } from "./DashboardWidgets";
import { EmptyState } from "./components/EmptyState";
import { MonthlyChart, formatMonth, type ChartMonth } from "./components/MonthlyChart";
import { Notice } from "./components/Notice";
import { formatMoney } from "./lib/format";

export interface AnalyticsLedger {
  analytics: ChartMonth[];
  chartData: ChartMonth[];
  allChartData: ChartMonth[];
  kpisByType: Record<string, any>;
  reportingWarnings?: string[];
}

const ANALYTICS_PAGE_CLASS = "page page-padded page-content-wide analytics-page";

/** The API includes zero-filled calendar buckets for chart continuity. */
export const recordedRevenueMonths = (months: ChartMonth[]) =>
  months.filter((month): month is ChartMonth & { count: number } => (month.count ?? 0) > 0);

const displayKpi = (kpi: any, currency: string, count = false) => {
  if (typeof kpi?.valueCents === "number") return formatMoney(kpi.valueCents, currency);
  if (typeof kpi?.valueCount === "number") return kpi.valueCount.toLocaleString();
  return kpi?.valueText || (count ? "0" : formatMoney(0, currency));
};

const FIGURES = [
  { key: "kpi_month_revenue", label: "Received this month", hint: "So far this month" },
  { key: "kpi_transactions", label: "Payments this month", hint: "So far this month", count: true },
  { key: "kpi_avg_transaction", label: "Average payment", hint: "This month" },
  { key: "kpi_forecast_next", label: "Next month, forecast", hint: "Projected from recent months" },
];

export function AnalyticsLedgerView({ ledger, currency }: { ledger: AnalyticsLedger; currency: string }) {
  const months = recordedRevenueMonths(ledger.analytics || []);
  const kpis = ledger.kpisByType || {};
  return (
    <>
      {!!ledger.reportingWarnings?.length && (
        <Notice tone="warning" title="This view is incomplete">
          {ledger.reportingWarnings.map((warning) => <p key={warning}>{warning}</p>)}
        </Notice>
      )}

      <div className="kpi-row">
        {FIGURES.map(({ key, label, hint, count }) => (
          <KPIWidget key={key} label={label} value={displayKpi(kpis[key], currency, count)} hint={hint}
            trend={key === "kpi_forecast_next" ? undefined : comparableTrend(kpis[key]?.trend, ledger.chartData)} />
        ))}
      </div>

      <section className="section" aria-labelledby="analytics-chart-title">
        <h2 id="analytics-chart-title" className="section-title">Received by month</h2>
        {months.length === 0
          ? <EmptyState icon="ticket" title="No payments received yet" body="Record a payment on an issued invoice and it will appear here." />
          : <MonthlyChart months={ledger.allChartData?.length ? ledger.allChartData : ledger.chartData} currency={currency} />}
      </section>

      {months.length > 0 && (
        <section className="section" aria-labelledby="analytics-table-title">
          <h2 id="analytics-table-title" className="section-title">Month by month</h2>
          <div className="table-container">
            <table className="table">
              <thead><tr><th>Month</th><th className="td-end">Received</th><th className="td-end">Payments</th><th className="td-end">Average</th></tr></thead>
              <tbody>{months.map((month) => (
                <tr key={month.month}>
                  <td className="td-num">{formatMonth(month.month, "numeric")}</td>
                  <td className="td-num td-end is-strong">{formatMoney(month.revenue, currency)}</td>
                  <td className="td-num td-end">{month.count}</td>
                  <td className="td-num td-end">{formatMoney(month.revenue / month.count, currency)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

export function RevenueAnalytics({ currency }: { currency: string }) {
  const [ledger, setLedger] = useState<AnalyticsLedger | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await dashboardApi.getAnalytics();
      setLedger({
        analytics: data.analytics || [], chartData: data.chartData || [], allChartData: data.allChartData || [],
        kpisByType: data.analyticsKpisByType || {}, reportingWarnings: data.reportingWarnings || [],
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Failed to load analytics");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadAnalytics(); }, []);

  if (loading) return <div className={ANALYTICS_PAGE_CLASS}><Loader label="Loading analytics..." /></div>;
  if (error || !ledger) return <div className={ANALYTICS_PAGE_CLASS}><Notice tone="error" title="Analytics could not be loaded" action={<button className="secondaryButton" onClick={() => void loadAnalytics()}>Retry</button>}>{error || "Analytics are unavailable."}</Notice></div>;

  return (
    <div className={ANALYTICS_PAGE_CLASS}>
      <header className="header">
        <div>
          <h1 className="header-title">Analytics</h1>
          <p className="header-lede">Cash recorded against your invoices over the last 12 months.</p>
        </div>
      </header>
      <AnalyticsLedgerView ledger={ledger} currency={currency} />
    </div>
  );
}
