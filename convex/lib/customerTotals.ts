/**
 * Aggregates a user's invoices into one row per client for the grouped history
 * view. Kept pure and separate from the Convex query so the money handling can
 * be tested without a database.
 */

/** Only the invoice fields the aggregate reads. */
export interface TotalledInvoice {
  customerId: string;
  customerName?: string;
  currency: string;
  totalCents: number;
  issueDate?: string;
  reportingCurrency?: string;
  reportingRate?: number;
}

export interface CustomerTotal {
  customerId: string;
  /** From the client's most recent invoice snapshot. */
  name: string;
  invoiceCount: number;
  /** In the reporting currency. Excludes invoices with no usable rate. */
  totalCents: number;
  lastIssueDate: string | null;
}

export interface CustomerTotals {
  customers: CustomerTotal[];
  warnings: string[];
}

export const MISSING_RATE_WARNING =
  "Some invoices have no saved exchange rate for this reporting currency; client totals exclude those amounts.";

/**
 * The invoice's value in the reporting currency, or null when no saved rate
 * covers it. Mirrors how getDashboardKpis converts receivables.
 */
function reportedTotal(invoice: TotalledInvoice, reportingCurrency: string): number | null {
  if (invoice.currency === reportingCurrency) return invoice.totalCents;
  if (invoice.reportingCurrency === reportingCurrency && invoice.reportingRate !== undefined) {
    return Math.round(invoice.totalCents * invoice.reportingRate);
  }
  return null;
}

export function groupInvoicesByCustomer(
  invoices: TotalledInvoice[],
  reportingCurrency: string
): CustomerTotals {
  const byCustomer = new Map<string, CustomerTotal>();
  const warnings = new Set<string>();

  for (const invoice of invoices) {
    let row = byCustomer.get(invoice.customerId);
    if (!row) {
      row = {
        customerId: invoice.customerId,
        name: "Unknown",
        invoiceCount: 0,
        totalCents: 0,
        lastIssueDate: null,
      };
      byCustomer.set(invoice.customerId, row);
    }

    row.invoiceCount += 1;

    const amount = reportedTotal(invoice, reportingCurrency);
    if (amount === null) warnings.add(MISSING_RATE_WARNING);
    else row.totalCents += amount;

    // The newest snapshot wins the display name, so a renamed client reads as
    // its current name rather than whatever it was called years ago.
    const issueDate = invoice.issueDate ?? null;
    const isNewest = row.lastIssueDate === null || (issueDate !== null && issueDate >= row.lastIssueDate);
    if (isNewest) {
      row.lastIssueDate = issueDate ?? row.lastIssueDate;
      if (invoice.customerName) row.name = invoice.customerName;
    } else if (row.name === "Unknown" && invoice.customerName) {
      row.name = invoice.customerName;
    }
  }

  const customers = [...byCustomer.values()].sort(
    (a, b) => b.totalCents - a.totalCents || a.name.localeCompare(b.name)
  );
  return { customers, warnings: [...warnings] };
}
