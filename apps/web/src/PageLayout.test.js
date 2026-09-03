import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RevenueAnalytics } from "./RevenueAnalytics";
import { RecurringInvoices } from "./RecurringInvoices";
import { FeedbackProvider } from "./components/Feedback";

test("analytics and recurring retain the shared wide page shell while loading", () => {
  const analyticsHtml = renderToStaticMarkup(
    createElement(RevenueAnalytics, { onBack: () => {}, currency: "USD" }),
  );
  const recurringHtml = renderToStaticMarkup(
    createElement(
      FeedbackProvider,
      null,
      createElement(RecurringInvoices, { onBack: () => {} }),
    ),
  );

  expect(analyticsHtml).toContain(
    'class="page page-padded page-content-wide analytics-page"',
  );
  expect(recurringHtml).toContain(
    'class="page page-padded page-content-wide recurring-page"',
  );
});
