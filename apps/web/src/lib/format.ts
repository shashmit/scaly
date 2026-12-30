/**
 * The one place money and dates are turned into text for the interface.
 * Several screens used to keep a private copy of each, and they had drifted:
 * one threw on an unknown currency code, one followed the browser's locale,
 * and list dates were printed as raw YYYY-MM-DD.
 */

/** Minor units to a currency string, e.g. 864000 + "USD" -> "$8,640.00". */
export function formatMoney(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
  } catch {
    // An invoice saved with a code Intl does not know should still show a number.
    return `${currency} ${(cents / 100).toFixed(2)}`;
  }
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Calendar day in the app's short form, e.g. "Oct 12, 2026". A bare YYYY-MM-DD
 * is read as a local calendar day so it is never shifted by the timezone.
 */
export function formatDate(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  const date = typeof value === "string" && DATE_ONLY.test(value)
    ? new Date(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10)))
    : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

/** Amount with grouping and two decimals, without a currency: "8,640.00". */
export function formatAmount(cents: number): string {
  return (cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Splits a formatted amount into its whole part and its cents ("$8,439", ".76")
 * so a headline figure can set the cents quieter. Amounts without decimals
 * (yen, a fallback code) come back whole with an empty second part.
 */
export function splitMoney(formatted: string): [whole: string, cents: string] {
  const match = /^(.*)([.,]\d{2})$/.exec(formatted);
  return match ? [match[1], match[2]] : [formatted, ""];
}

/** Short form for chart axes, where the full amount would not fit: "₹4.7M". */
export function formatMoneyCompact(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 }).format(cents / 100);
  } catch {
    return `${currency} ${Math.round(cents / 100).toLocaleString("en-US")}`;
  }
}
