import { formatDate } from "./format";
/**
 * Turns an invoice's payments and lifecycle events into one timeline, newest
 * first. Each fact appears once: a payment is its payment row, and the
 * `payment_*` events the server also writes are dropped rather than shown a
 * second time in different words.
 */
export type ActivityTone = "payment" | "lifecycle" | "muted";

export type ActivityRow = {
  id: string;
  at: string;
  date: string;
  title: string;
  detail?: string;
  amount?: string;
  tone: ActivityTone;
};

type Ledger = {
  payments: any[];
  events: any[];
  balance: { cashCents: number; withheldCents: number; remainingCents: number; unverifiedCents?: number };
};

type Options = { money: (cents: number) => string };

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Kept under its original name; the shared formatter is the implementation. */
export function formatActivityDate(value: string | undefined): string {
  return formatDate(value);
}

const LIFECYCLE: Record<string, string> = {
  created: "Created",
  ai_proposal_confirmed: "Created from chat",
  edited: "Edited",
  issued: "Issued",
  sent: "Sent",
  overdue: "Marked overdue",
  paid: "Paid in full",
  void: "Voided",
  draft: "Returned to draft",
  revised: "Revised",
};

const humanise = (kind: string) => {
  const words = kind.replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const isLegacy = (method?: string) => method === "manual_adjustment" || method === "recipient_confirmed";

const withholdingDetail = (money: Options["money"], row: { withholdingCents?: number; withholdingRate?: number; withholdingBaseCents?: number }) => {
  const withheld = row.withholdingCents ?? 0;
  if (withheld <= 0) return null;
  const basis = row.withholdingRate != null && row.withholdingBaseCents != null
    ? ` (${row.withholdingRate}% of ${money(row.withholdingBaseCents)})`
    : "";
  return `${money(withheld)} TDS withheld${basis}`;
};

const join = (parts: Array<string | null | undefined>) => {
  const kept = parts.filter((part): part is string => Boolean(part && part.trim()));
  return kept.length ? kept.join(", ") : undefined;
};

export function activityFor(ledger: Ledger, options: Options): ActivityRow[] {
  const { money } = options;

  const payments: ActivityRow[] = ledger.payments.map((payment) => ({
    id: `payment:${payment._id}`,
    at: payment.paidAt,
    date: formatActivityDate(payment.paidAt),
    title: isLegacy(payment.method) ? "Legacy unverified settlement" : "Payment recorded",
    amount: money(payment.amountCents),
    detail: join([withholdingDetail(money, payment), isLegacy(payment.method) ? null : payment.method, payment.reference]),
    tone: isLegacy(payment.method) ? "muted" : "payment",
  }));

  const events: ActivityRow[] = ledger.events
    .filter((event) => !String(event.kind ?? "").startsWith("payment_"))
    .map((event) => {
      const kind = String(event.kind ?? "");
      return {
        id: `event:${event._id}`,
        at: event.at,
        date: formatActivityDate(event.at),
        title: LIFECYCLE[kind] ?? humanise(kind || "Invoice updated"),
        detail: event.detail || undefined,
        tone: "lifecycle" as const,
      };
    });

  return [...payments, ...events].sort((a, b) => sortKey(b.at).localeCompare(sortKey(a.at)));
}

// A date-only stamp sorts as the end of its day, so a payment dated today lands
// above events written earlier the same day.
const sortKey = (at: string) => (DATE_ONLY.test(at) ? `${at}T23:59:59.999Z` : at);

export function balanceSegments(balance: Ledger["balance"], totalCents: number) {
  if (totalCents <= 0) return { cash: 0, withheld: 0, unverified: 0, remaining: 0, settled: false };
  const share = (cents: number) => Math.min(1, Math.max(0, cents / totalCents));
  return {
    cash: share(balance.cashCents),
    withheld: share(balance.withheldCents),
    unverified: share(balance.unverifiedCents ?? 0),
    remaining: share(balance.remainingCents),
    settled: balance.remainingCents === 0,
  };
}
