import { EmptyState } from "./components/EmptyState";

export type WidgetType = "kpi_outstanding" | "kpi_due" | "kpi_overdue" | "kpi_paid" | "kpi_month_revenue" | "kpi_transactions" | "kpi_avg_transaction" | "kpi_forecast_next" | "kpi_month_paid" | "kpi_payments_made" | "kpi_avg_payment_made" | "recent_invoices" | "revenue_trend" | "spending_trend";

/** What a new account sees: the three numbers that matter most, then the list. */
export const DEFAULT_DASHBOARD_LAYOUT: WidgetType[] = ["kpi_overdue", "kpi_outstanding", "kpi_paid", "recent_invoices"];

export const WIDGET_LABELS: Record<WidgetType, string> = {
  kpi_outstanding: "Outstanding Amount",
  kpi_due: "Due Amount",
  kpi_overdue: "Overdue Amount",
  kpi_paid: "Cash Received This Month",
  kpi_month_revenue: "Received This Month",
  kpi_transactions: "Payments Received",
  kpi_avg_transaction: "Average Received",
  kpi_forecast_next: "Next Month Forecast",
  kpi_month_paid: "Paid This Month",
  kpi_payments_made: "Payments Made",
  kpi_avg_payment_made: "Average Payment",
  recent_invoices: "Recent Invoices",
  revenue_trend: "Received Trend",
  spending_trend: "Paid Trend",
};

const WIDGET_GROUPS: Array<{ label: string; types: WidgetType[] }> = [
  { label: "Money received", types: ["kpi_paid", "kpi_month_revenue", "kpi_transactions", "kpi_avg_transaction", "kpi_forecast_next", "revenue_trend"] },
  { label: "Money paid", types: ["kpi_month_paid", "kpi_payments_made", "kpi_avg_payment_made", "spending_trend"] },
  { label: "Invoices", types: ["kpi_outstanding", "kpi_due", "kpi_overdue", "recent_invoices"] },
];

export function WidgetPicker({ selected, onToggle }: { selected: WidgetType[]; onToggle: (type: WidgetType) => void }) {
  return (
    <div className="widget-picker">
      {WIDGET_GROUPS.map((group) => (
        <section className="widget-picker-group" key={group.label} aria-labelledby={`widget-group-${group.label.replace(/\s/g, "-").toLowerCase()}`}>
          <div className="widget-picker-heading">
            <h4 id={`widget-group-${group.label.replace(/\s/g, "-").toLowerCase()}`}>{group.label}</h4>
            <span>{group.types.filter((type) => selected.includes(type)).length} selected</span>
          </div>
          <div className="widget-toggle-group">
            {group.types.map((type) => {
              const active = selected.includes(type);
              return (
                <button key={type} type="button" onClick={() => onToggle(type)} className={`widget-toggle${active ? " active" : ""}`} aria-pressed={active}>
                  <span>{WIDGET_LABELS[type]}</span><span className="widget-toggle-state" aria-hidden="true">{active ? "✓" : "+"}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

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
  /** Used only by the empty state; the header's New invoice button lives in the section head. */
  onNewInvoice?: () => void;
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
  title = "Revenue trend",
  emptyLabel = "No revenue recorded yet",
  tone = "received",
}: {
  chartData?: Array<{ month: string; revenue: number }>;
  maxRevenue?: number;
  trend?: string;
  onClick?: () => void;
  isClickable?: boolean;
  title?: string;
  emptyLabel?: string;
  tone?: "received" | "paid";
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
      className={`card trend-widget trend-widget--${tone} ${isClickable ? "clickable" : ""}`}
      style={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        padding: 0,
        overflow: "hidden",
      }}
      onClick={onClick}
      role={isClickable ? "button" : undefined}
      tabIndex={isClickable ? 0 : undefined}
      onKeyDown={isClickable ? (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onClick?.(); } } : undefined}
    >
      <div style={{ padding: "1.25rem 1.25rem 0 1.25rem" }}>
        <span className="eyebrow">Last 12 months</span>
        <h2 style={{ margin: "0.2rem 0 0" }}>{title}</h2>
        <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", margin: "0.35rem 0 0 0" }}>
          {!hasRevenue ? (
            emptyLabel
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
              <linearGradient id={`trendGradient-${tone}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={tone === "paid" ? "var(--terracotta)" : "var(--forest)"} stopOpacity="0.22" />
                <stop offset="100%" stopColor={tone === "paid" ? "var(--terracotta)" : "var(--forest)"} stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={areaPath} fill={`url(#trendGradient-${tone})`} />
            <path className={`trend-line trend-line--${tone}`} d={linePath} fill="none" stroke={tone === "paid" ? "var(--terracotta)" : "var(--forest)"} strokeWidth="3" vectorEffect="non-scaling-stroke" />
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
            {tone === "paid" ? "Confirm an invoice payment to see your trend" : "Record a payment to see your trend"}
          </div>
        )}
      </div>
    </div>
  );
}
