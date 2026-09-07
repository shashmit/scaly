import { useEffect, useState } from "react";
import { dashboardApi } from "./lib/api";
import { Loader } from "./components/Loader";
import { KPIWidget } from "./DashboardWidgets";
import { EmptyState } from "./components/EmptyState";

export interface RevenueMonth {
  month: string;
  revenue: number;
  count: number;
  isForecast?: boolean;
}

export interface AnalyticsLedger {
  analytics: RevenueMonth[];
  chartData: RevenueMonth[];
  forecastData: RevenueMonth[];
  allChartData: RevenueMonth[];
  maxChartRevenue: number;
  kpisByType: Record<string, any>;
  reportingWarnings?: string[];
}

type AnalyticsMode = "received" | "paid";

export function nextAnalyticsMode(active: AnalyticsMode, key: string): AnalyticsMode | null {
  if (key === "Home") return "received";
  if (key === "End") return "paid";
  if (key === "ArrowLeft" || key === "ArrowUp" || key === "ArrowRight" || key === "ArrowDown") {
    return active === "received" ? "paid" : "received";
  }
  return null;
}

interface RevenueAnalyticsProps {
  onBack: () => void;
  currency: string;
  initialMode?: AnalyticsMode;
}

const ANALYTICS_PAGE_CLASS = "page page-padded page-content-wide analytics-page";

/** The API includes zero-filled calendar buckets for chart continuity. */
export const recordedRevenueMonths = (months: RevenueMonth[]) =>
  months.filter((month) => month.count > 0);

export function AnalyticsTabs({ active, onChange }: { active: AnalyticsMode; onChange: (mode: AnalyticsMode) => void }) {
  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const next = nextAnalyticsMode(active, event.key);
    if (!next) return;
    event.preventDefault();
    onChange(next);
    document.getElementById(`analytics-tab-${next}`)?.focus();
  };
  return (
    <div className="analytics-tabs" role="tablist" aria-label="Money flow">
      {(["received", "paid"] as const).map((mode) => (
        <button
          key={mode}
          id={`analytics-tab-${mode}`}
          className={`analytics-tab${active === mode ? " is-active" : ""}`}
          type="button"
          role="tab"
          aria-selected={active === mode}
          aria-controls={`analytics-panel-${mode}`}
          tabIndex={active === mode ? 0 : -1}
          onClick={() => onChange(mode)}
          onKeyDown={handleKeyDown}
        >
          <span className={`analytics-tab-mark analytics-tab-mark--${mode}`} aria-hidden="true" />
          {mode === "received" ? "Received" : "Paid"}
        </button>
      ))}
    </div>
  );
}

const formatMoney = (cents: number, currency: string) => new Intl.NumberFormat("en-US", {
  style: "currency",
  currency,
}).format(cents / 100);

const formatMonth = (monthValue: string) => {
  const [year, month] = monthValue.split("-");
  return new Date(Number(year), Number(month) - 1).toLocaleDateString("en-US", { month: "short", year: "2-digit" });
};

const displayKpi = (kpi: any, currency: string, count = false) => {
  if (!kpi) return count ? "0" : formatMoney(0, currency);
  if (typeof kpi.valueCents === "number") return formatMoney(kpi.valueCents, currency);
  if (typeof kpi.valueCount === "number") return kpi.valueCount.toLocaleString();
  return kpi.valueText || "—";
};

function smoothPath(points: Array<{ x: number; y: number }>) {
  if (points.length < 2) return "";
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 0; index < points.length - 1; index++) {
    const p0 = index > 0 ? points[index - 1] : points[index];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = index < points.length - 2 ? points[index + 2] : p2;
    path += ` C ${p1.x + (p2.x - p0.x) / 6} ${p1.y + (p2.y - p0.y) / 6}, ${p2.x - (p3.x - p1.x) / 6} ${p2.y - (p3.y - p1.y) / 6}, ${p2.x} ${p2.y}`;
  }
  return path;
}

