/**
 * Turns an invoice's payments, payment reports and lifecycle events into one
 * timeline, newest first. Each fact appears once: a payment is its payment
 * row, a report is its report row, and the `payment_*` events the server also
 * writes are dropped rather than shown a second time in different words.
 */
export type ActivityTone = "payment" | "pending" | "rejected" | "lifecycle" | "muted";

export type ActivityRow = {
  id: string;
  at: string;
  date: string;
  title: string;
  detail?: string;
  amount?: string;
  tone: ActivityTone;
  /** Present when the reader may confirm or reject this report. */
  review?: { reportId: string };
};

type Ledger = {
  payments: any[];
  reports: any[];
  events: any[];
  balance: { cashCents: number; withheldCents: number; remainingCents: number; unverifiedCents?: number };
};

type Options = {
  mode: "owner" | "received";
  readOnly?: boolean;
  money: (cents: number) => string;
  /** The other business, when known — names who an invoice was sent to. */
  counterparty?: string;
};

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Calendar day in the app's usual short form; a bare YYYY-MM-DD is never shifted by the timezone. */
export function formatActivityDate(value: string | undefined): string {
  if (!value) return "";
  const date = DATE_ONLY.test(value)
    ? new Date(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10)))
    : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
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
  return kept.length ? kept.join(" · ") : undefined;
};

export function activityFor(ledger: Ledger, options: Options): ActivityRow[] {
  const { money } = options;
  const canReview = options.mode === "owner" && !options.readOnly;

  const payments: ActivityRow[] = ledger.payments.map((payment) => ({
    id: `payment:${payment._id}`,
    at: payment.paidAt,
    date: formatActivityDate(payment.paidAt),
    title: isLegacy(payment.method) ? "Legacy unverified settlement" : "Payment recorded",
    amount: money(payment.amountCents),
    detail: join([withholdingDetail(money, payment), isLegacy(payment.method) ? null : payment.method, payment.reference]),
    tone: isLegacy(payment.method) ? "muted" : "payment",
  }));

  // A confirmed report has become a payment, and that row speaks for it.
  const reports: ActivityRow[] = ledger.reports
    .filter((report) => report.status !== "confirmed")
    .map((report) => {
      const pending = report.status === "pending";
      return {
        id: `report:${report._id}`,
        at: report.paidAt,
        date: formatActivityDate(report.paidAt),
        title: pending
          ? options.mode === "owner" ? "Payment reported · awaiting your confirmation" : "Payment reported · awaiting confirmation"
          : "Payment report rejected",
        amount: money(report.amountCents),
        detail: join([withholdingDetail(money, report), report.method, report.reference]),
        tone: pending ? "pending" : "rejected",
        review: pending && canReview ? { reportId: report._id } : undefined,
      };
    });

  const events: ActivityRow[] = ledger.events
    .filter((event) => !String(event.kind ?? "").startsWith("payment_"))
    .map((event) => {
      const kind = String(event.kind ?? "");
      // Naming who it went to says more than the server's generic detail does.
      const named = kind === "sent" && Boolean(options.counterparty);
      return {
        id: `event:${event._id}`,
        at: event.at,
        date: formatActivityDate(event.at),
        title: named ? `Sent to ${options.counterparty}` : LIFECYCLE[kind] ?? humanise(kind || "Invoice updated"),
        detail: named ? undefined : event.detail || undefined,
        tone: "lifecycle" as const,
      };
    });

  return [...payments, ...reports, ...events].sort((a, b) => sortKey(b.at).localeCompare(sortKey(a.at)));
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
