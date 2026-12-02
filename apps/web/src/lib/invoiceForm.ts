import { calculateInvoice, roundedProduct } from "../../../../convex/lib/finance";

/** Shown under the tax and discount fields when the preview cannot be computed. */
export const ADJUSTMENTS_HINT = "Check quantities and amounts. Discount cannot exceed subtotal plus tax.";

/**
 * Tax and discount live behind a toggle on the sender's form. Start it open
 * when the invoice being edited (or a chat draft) already carries either.
 */
export function hasAdjustments(input: { taxCents?: number | null; discountCents?: number | null }) {
  return (input.taxCents ?? 0) > 0 || (input.discountCents ?? 0) > 0;
}

/**
 * Sender-side totals. Tax and discount are optional: with the adjustments
 * toggle off the form does not send them and both count as zero.
 */
export function calculateInvoiceForm(data: { tax?: number; discount?: number; lineItems: Array<{ description: string; quantity: number; unitPrice: number }> }) {
  return calculateInvoice({
    lineItems: data.lineItems.map(item => ({ description: item.description, quantity: item.quantity, unitPriceCents: roundedProduct(item.unitPrice, 100) })),
    taxCents: roundedProduct(data.tax ?? 0, 100),
    discountCents: roundedProduct(data.discount ?? 0, 100),
  });
}

const usable = (value?: number) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0);
const product = (value: number, integer: number) => {
  try { return roundedProduct(value, integer); } catch { return 0; }
};

/**
 * Running totals for the editor. Unlike calculateInvoiceForm this never
 * throws: a line still missing its description, or a field cleared mid-edit,
 * counts as what has been typed so far instead of blanking every total.
 */
export function draftTotals(data: { tax?: number; discount?: number; lineItems: Array<{ quantity: number; unitPrice: number }> }) {
  const lineCents = data.lineItems.map(item => product(usable(item.quantity), product(usable(item.unitPrice), 100)));
  const subtotalCents = lineCents.reduce((sum, cents) => sum + cents, 0);
  const taxCents = product(usable(data.tax), 100);
  const discountCents = product(usable(data.discount), 100);
  return { lineCents, subtotalCents, taxCents, discountCents, totalCents: subtotalCents + taxCents - discountCents };
}

/** Payment terms offered as one-click due dates, in days after the issue date. */
export const DUE_TERMS = [
  { days: 0, label: "Due on receipt" },
  { days: 7, label: "Net 7" },
  { days: 14, label: "Net 14" },
  { days: 30, label: "Net 30" },
  { days: 60, label: "Net 60" },
] as const;

/** A YYYY-MM-DD date moved forward by whole days, without touching timezones. */
export function addDays(dateOnly: string, days: number): string {
  const [year, month, day] = dateOnly.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return Number.isNaN(date.getTime()) ? dateOnly : date.toISOString().slice(0, 10);
}

/** Whole days from the issue date to the due date, or null when either is missing. */
export function termDays(issueDate?: string, dueDate?: string): number | null {
  if (!issueDate || !dueDate) return null;
  const ms = Date.parse(`${dueDate}T00:00:00Z`) - Date.parse(`${issueDate}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.round(ms / 86400000) : null;
}

/** Tax worked out from a percentage of the subtotal, in whole cents. */
export function taxFromRate(subtotalCents: number, ratePercent: number): number {
  if (!Number.isFinite(ratePercent) || ratePercent <= 0 || subtotalCents <= 0) return 0;
  return Math.round((subtotalCents * ratePercent) / 100);
}

/**
 * Tax is stored as an amount. When that amount is exactly a tidy percentage of
 * the subtotal (10%, 18%, 12.5%), return the percentage so the editor can show
 * the rate the invoice was most likely entered with. Otherwise null, and the
 * editor shows the amount as typed.
 */
export function inferTaxRate(subtotalCents: number, taxCents: number): number | null {
  if (subtotalCents <= 0 || taxCents <= 0) return null;
  const rate = Math.round((taxCents / subtotalCents) * 10000) / 100;
  return rate > 0 && rate <= 100 && taxFromRate(subtotalCents, rate) === taxCents ? rate : null;
}

/** The payment-terms choice that matches a pair of dates, or "custom". */
export function termFor(issueDate?: string, dueDate?: string): string {
  const days = termDays(issueDate, dueDate);
  return DUE_TERMS.some(term => term.days === days) ? String(days) : "custom";
}

/** "Net 14", "Due on receipt", or the plain day count for anything unusual. */
export function termLabel(issueDate?: string, dueDate?: string): string {
  const days = termDays(issueDate, dueDate);
  if (days === null) return "Not set";
  if (days === 0) return "Due on receipt";
  return days > 0 ? `Net ${days}` : "Custom";
}
