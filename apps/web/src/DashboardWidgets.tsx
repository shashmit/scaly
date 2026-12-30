import { Check, Download, Plus } from "lucide-react";
import { EmptyState } from "./components/EmptyState";
import { formatDate, formatMoney } from "./lib/format";
import type { InvoiceStatusFilter } from "./lib/dashboardNavigation";
import type { Customer, InvoiceRow } from "./lib/types";

export type WidgetType = "kpi_outstanding" | "kpi_due" | "kpi_overdue" | "kpi_paid" | "kpi_month_revenue" | "kpi_transactions" | "kpi_avg_transaction" | "kpi_forecast_next" | "kpi_month_paid" | "kpi_payments_made" | "kpi_avg_payment_made" | "recent_invoices" | "revenue_trend" | "spending_trend";

/** What a new account sees: the three numbers that matter most, then the list. */
export const DEFAULT_DASHBOARD_LAYOUT: WidgetType[] = ["kpi_overdue", "kpi_outstanding", "kpi_paid", "recent_invoices"];

export const WIDGET_LABELS: Record<WidgetType, string> = {
  kpi_outstanding: "Total outstanding",
  kpi_due: "Not yet overdue",
  kpi_overdue: "Overdue",
  kpi_paid: "Cash received this month",
  kpi_month_revenue: "Received this month",
  kpi_transactions: "Payments received",
  kpi_avg_transaction: "Average received",
  kpi_forecast_next: "Next month forecast",
  kpi_month_paid: "Paid this month",
  kpi_payments_made: "Payments made",
  kpi_avg_payment_made: "Average payment",
  recent_invoices: "Recent invoices",
  revenue_trend: "Revenue trend",
  spending_trend: "Payment trend",
};

/**
 * How each KPI tile reads its number and where a click takes you. Tiles that
 * count invoices open the Invoices list already narrowed to that status;
 * tiles that count cash open the matching side of Analytics.
 */
export const KPI_WIDGETS: Partial<Record<WidgetType, {
  source: "dashboard" | "received" | "paid";
  tone?: KpiTone;
  hint?: string;
  opens?: { kind: "analytics"; mode: "received" | "paid" } | { kind: "invoices"; status: InvoiceStatusFilter | null };
}>> = {
  kpi_outstanding: { source: "dashboard", hint: "Sent and overdue invoices", opens: { kind: "invoices", status: null } },
  kpi_due: { source: "dashboard", hint: "Sent, not yet due", opens: { kind: "invoices", status: "sent" } },
  kpi_overdue: { source: "dashboard", tone: "danger", hint: "Past their due date", opens: { kind: "invoices", status: "overdue" } },
  kpi_paid: { source: "dashboard", opens: { kind: "analytics", mode: "received" } },
  kpi_month_revenue: { source: "received", opens: { kind: "analytics", mode: "received" } },
  kpi_transactions: { source: "received", opens: { kind: "analytics", mode: "received" } },
  kpi_avg_transaction: { source: "received", opens: { kind: "analytics", mode: "received" } },
  kpi_forecast_next: { source: "received", opens: { kind: "analytics", mode: "received" } },
  kpi_month_paid: { source: "paid", opens: { kind: "analytics", mode: "paid" } },
  kpi_payments_made: { source: "paid", opens: { kind: "analytics", mode: "paid" } },
  kpi_avg_payment_made: { source: "paid", opens: { kind: "analytics", mode: "paid" } },
};

/**
 * A saved layout is plain strings in the database. Keep only the widgets this
 * build knows, so a layout saved by a newer or older version cannot put an
 * unrenderable id on the dashboard.
 */
export function toDashboardLayout(saved: readonly string[]): WidgetType[] {
  return saved.filter((id): id is WidgetType => id in WIDGET_LABELS);
}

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
                  <span>{WIDGET_LABELS[type]}</span><span className="widget-toggle-state" aria-hidden="true">{active ? <Check size={14} /> : <Plus size={14} />}</span>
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
  invoices: InvoiceRow[];
  customers: Customer[];
  selectedInvoices: string[];
  toggleSelection: (id: string) => void;
  toggleSelectAll: () => void;
  /** Used only by the empty state; the header's New invoice button lives in the section head. */
  onNewInvoice?: () => void;
  onDownloadSelected: () => Promise<void>;
  onViewInvoice: (id: string) => void;
  onEditInvoice: (id: string) => void;
  /** Opens the full Invoices list. */
  onViewAll?: () => void;
  onCardClick?: (type: string) => void;
  userCurrency: string;
}

export type KpiTone = "info" | "success" | "warning" | "danger" | "brand";

