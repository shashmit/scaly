import { ConvexError } from "convex/values";

/**
 * Financial rules shared by forms, AI, recurring invoices and Convex writes.
 *
 * Refusals throw ConvexError, not Error: a production deployment replaces a
 * plain Error's message with "Server Error" before it leaves the server, so
 * the reason would never reach the person who has to act on it.
 */
export const SUPPORTED_CURRENCIES = ["USD", "EUR", "GBP", "INR", "JPY", "AUD", "CAD", "SGD"] as const;
/** Used until an account picks its own in Settings. Exchange rates are still stored against USD. */
export const DEFAULT_CURRENCY: (typeof SUPPORTED_CURRENCIES)[number] = "INR";
export function validateCurrency(currency: string) {
  if (!(SUPPORTED_CURRENCIES as readonly string[]).includes(currency)) throw new ConvexError("Unsupported currency");
  return currency;
}
export function cents(value: number, name = "Amount") {
  if (!Number.isSafeInteger(value) || value < 0) throw new ConvexError(`${name} must be nonnegative integer cents`);
  return value;
}
export function dateOnly(value: string, name = "Date") {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw new ConvexError(`${name} must be a real YYYY-MM-DD date`);
  return value;
}
export function paymentDate(value: string) {
  if (value.length === 10) return dateOnly(value, "Payment date");
  dateOnly(value.slice(0, 10), "Payment date");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value) || !Number.isFinite(Date.parse(value))) throw new ConvexError("Payment date must be an ISO UTC timestamp or YYYY-MM-DD");
  return new Date(value).toISOString();
}
export type LineInput = { description: string; quantity: number; unitPriceCents: number };
/** Interpret the decimal representation exactly, avoiding 161.49999999999997. */
function decimalFraction(value: number): [bigint, bigint] {
  if (!Number.isFinite(value) || value < 0) throw new ConvexError("A finite nonnegative number is required");
  const [mantissa, exponent = "0"] = String(value).toLowerCase().split("e");
  const decimals = mantissa.split(".")[1]?.length ?? 0;
  const digits = BigInt(mantissa.replace(".", ""));
  const scale = decimals - Number(exponent);
  return scale >= 0 ? [digits, 10n ** BigInt(scale)] : [digits * 10n ** BigInt(-scale), 1n];
}
export function roundedProduct(value: number, integer: number, divisor = 1) {
  cents(integer);
  const [numerator, denominator] = decimalFraction(value);
  const bottom = denominator * BigInt(divisor);
  return cents(Number((2n * numerator * BigInt(integer) + bottom) / (2n * bottom)));
}
export function withholdingAmount(baseCents: number, percent: number) {
  if (percent > 100) throw new ConvexError("Withholding rate cannot exceed 100 percent");
  return roundedProduct(percent, baseCents, 100);
}
export function calculateInvoice(input: { lineItems: LineInput[]; taxCents?: number; discountCents?: number }) {
  if (!input.lineItems.length || input.lineItems.length > 200) throw new ConvexError("Use between 1 and 200 line items");
  const lineItems = input.lineItems.map(item => {
    if (!item.description.trim() || item.description.length > 2000) throw new ConvexError("Line item description is required (maximum 2000 characters)");
    if (!Number.isFinite(item.quantity) || item.quantity <= 0 || item.quantity > 100000) throw new ConvexError("Quantity must be positive and at most 100000");
    cents(item.unitPriceCents, "Unit price");
    // Decimal quantities are rounded half up per line, before summing.
    const amountCents = roundedProduct(item.quantity, item.unitPriceCents);
    return { ...item, amountCents };
  });
  const subtotalCents = cents(lineItems.reduce((sum, item) => sum + item.amountCents, 0), "Subtotal");
  const taxCents = cents(input.taxCents ?? 0, "Tax");
  const discountCents = cents(input.discountCents ?? 0, "Discount");
  if (discountCents > subtotalCents + taxCents) throw new ConvexError("Discount cannot exceed subtotal plus tax");
  const totalCents = cents(subtotalCents + taxCents - discountCents, "Invoice total");
  return { lineItems, subtotalCents, taxCents, discountCents, totalCents };
}
export function validateInvoiceDates(input: { currency: string; issueDate?: string; dueDate?: string }) {
  validateCurrency(input.currency);
  if (input.issueDate !== undefined) dateOnly(input.issueDate, "Issue date");
  if (input.dueDate !== undefined) dateOnly(input.dueDate, "Due date");
  if (input.issueDate && input.dueDate && input.dueDate < input.issueDate) throw new ConvexError("Due date cannot precede issue date");
}
export type Settlement = { amountCents: number; withholdingCents?: number; method?: string };
export function balanceFor(totalCents: number, payments: Settlement[]) {
  const unverified = (p: Settlement) => p.method === "manual_adjustment" || p.method === "recipient_confirmed";
  const unverifiedCents = payments.reduce((sum, p) => sum + (unverified(p) ? p.amountCents : 0), 0);
  const cashCents = payments.reduce((sum, p) => sum + (unverified(p) ? 0 : p.amountCents), 0);
  const withheldCents = payments.reduce((sum, p) => sum + (p.withholdingCents ?? 0), 0);
  return { cashCents, withheldCents, remainingCents: Math.max(0, totalCents - cashCents - withheldCents - unverifiedCents), ...(unverifiedCents ? { unverifiedCents } : {}) };
}
export function validateSettlement(input: Settlement & { paidAt: string; withholdingRate?: number; withholdingBaseCents?: number }, remainingCents: number) {
  cents(input.amountCents, "Cash");
  const withheld = cents(input.withholdingCents ?? 0, "Withholding");
  const settled = cents(input.amountCents + withheld, "Settlement");
  if (settled <= 0 || settled > remainingCents) throw new ConvexError("Settlement must be positive and cannot exceed the remaining balance");
  const normalizedDate = paymentDate(input.paidAt);
  if (normalizedDate.slice(0, 10) > new Date().toISOString().slice(0, 10)) throw new ConvexError("Payment date cannot be in the future");
  if (input.withholdingRate !== undefined) {
    if (!Number.isFinite(input.withholdingRate) || input.withholdingRate < 0 || input.withholdingRate > 100) throw new ConvexError("Withholding rate must be between 0 and 100 percent");
    const base = cents(input.withholdingBaseCents ?? settled, "Withholding base");
    if (withholdingAmount(base, input.withholdingRate) !== withheld) throw new ConvexError("Withholding does not match the stated base and percentage");
  } else if (input.withholdingBaseCents !== undefined) {
    throw new ConvexError("A withholding base requires a percentage");
  }
}
export function assertIssuedUnpaid(status: string) {
  if (status !== "sent" && status !== "overdue") throw new ConvexError("Only issued unpaid invoices can receive payments");
}
export function assertTransition(from: string, to: string, dueDate?: string) {
  if (from === to) return;
  const allowed: Record<string, string[]> = { draft: ["sent", "void"], sent: ["overdue", "void"], overdue: ["void"], paid: [], void: [] };
  if (!allowed[from]?.includes(to)) throw new ConvexError(`Cannot change ${from} to ${to}. Record a payment to settle an invoice; create a revision to correct it.`);
  if (to === "overdue" && (!dueDate || dueDate >= new Date().toISOString().slice(0, 10))) throw new ConvexError("Invoice is not overdue");
}
export function operationKey(value: string) {
  if (!value.trim() || value.length > 200) throw new ConvexError("A stable operation ID (1–200 characters) is required");
  return value;
}
