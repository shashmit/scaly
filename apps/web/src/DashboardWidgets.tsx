import { Check, Download, Plus } from "lucide-react";
import { EmptyState } from "./components/EmptyState";
import { MonthlyChart, type ChartMonth } from "./components/MonthlyChart";
import { formatDate, formatMoney } from "./lib/format";
import type { InvoiceStatusFilter } from "./lib/dashboardNavigation";
import type { InvoiceRow } from "./lib/types";

export type WidgetType = "kpi_outstanding" | "kpi_due" | "kpi_overdue" | "kpi_paid" | "kpi_month_revenue" | "kpi_transactions" | "kpi_avg_transaction" | "kpi_forecast_next" | "recent_invoices" | "revenue_trend";

/** What a new account sees: the three numbers that matter most, then the list. */
export const DEFAULT_DASHBOARD_LAYOUT: WidgetType[] = ["kpi_outstanding", "kpi_overdue", "kpi_paid", "recent_invoices"];

export const WIDGET_LABELS: Record<WidgetType, string> = {
  kpi_outstanding: "Outstanding",
  kpi_due: "Not yet overdue",
  kpi_overdue: "Overdue",
  kpi_paid: "Cash received this month",
  kpi_month_revenue: "Received this month",
  kpi_transactions: "Payments received",
  kpi_avg_transaction: "Average received",
  kpi_forecast_next: "Next month forecast",
  recent_invoices: "Recent invoices",
  revenue_trend: "Received by month",
};

/**
 * Where each figure comes from and where a click takes you. Figures that count
 * invoices open the Invoices list already narrowed to that status; figures
 * that count cash open Analytics.
 */
export const KPI_WIDGETS: Partial<Record<WidgetType, {
  source: "dashboard" | "analytics";
  tone?: "danger";
  hint: string;
  opens: "analytics" | { status: InvoiceStatusFilter | null };
}>> = {
  kpi_outstanding: { source: "dashboard", hint: "Sent and overdue invoices", opens: { status: null } },
  kpi_due: { source: "dashboard", hint: "Sent, not yet due", opens: { status: "sent" } },
  kpi_overdue: { source: "dashboard", tone: "danger", hint: "Past their due date", opens: { status: "overdue" } },
  kpi_paid: { source: "dashboard", hint: "So far this month", opens: "analytics" },
  kpi_month_revenue: { source: "analytics", hint: "So far this month", opens: "analytics" },
  kpi_transactions: { source: "analytics", hint: "So far this month", opens: "analytics" },
  kpi_avg_transaction: { source: "analytics", hint: "This month", opens: "analytics" },
  kpi_forecast_next: { source: "analytics", hint: "Projected from recent months", opens: "analytics" },
};

/**
 * A saved layout is plain strings in the database. Keep only the widgets this
 * build knows, so a layout saved by a newer or older version cannot put an
 * unrenderable id on the dashboard.
 */
export function toDashboardLayout(saved: readonly string[]): WidgetType[] {
  return saved.filter((id): id is WidgetType => id in WIDGET_LABELS);
}

const WIDGET_GROUPS: Array<{ id: string; label: string; types: WidgetType[] }> = [
  { id: "invoices", label: "Invoices", types: ["kpi_outstanding", "kpi_due", "kpi_overdue", "recent_invoices"] },
  { id: "received", label: "Money received", types: ["kpi_paid", "kpi_month_revenue", "kpi_transactions", "kpi_avg_transaction", "kpi_forecast_next", "revenue_trend"] },
];

