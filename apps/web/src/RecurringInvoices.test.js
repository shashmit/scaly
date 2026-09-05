import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RecurringScheduleStatus, formatRecurringAmount } from "./RecurringInvoices";

test("paused schedule exposes the generation error and a resumed schedule hides it", () => {
  const error = "Check the sender before resuming.";
  const paused = renderToStaticMarkup(createElement(RecurringScheduleStatus, { status: "paused", lastError: error }));
  expect(paused).toContain('role="alert"');
  expect(paused).toContain(error);
  const active = renderToStaticMarkup(createElement(RecurringScheduleStatus, { status: "active", lastError: error }));
  expect(active).not.toContain(error);
});

test("schedule total uses invoice rounding, tax and discount", () => {
  expect(formatRecurringAmount({ currency: "USD", lineItems: [{ description: "Service", quantity: 1.5, unitPriceCents: 101 }], taxCents: 20, discountCents: 10 })).toBe("$1.62");
  expect(formatRecurringAmount({ currency: "USD", lineItems: [], taxCents: -1 })).toBe("Needs review");
});