/** A trend is a comparison only when it is a signed number: "+13%", "-4%", "+1". */
export function isDelta(trend?: string) {
  return typeof trend === "string" && /^[+\-−]?\d/.test(trend.trim());
}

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
  hint,
  tone,
  onClick,
  isClickable,
}: {
  label: string;
  value: string;
  /** A signed change ("+13%") or a plain caption ("Current balance"). */
  trend?: string;
  /** Says what the figure counts, when the trend is not a comparison. */
  hint?: string;
  /** Kept for callers that still pass one; tiles no longer draw an icon. */
  icon?: React.ReactNode;
  tone?: KpiTone;
  onClick?: () => void;
  isClickable?: boolean;
}) {
  const delta = isDelta(trend);
  return (
    <div
      className={`card kpi-card${isClickable ? " clickable" : ""}${tone === "danger" ? " kpi-card--danger" : ""}`}
      onClick={onClick}
      role={isClickable ? "button" : undefined}
      tabIndex={isClickable ? 0 : undefined}
      onKeyDown={isClickable ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick?.(); } } : undefined}
    >
      <h3 className="kpi-label">{label}</h3>
      <span className="kpi-value">{value}</span>
      <div className="kpi-delta">
        {delta ? (
          <>
            <span className={`kpi-delta-pill ${deltaClass(trend!)}`}>{trend}</span>
            <span>vs last month</span>
          </>
        ) : (
          <span>{hint || trend || "\u00a0"}</span>
        )}
      </div>
    </div>
  );
}

/** How many rows the dashboard shows before pointing at the full list. */
export const RECENT_LIMIT = 8;

export function RecentInvoicesWidget({ invoices, selectedInvoices = [], toggleSelection, toggleSelectAll, onNewInvoice, onDownloadSelected, onViewInvoice, onEditInvoice, onViewAll }: WidgetProps) {
  const shown = invoices.slice(0, RECENT_LIMIT);

  return (
    <div className="card recent-invoices-card">
      <div className="card-header">
        <h2>Recent invoices</h2>
        <div className="recent-invoices-actions">
          {selectedInvoices.length > 0 && onDownloadSelected ? (
            <button className="secondaryButton" onClick={onDownloadSelected}>
              <Download aria-hidden="true" size={16} />
              Download {selectedInvoices.length} as PDF
            </button>
          ) : null}
          {onViewAll && invoices.length > 0 && (
            <button type="button" className="ghostButton" onClick={onViewAll}>View all</button>
          )}
        </div>
      </div>

      {invoices.length === 0 ? (
        <EmptyState
          icon="tram"
          title="Nothing on the road yet"
          body="Your first invoice will show up here the moment you save it."
          action={onNewInvoice && (
            <button className="primaryButton" onClick={onNewInvoice}>Create your first invoice</button>
          )}
        />
      ) : (
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: "40px" }}>
                  <input
                    type="checkbox"
                    aria-label="Select all invoices"
                    checked={shown.length > 0 && shown.every((invoice) => selectedInvoices.includes(invoice._id))}
                    onChange={toggleSelectAll}
                  />
                </th>
                <th>Invoice</th>
                <th>Client</th>
                <th>Date</th>
                <th className="td-num td-end">Amount</th>
                <th>Status</th>
                <th><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((invoice) => (
                <tr key={invoice._id} className="history-row" onClick={() => onViewInvoice && onViewInvoice(invoice._id)}>
                  <td onClick={(event) => event.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${invoice.invoiceNumber}`}
                      checked={selectedInvoices.includes(invoice._id)}
                      onChange={() => toggleSelection && toggleSelection(invoice._id)}
                    />
                  </td>
                  <td className="td-num">
                    {/* A real button, so the row can be opened from the keyboard. */}
                    <button type="button" className="row-link" onClick={(event) => { event.stopPropagation(); onViewInvoice && onViewInvoice(invoice._id); }}>
                      {invoice.invoiceNumber}
                    </button>
                  </td>
                  <td style={{ fontWeight: 500 }}>{invoice.customerName || "Unknown"}</td>
                  <td className="td-num" style={{ color: "var(--text-secondary)" }}>{formatDate(invoice.issueDate)}</td>
                  <td className="td-num td-end" style={{ fontWeight: 500 }}>{formatMoney(invoice.totalCents, invoice.currency)}</td>
                  <td>
                    <span className={`status-pill ${invoice.statusClass}`}>
                      {invoice.statusLabel}
                    </span>
                  </td>
                  <td className="td-end" onClick={(event) => event.stopPropagation()}>
                    {/* Only a draft can be edited; an issued invoice is revised from its own page. */}
                    {invoice.status === "draft" && (
                      <button className="ghostButton row-action" onClick={() => onEditInvoice && onEditInvoice(invoice._id)}>
                        Edit
                      </button>
                    )}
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
        <h2 style={{ margin: 0 }}>{title}</h2>
        <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", margin: "0.35rem 0 0 0" }}>
          {!hasRevenue ? (
            emptyLabel
          ) : trend ? (
            <>
              Trending{" "}
              <span style={{ color: isDown ? "var(--text-error)" : "var(--text-success)", fontWeight: 600 }}>
                {isDown ? "down" : "up"} {trend.replace(/^[+-]/, "")}
              </span>{" "}
              this month · last 12 months
            </>
          ) : (
            "Last 12 months"
          )}
        </p>
      </div>

      <div style={{ flex: 1, position: "relative", minHeight: "120px", marginTop: "1rem" }}>
        {hasRevenue ? (
          <svg width="100%" height="100%" viewBox="0 0 300 100" preserveAspectRatio="none" style={{ display: "block" }}>
            <path d={areaPath} fill={tone === "paid" ? "var(--terracotta)" : "var(--forest)"} fillOpacity="0.1" />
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
