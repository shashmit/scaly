/**
 * How an invoice status is presented, for every status the schema allows —
 * explicitly, with no fallthrough.
 *
 * Shared by the API (which decorates the rows it returns) and the web app
 * (which now also reads invoices straight from Convex), so a status can never
 * be labelled one way through one path and another way through the other.
 *
 * History: both lookups used to end in a bare `return "Due"`, and `draft` fell
 * into it. That put a "Due" pill on every draft while the KPI queries excluded
 * drafts from the outstanding total, so the same invoices were shown as due
 * and reported as zero outstanding at the same time.
 */
const STATUS_PRESENTATION: Record<string, { label: string; className: string }> = {
  draft: { label: "Draft", className: "draft" },
  sent: { label: "Sent", className: "sent" },
  overdue: { label: "Overdue", className: "overdue" },
  paid: { label: "Paid", className: "paid" },
  void: { label: "Void", className: "cancelled" },
  // Legacy values, retained only so historical rows render sensibly if any
  // survive. migrations.ts:collapseInvoiceStatuses remaps them to `sent`.
  due: { label: "Sent", className: "sent" },
  unpaid: { label: "Sent", className: "sent" },
};

// An unrecognised status is a bug, not a due invoice — surface it rather than
// disguising it.
const UNKNOWN_STATUS = { label: "Unknown", className: "draft" };

export const statusLabel = (status?: string) =>
  (status ? STATUS_PRESENTATION[status] : undefined)?.label ?? UNKNOWN_STATUS.label;

export const statusClass = (status?: string) =>
  (status ? STATUS_PRESENTATION[status] : undefined)?.className ?? UNKNOWN_STATUS.className;

export function withStatusMeta<T extends { status?: string }>(invoice: T): T & { statusLabel: string; statusClass: string } {
  return { ...invoice, statusLabel: statusLabel(invoice.status), statusClass: statusClass(invoice.status) };
}
