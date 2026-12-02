import { invoicesApi } from "./api";
import type { DashboardView, InvoiceStatusFilter } from "./dashboardNavigation";
import { formatDate } from "./format";

/**
 * The two sides of a business's invoice ledger: the ones you raised, and the
 * ones raised against you. They are separate paginated endpoints rather than
 * one merged feed, so the page shows one side at a time and this module holds
 * everything that differs between them.
 */
export type LedgerTabId = "sent" | "received";

type LedgerColumn = {
  key: string;
  label: string;
  /** Absent for the status column, which renders a pill rather than text. */
  value?: (invoice: any, formatCurrency: FormatCurrency) => string;
  numeric?: boolean;
  strong?: boolean;
  muted?: boolean;
};

export type FormatCurrency = (cents: number, currency: string) => string;

export type LedgerCell = {
  key: string;
  kind: "text" | "status";
  text: string;
  numeric: boolean;
  strong: boolean;
  muted: boolean;
  statusClass?: string;
};

export type LedgerPage = { invoices: any[]; cursor?: string; isDone: boolean };

export type LedgerTab = {
  id: LedgerTabId;
  /** The dashboard view this tab maps to, so existing URLs keep working. */
  view: Extract<DashboardView, "history" | "inbox">;
  label: string;
  lede: string;
  columns: LedgerColumn[];
  /** Received invoices open in the recipient's view, which can mark them paid. */
  detailMode?: "received";
  showPaymentReports: boolean;
  empty: { icon: string; title: string; body: string };
  /** `status` narrows the raised side; the received endpoint has no such filter. */
  fetchPage: (params: { cursor?: string; limit: number; status?: InvoiceStatusFilter }) => Promise<LedgerPage>;
};

const text = (raw: unknown, fallback = "-") => {
  const value = raw == null ? "" : String(raw);
  return value.trim() === "" ? fallback : value;
};

/** One label per filter, in the order an invoice moves through them. */
export const STATUS_FILTER_LABELS: Record<InvoiceStatusFilter, string> = {
  draft: "Draft", sent: "Sent", overdue: "Overdue", paid: "Paid", void: "Void",
};

const money: LedgerColumn = {
  key: "total",
  label: "Amount",
  value: (invoice, formatCurrency) => formatCurrency(invoice.totalCents ?? 0, invoice.currency),
  numeric: true,
  strong: true,
};

const status: LedgerColumn = { key: "status", label: "Status" };

export const ledgerTabs: LedgerTab[] = [
  {
    id: "sent",
    view: "history",
    label: "Raised by me",
    lede: "Every invoice you've ever created.",
    columns: [
      { key: "invoiceNumber", label: "Invoice", value: (i) => text(i.invoiceNumber), numeric: true },
      { key: "party", label: "Client", value: (i) => text(i.customerName, "Unknown"), strong: true },
      { key: "issueDate", label: "Date", value: (i) => text(formatDate(i.issueDate)), numeric: true, muted: true },
      money,
      status,
    ],
    showPaymentReports: false,
    empty: {
      icon: "tram",
      title: "No invoices yet",
      body: "Create your first invoice and it will appear here.",
    },
    fetchPage: (params) => invoicesApi.listHistory(params),
  },
  {
    id: "received",
    view: "inbox",
    label: "Raised on me",
    lede: "Invoices other businesses have sent you, and payments they say they made to you.",
    columns: [
      { key: "party", label: "From", value: (i) => text(i.fromName, "Unknown"), strong: true },
      { key: "invoiceNumber", label: "Invoice", value: (i) => text(i.invoiceNumber), numeric: true },
      { key: "issueDate", label: "Issued", value: (i) => text(formatDate(i.issueDate)), numeric: true, muted: true },
      { key: "dueDate", label: "Due", value: (i) => text(formatDate(i.dueDate)), numeric: true, muted: true },
      money,
      status,
    ],
    detailMode: "received",
    showPaymentReports: true,
    empty: {
      icon: "ticket",
      title: "Nothing received yet",
      body: "Share your business's connect code. Invoices other Scaly businesses send you will land here.",
    },
    fetchPage: ({ cursor, limit }) => invoicesApi.inbox({ cursor, limit }),
  },
];

export function ledgerTabFor(view: DashboardView | LedgerTabId): LedgerTab {
  return ledgerTabs.find((tab) => tab.view === view || tab.id === view) ?? ledgerTabs[0];
}

