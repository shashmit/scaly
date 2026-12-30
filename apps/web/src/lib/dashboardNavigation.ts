import { useLocation, useNavigate } from "react-router-dom";

export type DashboardView = "list" | "create" | "view" | "edit" | "analytics" | "recurring" | "history" | "customers" | "settings";
const sections = new Set<DashboardView>(["analytics", "recurring", "history", "customers", "settings"]);

/** Sibling pages share an authenticated layout, not a /dashboard URL prefix. */
export const dashboardRoutePaths = [
  "/dashboard", "/setting", "/customers", "/analytics", "/recurring", "/history", "/inbox",
  "/invoices/new", "/invoices/:invoiceId", "/invoices/:invoiceId/edit",
  "/inbox/:invoiceId", "/history/:invoiceId",
];

export function dashboardPath(view: DashboardView, invoiceId?: string | null): string {
  if (view === "create") return "/invoices/new";
  if ((view === "view" || view === "edit" || view === "history") && invoiceId) {
    return `/${view === "history" ? "history" : "invoices"}/${encodeURIComponent(invoiceId)}${view === "edit" ? "/edit" : ""}`;
  }
  if (view === "settings") return "/setting";
  return sections.has(view) ? `/${view}` : "/dashboard";
}

export function parseDashboardPath(pathname: string): { view: DashboardView; selectedInvoiceId: string | null } {
  const parts = pathname.replace(/\/+$/, "").split("/").slice(1);
  // The received side is gone; its old bookmarks land on the Invoices list.
  if (parts[0] === "inbox" && parts.length <= 2) return { view: "history", selectedInvoiceId: null };
  const fallback = { view: "list" as const, selectedInvoiceId: null };
  if (!pathname.startsWith("/")) return fallback;
  if (parts.length === 1 && parts[0] === "setting") return { view: "settings", selectedInvoiceId: null };
  if (parts.length === 1 && parts[0] !== "settings" && sections.has(parts[0] as DashboardView)) return { view: parts[0] as DashboardView, selectedInvoiceId: null };
  if (parts[0] === "invoices" && parts[1] === "new" && parts.length === 2) return { view: "create", selectedInvoiceId: null };
  if ((parts[0] === "invoices" || parts[0] === "history") && parts[1] && (parts.length === 2 || (parts[0] === "invoices" && parts.length === 3 && parts[2] === "edit"))) {
    try {
      return { view: parts[0] === "history" ? "history" : parts[2] === "edit" ? "edit" : "view", selectedInvoiceId: decodeURIComponent(parts[1]) };
    } catch { return fallback; }
  }
  return fallback;
}

/** Preserve bookmarks while replacing the obsolete dashboard namespace. */
export function legacyDashboardPath(pathname: string): string {
  const path = pathname.replace(/^\/dashboard(?=\/|$)/, "").replace(/\/+$/, "");
  if (path === "/settings") return "/setting";
  const { view, selectedInvoiceId } = parseDashboardPath(path);
  return dashboardPath(view, selectedInvoiceId);
}

/** The statuses the Invoices list can be narrowed to with ?status=. */
export const INVOICE_STATUS_FILTERS = ["draft", "sent", "overdue", "paid", "void"] as const;
export type InvoiceStatusFilter = (typeof INVOICE_STATUS_FILTERS)[number];

export function parseStatusFilter(search: string): InvoiceStatusFilter | null {
  const value = new URLSearchParams(search).get("status");
  return (INVOICE_STATUS_FILTERS as readonly string[]).includes(value ?? "") ? (value as InvoiceStatusFilter) : null;
}

/** The Invoices list, optionally narrowed to one status. */
export function historyPath(status?: InvoiceStatusFilter | null): string {
  return status ? `/history?status=${status}` : "/history";
}

/** The URL is the only navigation state, including back/forward and deep links. */
export function useDashboardNavigation() {
  const { pathname, key } = useLocation();
  const navigate = useNavigate();
  return {
    ...parseDashboardPath(pathname),
    navigateTo: (view: DashboardView, invoiceId?: string | null) => navigate(dashboardPath(view, invoiceId)),
    navigateToHistory: (status?: InvoiceStatusFilter | null) => navigate(historyPath(status)),
    /**
     * Returns to wherever the page was opened from. A deep link has nothing
     * behind it in this tab, so it falls back to a named view instead.
     */
    goBack: (fallback: DashboardView) => (key !== "default" ? navigate(-1) : navigate(dashboardPath(fallback))),
  };
}
