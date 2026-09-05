import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ChatTranscript } from "./ChatTranscript";

const noop = () => {};
const base = {
  formatCurrency: (cents, currency) => `${currency} ${(cents / 100).toFixed(2)}`,
  confirmingProposal: null,
  onConfirmProposal: noop,
  onEditProposal: noop,
  onDiscardProposal: noop,
  onViewInvoice: noop,
  onEditInvoice: noop,
  onDeleteInvoice: noop,
};

test("renders user text, thinking placeholder, and markdown replies", () => {
  const html = renderToStaticMarkup(
    createElement(ChatTranscript, {
      ...base,
      messages: [
        { id: "1", role: "user", content: "Bill Meridian 12 hours" },
        { id: "2", role: "assistant", content: "Here is a **draft**." },
        { id: "3", role: "assistant", content: "", pending: true },
      ],
    }),
  );
  expect(html).toContain("Bill Meridian 12 hours");
  expect(html).toContain("<strong>draft</strong>");
  expect(html).toContain("Scaly is thinking");
});

test("a proposal renders its line items, total and the three actions", () => {
  const html = renderToStaticMarkup(
    createElement(ChatTranscript, {
      ...base,
      messages: [
        {
          id: "1",
          role: "assistant",
          content: "Draft ready",
          proposal: {
            customerName: "Meridian",
            currency: "USD",
            lineItems: [{ description: "Design", quantity: 2, unitPriceCents: 5000 }],
          },
        },
      ],
    }),
  );
  expect(html).toContain("Design");
  expect(html).toContain("USD 100.00");
  expect(html).toContain("Create invoice");
  expect(html).toContain("Open in editor");
  expect(html).toContain("Discard");
});

test("a saved transcript load failure stays visible and can be retried", () => {
  const html = renderToStaticMarkup(
    createElement(ChatTranscript, {
      ...base,
      messages: [],
      loadError: "Could not load this conversation.",
      onRetryLoad: noop,
    }),
  );

  expect(html).toContain('role="alert"');
  expect(html).toContain("Could not load this conversation.");
  expect(html).toContain("Retry");
});

test("a recurring proposal shows its cadence and offers to create the schedule", () => {
  const html = renderToStaticMarkup(
    createElement(ChatTranscript, {
      ...base,
      onConfirmRecurring: noop,
      messages: [
        {
          id: "1",
          role: "assistant",
          content: "Schedule drafted",
          recurringProposal: {
            customerName: "Meridian",
            currency: "USD",
            interval: "monthly",
            startDate: "2026-10-01",
            lineItems: [{ description: "Retainer", quantity: 1, unitPriceCents: 250000 }],
          },
        },
      ],
    }),
  );
  expect(html).toContain("Retainer");
  expect(html).toContain("USD 2500.00");
  expect(html).toContain("Repeats monthly");
  expect(html).toContain("2026-10-01");
  expect(html).toContain("Create schedule");
  expect(html).toContain("Discard");
  expect(html).not.toContain("Create invoice");
  expect(html).not.toContain("Open in editor");
});

test("a created schedule offers a way to the recurring page", () => {
  const html = renderToStaticMarkup(
    createElement(ChatTranscript, {
      ...base,
      onViewRecurring: noop,
      messages: [
        { id: "1", role: "assistant", content: "Monthly schedule started.", recurring: { recurringId: "r1", customerName: "Meridian", interval: "monthly" } },
      ],
    }),
  );
  expect(html).toContain("View schedules");
});
