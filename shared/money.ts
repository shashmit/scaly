/**
 * How a currency mark and an amount are set together on a printed invoice:
 * a symbol sits against the figure ("$8,640.00", "A$120.00"), while an
 * alphabetic code is spaced from it ("CHF 1,200.00"). One rule for the
 * on-screen templates and the server-side PDF.
 */
export function joinMoney(symbol: string, amount: string): string {
  return /[A-Za-z]$/.test(symbol) ? `${symbol} ${amount}` : `${symbol}${amount}`;
}

/** Cents as a grouped amount with two decimals: 864000 -> "8,640.00". */
export function groupedAmount(cents: number): string {
  return (cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
