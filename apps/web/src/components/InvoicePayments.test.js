import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ActivityTimeline, BalanceSummary } from "./InvoicePayments";

const money = (cents) => `$${(cents / 100).toFixed(2)}`;
const noop = () => {};

test("the balance leads with what is outstanding and shows the split beneath", () => {
  const html = renderToStaticMarkup(
    createElement(BalanceSummary, {
      balance: { cashCents: 6000, withheldCents: 1000, remainingCents: 3000 },
      totalCents: 10000,
      money,
    }),
  );
  expect(html).toContain("Outstanding");
  // The headline figure sets its cents quieter than the whole amount.
  expect(html).toContain('$30<span class="money-cents">.00</span>');
  expect(html).toContain("$60.00");
  expect(html).toContain("$10.00");
  expect(html).toContain("width:60%");
  expect(html).toContain("width:10%");
});

test("a settled invoice says so instead of showing a zero", () => {
  const html = renderToStaticMarkup(
    createElement(BalanceSummary, {
      balance: { cashCents: 10000, withheldCents: 0, remainingCents: 0 },
      totalCents: 10000,
      money,
    }),
  );
  expect(html).toContain("Settled");
  expect(html).toContain("payments-balance--settled");
});

test("the timeline renders each row with its tone, date and amount", () => {
  const html = renderToStaticMarkup(
    createElement(ActivityTimeline, {
      rows: [
        { id: "payment:p1", at: "2026-02-01", date: "Feb 1, 2026", title: "Payment recorded", amount: "$100.00", detail: "Bank transfer", tone: "payment" },
        { id: "event:e1", at: "2026-01-04T00:00:00Z", date: "Jan 4, 2026", title: "Issued", tone: "lifecycle" },
      ],
      busy: false,
      onReview: noop,
    }),
  );
  expect(html).toContain("activity-row--payment");
  expect(html).toContain("activity-row--lifecycle");
  expect(html).toContain("Payment recorded");
  expect(html).toContain("Feb 1, 2026");
  expect(html).toContain("$100.00");
  expect(html).toContain("Bank transfer");
});

test("a reviewable report carries confirm and reject controls", () => {
  const html = renderToStaticMarkup(
    createElement(ActivityTimeline, {
      rows: [
        { id: "report:r1", at: "2026-02-03", date: "Feb 3, 2026", title: "Payment reported · awaiting your confirmation", amount: "$50.00", tone: "pending", review: { reportId: "r1" } },
      ],
      busy: false,
      onReview: noop,
    }),
  );
  expect(html).toContain(">Confirm<");
  expect(html).toContain(">Reject<");
});

test("with nothing to show the timeline says so quietly", () => {
  const html = renderToStaticMarkup(createElement(ActivityTimeline, { rows: [], busy: false, onReview: noop }));
  expect(html).toContain("No activity yet");
});
