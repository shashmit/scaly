import { EmptyState } from "./components/EmptyState";

export type WidgetType = "kpi_outstanding" | "kpi_due" | "kpi_overdue" | "kpi_paid" | "kpi_month_revenue" | "kpi_transactions" | "kpi_avg_transaction" | "kpi_forecast_next" | "recent_invoices" | "revenue_trend";

export const WIDGET_LABELS: Record<WidgetType, string> = {
  kpi_outstanding: "Outstanding Amount",
  kpi_due: "Due Amount",
  kpi_overdue: "Overdue Amount",
  kpi_paid: "Paid This Month",
  kpi_month_revenue: "This Month Revenue",
  kpi_transactions: "Transactions",
  kpi_avg_transaction: "Avg. Transaction",
  kpi_forecast_next: "Next Month Forecast",
  recent_invoices: "Recent Invoices",
  revenue_trend: "Revenue Trend (Mini)",
};

export interface WidgetProps {
  metrics?: {
    totalRevenue: number;
    outstandingAmount: number;
    overdueAmount: number;
    revenueTrend: number;
  };
  invoices: any[];
  customers: any[];
  selectedInvoices: string[];
  toggleSelection: (id: string) => void;
  toggleSelectAll: () => void;
  onNewInvoice: () => void;
  onDownloadSelected: () => Promise<void>;
  onViewInvoice: (id: string) => void;
  onEditInvoice: (id: string) => void;
  onCardClick?: (type: string) => void;
  userCurrency: string;
}

export type KpiTone = "info" | "success" | "warning" | "danger" | "brand";

/** "+0%" is not good news — only a real move gets a colour. */
function deltaClass(trend: string) {
  const n = parseFloat(trend.replace(/[^0-9.+-]/g, ""));
  if (!Number.isFinite(n) || n === 0) return "";
  return n > 0 ? "kpi-delta-pill--up" : "kpi-delta-pill--down";
}

export function KPIWidget({
  label,
  value,
  trend,
  icon,
  tone = "info",
  onClick,
  isClickable,
}: {
  label: string;
  value: string;
  trend: string;
  icon: React.ReactNode;
  tone?: KpiTone;
  onClick?: () => void;
  isClickable?: boolean;
}) {
  return (
    <div
      className={`card kpi-card ${isClickable ? "clickable" : ""}`}
      style={{ height: "100%" }}
      onClick={onClick}
      role={isClickable ? "button" : undefined}
      tabIndex={isClickable ? 0 : undefined}
      onKeyDown={isClickable ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick?.(); } } : undefined}
    >
      <div className="kpi-head">
        <h3 className="kpi-label">{label}</h3>
        {icon && <div className={`kpi-icon kpi-icon--${tone}`}>{icon}</div>}
      </div>

      <span className="kpi-value">{value}</span>

      <div className="kpi-delta">
        <span className={`kpi-delta-pill ${deltaClass(trend)}`}>{trend}</span>
        <span>vs last month</span>
      </div>
    </div>
  );
}