export function WidgetPicker({ selected, onToggle }: { selected: WidgetType[]; onToggle: (type: WidgetType) => void }) {
  return (
    <div className="widget-picker">
      {WIDGET_GROUPS.map(({ id, label, types }) => (
        <section key={id} aria-labelledby={`widget-group-${id}`}>
          <h3 id={`widget-group-${id}`}>{label}</h3>
          <div className="widget-toggle-group">
            {types.map((type) => {
              const active = selected.includes(type);
              return (
                <button key={type} type="button" onClick={() => onToggle(type)} className={`term-chip${active ? " is-active" : ""}`} aria-pressed={active}>
                  {active ? <Check size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
                  {WIDGET_LABELS[type]}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

/** A trend is a comparison only when it is a signed number: "+13%", "-4%", "+1". */
export function isDelta(trend?: string) {
  return typeof trend === "string" && /^[+\-−]?\d/.test(trend.trim());
}

/**
 * A month-on-month change, or nothing when last month was empty. The server
 * reports growth from zero as "+100%", which reads as if the figure doubled.
 */
export function comparableTrend(trend: string | undefined, months: Array<{ revenue: number }>): string | undefined {
  return isDelta(trend) && (months[months.length - 2]?.revenue ?? 0) > 0 ? trend : undefined;
}

/** "+0%" is not good news; only a real move gets a colour. */
function deltaClass(trend: string) {
  const n = parseFloat(trend.replace(/[^0-9.+-]/g, ""));
  if (!Number.isFinite(n) || n === 0) return "";
  return n > 0 ? "kpi-delta-pill--up" : "kpi-delta-pill--down";
}

/** One headline figure. Opens the list or chart behind it when it can. */
export function KPIWidget({ label, value, trend, hint, tone, split, onClick }: {
  label: string;
  value: string;
  /** A signed month-on-month change, e.g. "+13%". */
  trend?: string;
  /** Says what the figure counts, when there is no change to show. */
  hint?: string;
  tone?: "danger";
  /** How much of this figure is already late, drawn as a bar beneath it. */
  split?: { lateCents: number; totalCents: number; caption: string };
  onClick?: () => void;
}) {
  const body = (
    <>
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{value}</span>
      {split && split.totalCents > 0 && (
        <span className="kpi-split" aria-hidden="true">
          <i className="is-late" style={{ flexGrow: split.lateCents }} />
          <i className="is-due" style={{ flexGrow: Math.max(split.totalCents - split.lateCents, 0) }} />
        </span>
      )}
      <span className="kpi-delta">
        {isDelta(trend)
          ? <><span className={`kpi-delta-pill ${deltaClass(trend!)}`}>{trend}</span>{" "}vs last month</>
          : split?.caption ?? hint ?? "\u00a0"}
      </span>
    </>
  );
  const className = `kpi-card${split ? " kpi-card--lead" : ""}${tone === "danger" ? " kpi-card--danger" : ""}`;
  return onClick
    ? <button type="button" className={className} onClick={onClick}>{body}</button>
    : <div className={className}>{body}</div>;
}

/** How many rows the dashboard shows before pointing at the full list. */
export const RECENT_LIMIT = 8;

export function RecentInvoicesWidget({ invoices, selectedInvoices, toggleSelection, toggleSelectAll, onNewInvoice, onDownloadSelected, onViewInvoice, onEditInvoice, onViewAll }: {
  invoices: InvoiceRow[];
  selectedInvoices: string[];
  toggleSelection: (id: string) => void;
  toggleSelectAll: () => void;
  /** Offered by the empty state only; the sidebar always carries New invoice. */
  onNewInvoice: () => void;
  onDownloadSelected: () => Promise<void>;
  onViewInvoice: (id: string) => void;
  onEditInvoice: (id: string) => void;
  onViewAll?: () => void;
}) {
  const shown = invoices.slice(0, RECENT_LIMIT);

  return (
    <section className="section recent-invoices" aria-labelledby="recent-invoices-title">
      <div className="section-head">
        <h2 id="recent-invoices-title" className="section-title">Recent invoices</h2>
        <div className="section-actions">
          {selectedInvoices.length > 0 && (
            <button className="secondaryButton" onClick={onDownloadSelected}>
              <Download aria-hidden="true" size={16} />
              Download {selectedInvoices.length} as PDF
            </button>
          )}
          {onViewAll && invoices.length > 0 && <button type="button" className="ghostButton" onClick={onViewAll}>View all</button>}
        </div>
      </div>

      {invoices.length === 0 ? (
        <EmptyState
          icon="tram"
          title="No invoices yet"
          body="Create your first invoice and it will show up here."
          action={<button className="primaryButton" onClick={onNewInvoice}>Create your first invoice</button>}
        />
      ) : (
        <div className="table-container">
          <table className="table ledger-table ledger-table--select">
            <thead>
              <tr>
                <th className="cell-select">
                  <input
                    type="checkbox"
                    aria-label="Select all invoices"
                    checked={shown.every((invoice) => selectedInvoices.includes(invoice._id))}
                    onChange={toggleSelectAll}
                  />
                </th>
                <th>Invoice</th>
                <th>Client</th>
                <th>Due</th>
                <th className="td-end">Amount</th>
                <th>Status</th>
                <th><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((invoice) => (
                <tr key={invoice._id} className="history-row" onClick={() => onViewInvoice(invoice._id)}>
                  <td className="cell-select" onClick={(event) => event.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${invoice.invoiceNumber}`}
                      checked={selectedInvoices.includes(invoice._id)}
                      onChange={() => toggleSelection(invoice._id)}
                    />
                  </td>
                  <td className="cell-invoiceNumber td-num">
                    {/* A real button, so the row can be opened from the keyboard. */}
                    <button type="button" className="row-link" onClick={(event) => { event.stopPropagation(); onViewInvoice(invoice._id); }}>
                      {invoice.invoiceNumber}
                    </button>
                  </td>
                  <td className="cell-party is-strong">{invoice.customerName || "Unknown"}</td>
                  <td className="cell-dueDate td-num is-muted">{formatDate(invoice.dueDate) || "-"}</td>
                  <td className="cell-total td-num td-end is-strong">{formatMoney(invoice.totalCents, invoice.currency)}</td>
                  <td className="cell-status"><span className={`status-pill ${invoice.statusClass}`}>{invoice.statusLabel}</span></td>
                  <td className="cell-actions td-end" onClick={(event) => event.stopPropagation()}>
                    {/* Only a draft can be edited; an issued invoice is revised from its own page. */}
                    {invoice.status === "draft" && (
                      <button className="ghostButton row-action" aria-label={`Edit ${invoice.invoiceNumber}`} onClick={() => onEditInvoice(invoice._id)}>Edit</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function RevenueTrendWidget({ chartData, currency, onOpen }: {
  chartData: ChartMonth[];
  currency: string;
  onOpen: () => void;
}) {
  return (
    <section className="section" aria-labelledby="trend-title">
      <div className="section-head">
        <h2 id="trend-title" className="section-title">Received by month</h2>
        <div className="section-actions"><button type="button" className="ghostButton" onClick={onOpen}>Open analytics</button></div>
      </div>
      {chartData.some((month) => month.revenue > 0)
        ? <MonthlyChart months={chartData} currency={currency} compact />
        : <p className="section-empty">Record a payment on an issued invoice to see it here.</p>}
    </section>
  );
}
