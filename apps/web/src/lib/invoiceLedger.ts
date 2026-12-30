import type { InvoiceStatusFilter } from "./dashboardNavigation";
import { formatDate } from "./format";

/** What the Invoices list shows: its columns, its client rollup and its pager. */
type LedgerColumn = {
  key: string;
  label: string;
  /** Absent for the status column, which renders a status mark rather than text. */
  value?: (invoice: any, formatCurrency: FormatCurrency) => string;
  /** A second, quieter line under the value. */
  note?: (invoice: any, formatCurrency: FormatCurrency) => string | undefined;
  numeric?: boolean;
  strong?: boolean;
  muted?: boolean;
};

export type FormatCurrency = (cents: number, currency: string) => string;

export type LedgerCell = {
  key: string;
  kind: "text" | "status";
  text: string;
  note?: string;
  numeric: boolean;
  strong: boolean;
  muted: boolean;
  statusClass?: string;
};

const text = (raw: unknown, fallback = "-") => {
  const value = raw == null ? "" : String(raw);
  return value.trim() === "" ? fallback : value;
};

/** One label per filter, in the order an invoice moves through them. */
export const STATUS_FILTER_LABELS: Record<InvoiceStatusFilter, string> = {
  draft: "Draft", sent: "Sent", overdue: "Overdue", paid: "Paid", void: "Void",
};

/** Says what is still owed, but only once part of the invoice has been paid. */
export function outstandingNote(invoice: any, formatCurrency: FormatCurrency): string | undefined {
  const left = invoice.remainingCents;
  if (typeof left !== "number" || left <= 0 || left >= (invoice.totalCents ?? 0)) return undefined;
  return `${formatCurrency(left, invoice.currency)} left`;
}

export const ledgerColumns: LedgerColumn[] = [
  { key: "invoiceNumber", label: "Invoice", value: (i) => text(i.invoiceNumber), numeric: true },
  { key: "party", label: "Client", value: (i) => text(i.customerName, "Unknown"), strong: true },
  { key: "issueDate", label: "Issued", value: (i) => text(formatDate(i.issueDate)), numeric: true, muted: true },
  { key: "dueDate", label: "Due", value: (i) => text(formatDate(i.dueDate)), numeric: true, muted: true },
  {
    key: "total", label: "Amount", numeric: true, strong: true,
    value: (i, formatCurrency) => formatCurrency(i.totalCents ?? 0, i.currency),
    note: outstandingNote,
  },
  { key: "status", label: "Status" },
];

export function ledgerCells(invoice: any, formatCurrency: FormatCurrency): LedgerCell[] {
  return ledgerColumns.map((column) => ({
    key: column.key,
    kind: column.value ? "text" : "status",
    text: column.value ? column.value(invoice, formatCurrency) : String(invoice.statusLabel ?? ""),
    note: column.note?.(invoice, formatCurrency),
    numeric: column.numeric === true,
    strong: column.strong === true,
    muted: column.muted === true,
    statusClass: column.value ? undefined : String(invoice.statusClass ?? ""),
  }));
}

/** Every invoice in one list, or rolled up under the client it bills. */
export type GroupingId = "flat" | "clients";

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
 * The client rollup's own columns, positionally aligned with the list's so
 * a client's invoices nest directly under its totals: name over invoice number,
 * total over amount. The two unlabelled columns sit above the nested due dates
 * and statuses, which have no group-level equivalent.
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
    label: "Last issued",
    value: (group) => text(formatDate(group.lastIssueDate)),
    numeric: true,
    muted: true,
  },
  { key: "dueDate", label: "", value: () => "" },
  {
    key: "total",
    // "billed", not "outstanding" — this counts every invoice raised, paid or not.
    label: "Total billed",
    value: (group, currency, formatCurrency) => formatCurrency(group.totalCents, currency),
    numeric: true,
    strong: true,
  },
  { key: "status", label: "", value: () => "" },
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
 * cursor a page was loaded with; changing the filter replaces the state with
 * `firstPage` rather than carrying the previous list's cursors across.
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
