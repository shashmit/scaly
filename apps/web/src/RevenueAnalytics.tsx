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

/** The API includes zero-filled calendar buckets for chart continuity. */
export const recordedRevenueMonths = (months: RevenueMonth[]) =>
  months.filter((month) => month.count > 0);

interface RevenueAnalyticsProps {
  onBack: () => void;
  currency: string;
}

const ANALYTICS_PAGE_CLASS = "page page-padded page-content-wide analytics-page";

export function RevenueAnalytics({ currency }: RevenueAnalyticsProps) {
  const [data, setData] = useState<RevenueMonth[]>([]);
  const [chartData, setChartData] = useState<RevenueMonth[]>([]);
  const [forecastData, setForecastData] = useState<RevenueMonth[]>([]);
  const [allChartData, setAllChartData] = useState<RevenueMonth[]>([]);
  const [maxChartRevenue, setMaxChartRevenue] = useState(1);
  const [dashboardKpisByType, setDashboardKpisByType] = useState<Record<string, any>>({});
  const [analyticsKpisByType, setAnalyticsKpisByType] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadAnalytics();
  }, []);

  const loadAnalytics = async () => {
    try {
      setLoading(true);
      setError(null);
      const analyticsRes = await dashboardApi.getAnalytics();
      setData(analyticsRes.analytics || []);
      setChartData(analyticsRes.chartData || []);
      setForecastData(analyticsRes.forecastData || []);
      setAllChartData(analyticsRes.allChartData || []);
      setMaxChartRevenue(analyticsRes.maxChartRevenue || 1);
      setDashboardKpisByType(analyticsRes.dashboardKpisByType || {});
      setAnalyticsKpisByType(analyticsRes.analyticsKpisByType || {});
    } catch (err: any) {
      setError(err.message || "Failed to load analytics");
    } finally {
      setLoading(false);
    }
  };

  const formatCurrency = (cents: number) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency,
    }).format(cents / 100);
  };

  const formatMonth = (monthStr: string) => {
    const [year, month] = monthStr.split("-");
    return new Date(parseInt(year), parseInt(month) - 1).toLocaleDateString("en-US", {
      month: "short",
      year: "2-digit",
    });
  };

  if (loading) {
    return (
      <div className={ANALYTICS_PAGE_CLASS}>
        <Loader label="Loading analytics..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className={ANALYTICS_PAGE_CLASS}>
        <div style={{ padding: "2rem", textAlign: "center", color: "var(--text-error)" }}>
          <p>Error: {error}</p>
          <button className="primaryButton" onClick={loadAnalytics}>Retry</button>
        </div>
      </div>
    );
  }

  const getKpiDisplayValue = (kpi: any) => {
    if (!kpi) return "";
    if (typeof kpi.valueCents === "number") {
      return formatCurrency(kpi.valueCents);
    }
    if (typeof kpi.valueCount === "number") {
      return kpi.valueCount.toLocaleString();
    }
    return kpi.valueText || "";
  };

  // SVG Line Chart Helpers
  const chartHeight = 350;
  const chartWidth = 1000;
  const padding = 60; // Increased padding
  
  const getX = (index: number) => padding + (index * ((chartWidth - 2 * padding) / (Math.max(allChartData.length - 1, 1))));
  const getY = (revenue: number) => chartHeight - padding - ((revenue / maxChartRevenue) * (chartHeight - 2 * padding));

  // Catmull-Rom Spline to Cubic Bezier conversion for smooth path
  const getSmoothPath = (points: {x: number, y: number}[]) => {
    if (points.length < 2) return "";
    
    const p = points;
    let d = `M ${p[0].x} ${p[0].y}`;
    
    for (let i = 0; i < p.length - 1; i++) {
      const p0 = i > 0 ? p[i - 1] : p[i];
      const p1 = p[i];
      const p2 = p[i + 1];
      const p3 = i < p.length - 2 ? p[i + 2] : p[i + 1];

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;

      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;

      d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
    }
    return d;
  };

  const recordedMonths = recordedRevenueMonths(data);
  const hasRecordedPayments = recordedMonths.length > 0;
  const chartPoints = chartData.map((d, i) => ({ x: getX(i), y: getY(d.revenue) }));
  const smoothPath = getSmoothPath(chartPoints);
  const forecastPoints = forecastData.length > 0 && chartData.length > 0
    ? [
        chartPoints[chartPoints.length - 1],
        ...forecastData.map((d, i) => ({
          x: getX(chartData.length + i),
          y: getY(d.revenue),
        })),
      ]
    : [];
  const forecastPath = getSmoothPath(forecastPoints);
  
  // Area path (closed loop for gradient fill)
  const areaPath = chartPoints.length > 0 
    ? `${smoothPath} L ${chartPoints[chartPoints.length-1].x} ${chartHeight - padding} L ${chartPoints[0].x} ${chartHeight - padding} Z`
    : "";

  return (
    <div className={ANALYTICS_PAGE_CLASS}>
      <header className="header">
        <div>
          <p className="header-subtitle">Analytics · last 12 months</p>
          <h1 className="header-title">Revenue</h1>
          <p className="header-lede">Collected payments, grouped by the date they were received.</p>
        </div>
      </header>

      <div className="dashboard-grid" style={{ marginBottom: "2rem" }}>
        <KPIWidget
          label="This month"
          value={getKpiDisplayValue(analyticsKpisByType.kpi_month_revenue)}
          trend={analyticsKpisByType.kpi_month_revenue?.trend || "0%"}
          icon={null}
        />
        <KPIWidget
          label="Payments"
          value={getKpiDisplayValue(analyticsKpisByType.kpi_transactions)}
          trend={analyticsKpisByType.kpi_transactions?.trend || "0%"}
          icon={null}
        />
        <KPIWidget
          label="Average payment"
          value={getKpiDisplayValue(analyticsKpisByType.kpi_avg_transaction)}
          trend={analyticsKpisByType.kpi_avg_transaction?.trend || "0%"}
          icon={null}
        />
        <KPIWidget
          label="Next month, forecast"
          value={getKpiDisplayValue(analyticsKpisByType.kpi_forecast_next)}
          trend={analyticsKpisByType.kpi_forecast_next?.trend || "0%"}
          icon={null}
        />
      </div>

      <div className="card" style={{ padding: "clamp(1rem, 4vw, 2rem)", marginBottom: "2rem" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "2rem" }}>
          <div>
            <span className="eyebrow">Collected this month</span>
            <h2 className="kpi-value" style={{ margin: "0.2rem 0 0", fontSize: "clamp(1.6rem, 8vw, 2.4rem)" }}>
              {getKpiDisplayValue(analyticsKpisByType.kpi_month_revenue)}
            </h2>
          </div>
          {hasRecordedPayments && <div style={{ display: "flex", gap: "1rem" }}>
             <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--cobalt)' }}></div>
              <span className="eyebrow">Collected</span>
             </div>
             {forecastData.length > 0 && <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
               <div style={{ width: '16px', borderTop: '2px dashed var(--text-secondary)' }}></div>
               <span className="eyebrow">Forecast</span>
             </div>}
          </div>}
        </div>

        {!hasRecordedPayments ? (
          <EmptyState
            icon="ticket"
            title="No collected revenue yet"
            body="Creating or sending an invoice does not count as revenue. Mark an invoice Paid to record the payment here."
          />
        ) : <div style={{ width: "100%", overflowX: "auto" }}>
          <svg width="100%" height={chartHeight} viewBox={`0 0 ${chartWidth} ${chartHeight}`} style={{ overflow: "visible" }}>
            <defs>
              <linearGradient id="chartGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--cobalt)" stopOpacity="0.22" />
                <stop offset="100%" stopColor="var(--cobalt)" stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* X-Axis Labels */}
            {allChartData.map((d, i) => (
              <text
                key={i}
                x={getX(i)}
                y={chartHeight - 20}
                textAnchor="middle"
                fontSize="11"
                fontWeight="500"
                fontFamily="var(--font-mono)"
                fill="var(--text-secondary)"
              >
                {formatMonth(d.month)}
              </text>
            ))}
            
            {/* Horizontal Grid Lines (Minimal) */}
             <line
                x1={padding}
                y1={chartHeight - padding}
                x2={chartWidth - padding}
                y2={chartHeight - padding}
                stroke="var(--border-color)"
                strokeDasharray="4 4"
                opacity="0.5"
              />

            {/* Area Fill */}
            <path
              d={areaPath}
              fill="url(#chartGradient)"
              stroke="none"
            />

            {/* Smooth Line */}
            <path
              d={smoothPath}
              fill="none"
              stroke="var(--cobalt)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {forecastPath && <path
              d={forecastPath}
              fill="none"
              stroke="var(--text-secondary)"
              strokeWidth="2"
              strokeDasharray="7 7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />}
            
            {/* Data Points (Only on hover ideally, but let's show small ones) */}
            {chartPoints.map((p, i) => (
              <circle
                key={i}
                cx={p.x}
                cy={p.y}
                r="4"
                fill="var(--terracotta)"
                stroke="var(--bg-card)"
                strokeWidth="2"
              />
            ))}

          </svg>
        </div>}
      </div>

      {hasRecordedPayments && <div className="card">
        <div className="card-header">
          <div>
            <span className="eyebrow">By month</span>
            <h2 style={{ margin: "0.2rem 0 0" }}>Breakdown</h2>
          </div>
        </div>
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Month</th>
                <th>Revenue</th>
                <th>Payments</th>
                <th>Average</th>
              </tr>
            </thead>
            <tbody>
              {recordedMonths.map((item) => (
                <tr key={item.month}>
                  <td className="mono" style={{ fontWeight: 500 }}>{formatMonth(item.month)}</td>
                  <td className="td-num" style={{ fontWeight: 600, color: item.revenue > 0 ? "var(--text-success)" : "var(--text-tertiary)" }}>{formatCurrency(item.revenue)}</td>
                  <td className="td-num">{item.count || 0}</td>
                  <td className="td-num">{formatCurrency((item.count || 0) > 0 ? item.revenue / (item.count || 1) : 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>}
    </div>
  );
}
