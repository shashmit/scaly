/**
 * Per-client state for the grouped history tree. The client totals arrive as
 * one server aggregate; each client's invoices are fetched page by page only
 * when the row is expanded, so these transitions live here rather than in the
 * component.
 */

export interface ClientGroup {
  customerId: string;
  name: string;
  invoiceCount: number;
  totalCents: number;
  lastIssueDate: string | null;
}

export interface GroupLoadState {
  invoices: any[];
  /** Cursor for the next page, or null when there is nothing more to fetch. */
  cursor: string | null;
  isDone: boolean;
  loading: boolean;
  error: string | null;
}

export interface InvoicePage {
  invoices?: any[];
  cursor?: string;
  isDone?: boolean;
}

export const EMPTY_GROUP: GroupLoadState = {
  invoices: [],
  cursor: null,
  isDone: false,
  loading: false,
  error: null,
};

export function beginLoad(state: GroupLoadState = EMPTY_GROUP): GroupLoadState {
  return { ...state, loading: true, error: null };
}

export function failLoad(state: GroupLoadState, message: string): GroupLoadState {
  return { ...state, loading: false, error: message };
}

/**
 * Appends a page, skipping invoices already held. A retried page would
 * otherwise render its rows twice.
 */
export function appendPage(state: GroupLoadState, page: InvoicePage): GroupLoadState {
  const seen = new Set(state.invoices.map(invoice => invoice._id));
  const added = (page.invoices ?? []).filter(invoice => !seen.has(invoice._id));
  const isDone = page.isDone ?? false;
  return {
    invoices: [...state.invoices, ...added],
    cursor: isDone ? null : page.cursor ?? null,
    isDone,
    loading: false,
    error: null,
  };
}

/** How many of the client's invoices are not on screen yet. */
export function unloadedCount(group: { invoiceCount: number }, state: GroupLoadState): number {
  return Math.max(0, group.invoiceCount - state.invoices.length);
}

export function formatCents(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
  } catch {
    // An invoice saved with a code Intl does not know should still show a number.
    return `${currency} ${(cents / 100).toFixed(2)}`;
  }
}