export function ledgerCells(tab: LedgerTab, invoice: any, formatCurrency: FormatCurrency): LedgerCell[] {
  return tab.columns.map((column) => ({
    key: column.key,
    kind: column.value ? "text" : "status",
    text: column.value ? column.value(invoice, formatCurrency) : String(invoice.statusLabel ?? ""),
    numeric: column.numeric === true,
    strong: column.strong === true,
    muted: column.muted === true,
    statusClass: column.value ? undefined : String(invoice.statusClass ?? ""),
  }));
}

/**
 * How the raised side is arranged. Subordinate to the tab: it rearranges one
 * side of the ledger rather than switching sides, which is why it reads as a
 * smaller control than the tabs and why only the sent tab offers it.
 */
export type GroupingId = "flat" | "clients";

export type GroupingMode = {
  id: GroupingId;
  label: string;
  /** Absent when the tab's own lede already describes the arrangement. */
  lede?: string;
  subtitle: (page: number) => string;
};

export const groupingModes: GroupingMode[] = [
  {
    id: "flat",
    label: "All invoices",
    subtitle: (page) => `Archive · page ${page}`,
  },
  {
    id: "clients",
    label: "By client",
    lede: "Every client, with what they've been billed in total.",
    subtitle: () => "Archive · by client",
  },
];

export function groupingModeFor(id: GroupingId): GroupingMode {
  return groupingModes.find((mode) => mode.id === id) ?? groupingModes[0];
}

type ClientColumn = {
  key: string;
  label: string;
  value: (group: ClientRollup, currency: string, formatCurrency: FormatCurrency) => string;
  numeric?: boolean;
  strong?: boolean;
  muted?: boolean;
};

/** Only the rollup fields the columns read. */
type ClientRollup = {
  name: string;
  invoiceCount: number;
  totalCents: number;
  lastIssueDate: string | null;
};

/**
 * The client rollup's own columns, positionally aligned with the sent tab's so
 * a client's invoices nest directly under its totals: name over invoice number,
 * total over amount. The last is a spacer sitting above the nested status
 * pills, which have no group-level equivalent.
 */
export const clientColumns: ClientColumn[] = [
  { key: "name", label: "Client", value: (group) => group.name, strong: true },
  {
    key: "count",
    label: "Invoices",
    value: (group) => `${group.invoiceCount} ${group.invoiceCount === 1 ? "invoice" : "invoices"}`,
    numeric: true,
    muted: true,
  },
  {
    key: "lastIssueDate",
    label: "Last activity",
    value: (group) => text(formatDate(group.lastIssueDate)),
    numeric: true,
    muted: true,
  },
  {
    key: "total",
    // "billed", not "outstanding" — this counts every invoice raised, paid or not.
    label: "Total billed",
    value: (group, currency, formatCurrency) => formatCurrency(group.totalCents, currency),
    numeric: true,
    strong: true,
  },
  { key: "spacer", label: "", value: () => "" },
];

export function clientCells(group: ClientRollup, currency: string, formatCurrency: FormatCurrency): LedgerCell[] {
  return clientColumns.map((column) => ({
    key: column.key,
    kind: "text",
    text: column.value(group, currency, formatCurrency),
    numeric: column.numeric === true,
    strong: column.strong === true,
    muted: column.muted === true,
  }));
}

/**
 * Cursor paging. The cursor stack is kept whole so Prev re-reads the exact
 * cursor a page was loaded with; switching tabs replaces the state with
 * `firstPage` rather than carrying the other endpoint's cursors across.
 */
export type PagerState = {
  cursors: Array<string | null>;
  index: number;
  nextCursor?: string;
  isDone: boolean;
};

export const firstPage: PagerState = Object.freeze({
  cursors: Object.freeze([null]) as Array<string | null>,
  index: 0,
  nextCursor: undefined,
  isDone: false,
}) as PagerState;

export const pagerCursor = (state: PagerState): string | null => state.cursors[state.index] ?? null;

export const pagerLoaded = (state: PagerState, page: { cursor?: string; isDone: boolean }): PagerState =>
  ({ ...state, nextCursor: page.cursor, isDone: page.isDone });

export function pagerForward(state: PagerState): PagerState {
  if (state.isDone || !state.nextCursor) return state;
  const cursors = state.cursors.slice(0, state.index + 1);
  cursors.push(state.nextCursor);
  return { ...state, cursors, index: state.index + 1 };
}

export function pagerBack(state: PagerState): PagerState {
  if (state.index === 0) return state;
  return { ...state, index: state.index - 1 };
}

/**
 * Whether to show the pager at all. A cursor pager cannot count the list, but
 * it knows the two things that matter: page one with nothing behind it is the
 * whole list, and any page past the first needs a way back.
 */
export function pagerHasPages(state: PagerState): boolean {
  return state.index > 0 || (!state.isDone && Boolean(state.nextCursor));
}
