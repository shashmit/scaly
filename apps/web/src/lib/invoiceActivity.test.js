import { describe, expect, test } from "bun:test";
import { activityFor, balanceSegments, formatActivityDate } from "./invoiceActivity";

const money = (cents) => `$${(cents / 100).toFixed(2)}`;
const owner = { money };

const empty = { payments: [], events: [], balance: { cashCents: 0, withheldCents: 0, remainingCents: 0 } };

describe("formatActivityDate", () => {
  test("a date-only string keeps its calendar day regardless of timezone", () => {
    expect(formatActivityDate("2026-02-01")).toBe("Feb 1, 2026");
  });
  test("a timestamp is shown as its calendar day", () => {
    expect(formatActivityDate("2026-02-01T09:30:00.000Z")).toMatch(/^(Jan 31|Feb 1), 2026$/);
  });
  test("garbage is passed through rather than rendering Invalid Date", () => {
    expect(formatActivityDate("")).toBe("");
    expect(formatActivityDate("not a date")).toBe("not a date");
  });
});

describe("activityFor · lifecycle events", () => {
  const event = (kind, at, detail) => ({ _id: `e-${kind}`, kind, at, detail });

  test("speaks plain English for every lifecycle kind", () => {
    const rows = activityFor({ ...empty, events: [
      event("created", "2026-01-01T00:00:00Z"),
      event("ai_proposal_confirmed", "2026-01-02T00:00:00Z"),
      event("edited", "2026-01-03T00:00:00Z"),
      event("issued", "2026-01-04T00:00:00Z"),
      event("sent", "2026-01-05T00:00:00Z", "Delivered to connected business"),
      event("overdue", "2026-01-06T00:00:00Z"),
      event("paid", "2026-01-07T00:00:00Z"),
      event("void", "2026-01-08T00:00:00Z"),
      event("draft", "2026-01-09T00:00:00Z"),
      event("revised", "2026-01-10T00:00:00Z", "Voided and replaced with a linked draft"),
    ] }, owner);
    expect(rows.map((row) => row.title)).toEqual([
      "Revised",
      "Returned to draft",
      "Voided",
      "Paid in full",
      "Marked overdue",
      "Sent",
      "Issued",
      "Edited",
      "Created from chat",
      "Created",
    ]);
  });

  test("an unknown kind is humanised instead of leaking its enum", () => {
    const [row] = activityFor({ ...empty, events: [event("some_new_thing", "2026-01-01T00:00:00Z")] }, owner);
    expect(row.title).toBe("Some new thing");
  });

  test("payment events are dropped because the payment rows already say it", () => {
    const rows = activityFor({ ...empty, events: [
      event("payment_reported", "2026-01-01T00:00:00Z", "Cash 10000; withholding 0 USD cents"),
      event("payment_confirmed", "2026-01-02T00:00:00Z", "Cash 10000"),
      event("payment_rejected", "2026-01-03T00:00:00Z"),
    ] }, owner);
    expect(rows).toEqual([]);
  });

  test("lifecycle rows carry the ink tone and no amount", () => {
    const [row] = activityFor({ ...empty, events: [event("issued", "2026-01-04T00:00:00Z")] }, owner);
    expect(row.tone).toBe("lifecycle");
    expect(row.amount).toBeUndefined();
    expect(row.date).toBe("Jan 4, 2026");
  });
});

describe("activityFor · payments", () => {
  const payment = { _id: "p1", paidAt: "2026-02-01", amountCents: 10000, withholdingCents: 1000, method: "Bank transfer", reference: "TXN-9" };

  test("a payment shows the cash amount and what was withheld", () => {
    const [row] = activityFor({ ...empty, payments: [payment] }, owner);
    expect(row.title).toBe("Payment recorded");
    expect(row.amount).toBe("$100.00");
    expect(row.detail).toBe("$10.00 TDS withheld, Bank transfer, TXN-9");
    expect(row.tone).toBe("payment");
  });

  test("no withholding, no mention of it", () => {
    const [row] = activityFor({ ...empty, payments: [{ ...payment, withholdingCents: 0, method: undefined, reference: undefined }] }, owner);
    expect(row.detail).toBeUndefined();
  });

  test("legacy unverified settlements are named as such", () => {
    const [row] = activityFor({ ...empty, payments: [{ ...payment, method: "manual_adjustment" }] }, owner);
    expect(row.title).toBe("Legacy unverified settlement");
    expect(row.tone).toBe("muted");
  });
});

describe("activityFor · ordering", () => {
  test("everything merges newest first, regardless of source", () => {
    const rows = activityFor({ ...empty,
      events: [{ _id: "e1", kind: "issued", at: "2026-01-04T12:00:00Z" }, { _id: "e2", kind: "created", at: "2026-01-01T12:00:00Z" }],
      payments: [{ _id: "p1", paidAt: "2026-01-10", amountCents: 100 }],
    }, owner);
    expect(rows.map((row) => row.id)).toEqual(["payment:p1", "event:e1", "event:e2"]);
  });
});

describe("balanceSegments", () => {
  test("splits the total into what is settled and what is left", () => {
    expect(balanceSegments({ cashCents: 6000, withheldCents: 1000, remainingCents: 3000 }, 10000)).toEqual({
      cash: 0.6, withheld: 0.1, unverified: 0, remaining: 0.3, settled: false,
    });
  });

  test("counts legacy unverified settlement as its own segment", () => {
    const segments = balanceSegments({ cashCents: 0, withheldCents: 0, unverifiedCents: 10000, remainingCents: 0 }, 10000);
    expect(segments.unverified).toBe(1);
    expect(segments.settled).toBe(true);
  });

  test("a zero total is neither settled nor divides by zero", () => {
    expect(balanceSegments({ cashCents: 0, withheldCents: 0, remainingCents: 0 }, 0)).toEqual({
      cash: 0, withheld: 0, unverified: 0, remaining: 0, settled: false,
    });
  });
});