export function AnalyticsLedgerView({ mode, ledger, currency }: { mode: AnalyticsMode; ledger: AnalyticsLedger; currency: string }) {
  const isReceived = mode === "received";
  const months = recordedRevenueMonths(ledger.analytics || []);
  const hasActivity = months.length > 0;
  const chartData = ledger.chartData || [];
  const forecastData = isReceived ? ledger.forecastData || [] : [];
  const timeline = isReceived ? ledger.allChartData || chartData : chartData;
  const maxValue = Math.max(ledger.maxChartRevenue || 1, 1);
  const chartHeight = 330;
  const chartWidth = 1000;
  const padding = 58;
  const x = (index: number) => padding + index * ((chartWidth - 2 * padding) / Math.max(timeline.length - 1, 1));
  const y = (value: number) => chartHeight - padding - (value / maxValue) * (chartHeight - 2 * padding);
  const points = chartData.map((month, index) => ({ x: x(index), y: y(month.revenue) }));
  const line = smoothPath(points);
  const forecastPoints = forecastData.length && points.length
    ? [points[points.length - 1], ...forecastData.map((month, index) => ({ x: x(chartData.length + index), y: y(month.revenue) }))]
    : [];
  const forecastLine = smoothPath(forecastPoints);
  const area = points.length > 1 ? `${line} L ${points[points.length - 1].x} ${chartHeight - padding} L ${points[0].x} ${chartHeight - padding} Z` : "";
  const kpis = ledger.kpisByType || {};
  const cards = isReceived
    ? [
        ["This month", "kpi_month_revenue", "success"],
        ["Payments", "kpi_transactions", "info"],
        ["Average payment", "kpi_avg_transaction", "warning"],
        ["Next month, forecast", "kpi_forecast_next", "brand"],
      ] as const
    : [
        ["Paid this month", "kpi_month_paid", "warning"],
        ["Payments made", "kpi_payments_made", "info"],
        ["Average payment", "kpi_avg_payment_made", "brand"],
      ] as const;

  return (
    <section id={`analytics-panel-${mode}`} className="analytics-ledger" role="tabpanel" aria-labelledby={`analytics-tab-${mode}`}>
      <div className="analytics-ledger-intro">
        <div>
          <h2>{isReceived ? "Money received" : "Money paid"}</h2>
          <p>{isReceived ? "Confirmed cash collected from invoices you issued." : "Confirmed payments on invoices you received."}</p>
        </div>
        <span className={`flow-badge flow-badge--${mode}`}>{isReceived ? "Cash in" : "Cash out"}</span>
      </div>

      {!!ledger.reportingWarnings?.length && (
        <div className="analytics-warning" role="status">
          <strong>This view is incomplete</strong>
          {ledger.reportingWarnings.map((warning) => <p key={warning}>{warning}</p>)}
        </div>
      )}

      <div className={`dashboard-grid analytics-kpi-grid analytics-kpi-grid--${mode}`}>
        {cards.map(([label, key, tone]) => (
          <KPIWidget key={key} label={label} value={displayKpi(kpis[key], currency, key === "kpi_transactions" || key === "kpi_payments_made")} trend={kpis[key]?.trend || "+0%"} icon={null} tone={tone} />
        ))}
      </div>

      <div className="card analytics-chart-card">
        <div className="analytics-chart-head">
          <div><span className="eyebrow">Last 12 months</span><h2>{isReceived ? "Collection trend" : "Payment trend"}</h2></div>
          {hasActivity && (
            <div className="analytics-legend" aria-label="Chart legend">
              <span><i className={`legend-dot legend-dot--${mode}`} />{isReceived ? "Received" : "Paid"}</span>
              {forecastData.length > 0 && <span><i className="legend-line" />Forecast</span>}
            </div>
          )}
        </div>

        {!hasActivity ? (
          <EmptyState
            icon="ticket"
            title={isReceived ? "No payments received yet" : "No payments made yet"}
            body={isReceived
              ? "Payments appear here after they are recorded or a customer's payment report is confirmed."
              : "Payments appear here after a payment report for a received invoice is confirmed by the issuer."}
          />
        ) : (
          <div className="analytics-chart-scroll">
            <svg width="100%" height={chartHeight} viewBox={`0 0 ${chartWidth} ${chartHeight}`} role="img" aria-label={`${isReceived ? "Received" : "Paid"} payments over the last 12 months`}>
              <defs><linearGradient id={`analytics-gradient-${mode}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={isReceived ? "var(--forest)" : "var(--terracotta)"} stopOpacity="0.2" /><stop offset="100%" stopColor={isReceived ? "var(--forest)" : "var(--terracotta)"} stopOpacity="0" /></linearGradient></defs>
              {timeline.map((month, index) => <text key={month.month} x={x(index)} y={chartHeight - 20} textAnchor="middle" className="analytics-axis-label">{formatMonth(month.month)}</text>)}
              <line x1={padding} y1={chartHeight - padding} x2={chartWidth - padding} y2={chartHeight - padding} className="analytics-axis" />
              {area && <path d={area} fill={`url(#analytics-gradient-${mode})`} />}
              {line && <path d={line} className={`analytics-line analytics-line--${mode}`} />}
              {forecastLine && <path d={forecastLine} className="analytics-line analytics-line--forecast" />}
              {points.map((point, index) => <circle key={chartData[index].month} cx={point.x} cy={point.y} r="4" className={`analytics-point analytics-point--${mode}`} />)}
            </svg>
          </div>
        )}
      </div>

      {hasActivity && (
        <div className="card analytics-breakdown-card">
          <div className="card-header"><div><span className="eyebrow">By month</span><h2>Breakdown</h2></div></div>
          <div className="table-container">
            <table>
              <thead><tr><th>Month</th><th>{isReceived ? "Amount received" : "Amount paid"}</th><th>Payments</th><th>Average</th></tr></thead>
              <tbody>{months.map((month) => <tr key={month.month}><td className="mono">{formatMonth(month.month)}</td><td className={`td-num analytics-amount analytics-amount--${mode}`}>{formatMoney(month.revenue, currency)}</td><td className="td-num">{month.count}</td><td className="td-num">{formatMoney(month.revenue / month.count, currency)}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

export function RevenueAnalytics({ currency, initialMode = "received" }: RevenueAnalyticsProps) {
  const [response, setResponse] = useState<{ received: AnalyticsLedger; paid: AnalyticsLedger } | null>(null);
  const [active, setActive] = useState<AnalyticsMode>(initialMode);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await dashboardApi.getAnalytics();
      const legacy: AnalyticsLedger = {
        analytics: data.analytics || [], chartData: data.chartData || [], forecastData: data.forecastData || [], allChartData: data.allChartData || [],
        maxChartRevenue: data.maxChartRevenue || 1, kpisByType: data.analyticsKpisByType || {}, reportingWarnings: data.reportingWarnings || [],
      };
      setResponse({
        received: data.received || legacy,
        paid: data.paid || { analytics: [], chartData: [], forecastData: [], allChartData: [], maxChartRevenue: 1, kpisByType: data.paidKpisByType || {} },
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Failed to load analytics");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadAnalytics(); }, []);

  if (loading) return <div className={ANALYTICS_PAGE_CLASS}><Loader label="Loading analytics..." /></div>;
  if (error || !response) return <div className={ANALYTICS_PAGE_CLASS}><div className="analytics-error" role="alert"><p>{error || "Analytics are unavailable."}</p><button className="primaryButton" onClick={() => void loadAnalytics()}>Retry</button></div></div>;

  return (
    <div className={ANALYTICS_PAGE_CLASS}>
      <header className="header analytics-header">
        <div><p className="header-subtitle">Analytics · last 12 months</p><h1 className="header-title">Money in, money out</h1><p className="header-lede">A clear view of what your business received and paid.</p></div>
        <AnalyticsTabs active={active} onChange={setActive} />
      </header>
      <AnalyticsLedgerView key={active} mode={active} ledger={response[active]} currency={currency} />
    </div>
  );
}