export function RecentInvoicesWidget({ invoices, selectedInvoices = [], toggleSelection, toggleSelectAll, onNewInvoice, onDownloadSelected, onViewInvoice, onEditInvoice }: WidgetProps) {
  const fmtCurrency = (cents: number, currency: string) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency,
    }).format(cents / 100);
  };

  return (
    <div className="card" style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <div className="card-header">
        <div>
          <span className="eyebrow">Latest activity</span>
          <h2 style={{ margin: "0.2rem 0 0" }}>Recent invoices</h2>
        </div>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          {selectedInvoices.length > 0 && onDownloadSelected ? (
            <button className="secondaryButton" onClick={onDownloadSelected}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              Download ({selectedInvoices.length})
            </button>
          ) : null}
          {onNewInvoice && (
            <button className="primaryButton" onClick={onNewInvoice}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              New invoice
            </button>
          )}
        </div>
      </div>

      {invoices.length === 0 ? (
        <EmptyState
          icon="tram"
          title="Nothing on the road yet"
          body="Your first invoice will show up here the moment you send it."
          action={onNewInvoice && (
            <button className="primaryButton" onClick={onNewInvoice}>Create your first invoice</button>
          )}
        />
      ) : (
        <div className="table-container" style={{ flex: 1, overflow: "auto" }}>
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: "40px" }}>
                  <input
                    type="checkbox"
                    aria-label="Select all invoices"
                    checked={invoices.length > 0 && selectedInvoices.length === invoices.length}
                    onChange={toggleSelectAll}
                  />
                </th>
                <th>Invoice</th>
                <th>Client</th>
                <th>Date</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((invoice) => (
                <tr key={invoice._id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Select ${invoice.invoiceNumber}`}
                      checked={selectedInvoices.includes(invoice._id)}
                      onChange={() => toggleSelection && toggleSelection(invoice._id)}
                    />
                  </td>
                  <td className="td-num">{invoice.invoiceNumber}</td>
                  <td style={{ fontWeight: 500 }}>{invoice.customerName || "Unknown"}</td>
                  <td className="td-num" style={{ color: "var(--text-secondary)" }}>{invoice.issueDate}</td>
                  <td className="td-num" style={{ fontWeight: 500 }}>{fmtCurrency(invoice.totalCents, invoice.currency)}</td>
                  <td>
                    <span className={`status-pill ${invoice.statusClass}`}>
                      {invoice.statusLabel}
                    </span>
                  </td>
                  <td>
                    <div className="table-actions">
                      <button
                        className="ghostButton"
                        style={{ padding: "0.25rem 0.5rem", fontSize: "0.8rem" }}
                        onClick={() => onViewInvoice && onViewInvoice(invoice._id)}
                      >
                        View
                      </button>
                      <button
                        className="ghostButton"
                        style={{ padding: "0.25rem 0.5rem", fontSize: "0.8rem" }}
                        onClick={() => onEditInvoice && onEditInvoice(invoice._id)}
                      >
                        Edit
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function RevenueTrendWidget({
  chartData = [],
  maxRevenue = 1,
  trend,
  onClick,
  isClickable,
}: {
  chartData?: Array<{ month: string; revenue: number }>;
  maxRevenue?: number;
  trend?: string;
  onClick?: () => void;
  isClickable?: boolean;
}) {
  // Same geometry as the full RevenueAnalytics chart, scaled to the widget's
  // 300x100 viewBox. Points come from the monthly series the analytics query
  // already returns, so an empty account draws nothing rather than a mock curve.
  const hasRevenue = chartData.some((d) => d.revenue > 0);
  const width = 300;
  const height = 100;
  const getX = (i: number) => (i * width) / Math.max(chartData.length - 1, 1);
  const getY = (revenue: number) => height - (revenue / Math.max(maxRevenue, 1)) * (height - 10);

  const points = chartData.map((d, i) => ({ x: getX(i), y: getY(d.revenue) }));
  const linePath = points.length
    ? points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ")
    : "";
  const areaPath = points.length
    ? `${linePath} V${height} H${points[0].x} Z`
    : "";

  const isDown = trend?.startsWith("-") ?? false;

  return (
    <div
      className={`card ${isClickable ? "clickable" : ""}`}
      style={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        padding: 0,
        overflow: "hidden",
      }}
      onClick={onClick}
    >
      <div style={{ padding: "1.25rem 1.25rem 0 1.25rem" }}>
        <span className="eyebrow">Last 12 months</span>
        <h2 style={{ margin: "0.2rem 0 0" }}>Revenue trend</h2>
        <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", margin: "0.35rem 0 0 0" }}>
          {!hasRevenue ? (
            "No revenue recorded yet"
          ) : trend ? (
            <>
              Trending{" "}
              <span style={{ color: isDown ? "var(--text-error)" : "var(--text-success)", fontWeight: 600 }}>
                {isDown ? "down" : "up"} {trend.replace(/^[+-]/, "")}
              </span>{" "}
              this month
            </>
          ) : (
            "Monthly revenue"
          )}
        </p>
      </div>

      <div style={{ flex: 1, position: "relative", minHeight: "120px", marginTop: "1rem" }}>
        {hasRevenue ? (
          <svg width="100%" height="100%" viewBox="0 0 300 100" preserveAspectRatio="none" style={{ display: "block" }}>
            <defs>
              <linearGradient id="trendGradient" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--cobalt)" stopOpacity="0.22" />
                <stop offset="100%" stopColor="var(--cobalt)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={areaPath} fill="url(#trendGradient)" />
            <path d={linePath} fill="none" stroke="var(--cobalt)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
          </svg>
        ) : (
          <div
            style={{
              height: "100%",
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "center",
              color: "var(--text-tertiary)",
              fontSize: "0.8125rem",
              paddingBottom: "1.1rem",
            }}
          >
            Record a payment to see your trend
          </div>
        )}
      </div>
    </div>
  );
}
