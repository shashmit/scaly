export { DEFAULT_CURRENCY } from "../../../../convex/lib/finance";

export const CURRENCIES = [
  { code: "INR", symbol: "₹", name: "Indian Rupee" },
  { code: "USD", symbol: "$", name: "US Dollar" },
  { code: "EUR", symbol: "€", name: "Euro" },
  { code: "GBP", symbol: "£", name: "British Pound" },
  { code: "JPY", symbol: "¥", name: "Japanese Yen" },
  { code: "AUD", symbol: "A$", name: "Australian Dollar" },
  { code: "CAD", symbol: "C$", name: "Canadian Dollar" },
  { code: "SGD", symbol: "S$", name: "Singapore Dollar" },
];

/**
 * Single source for currency symbols. There were three separate copies of a
 * `USD ? "$" : EUR ? "€" : GBP ? "£" : code` ternary (pdf.ts, ViewInvoice.tsx,
 * and this list), so every currency outside those three — including INR, the
 * one actually in use — rendered as its bare code: "INR 220.00".
 *
 * Falls back to the code itself for currencies not in CURRENCIES, which is
 * correct behaviour rather than a wrong symbol.
 */
export const currencySymbol = (code?: string) => {
  if (!code) return "$";
  return CURRENCIES.find((c) => c.code === code)?.symbol ?? code;
};
