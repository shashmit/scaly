import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GroupingToggle, LedgerToggle } from "./InvoiceLedger";
import { ledgerTabFor } from "../lib/invoiceLedger";

const noop = () => {};

test("the toggle marks the active side and offers the other one", () => {
  const html = renderToStaticMarkup(
    createElement(LedgerToggle, { active: ledgerTabFor("inbox"), onSelect: noop, unpaidCount: 3 }),
  );
  expect(html).toContain("Raised by me");
  expect(html).toContain("Raised on me");
  expect(html).toContain('aria-selected="true"');
  expect(html).toContain("3");
});

test("the unpaid badge belongs to the received side only", () => {
  const onSent = renderToStaticMarkup(
    createElement(LedgerToggle, { active: ledgerTabFor("history"), onSelect: noop, unpaidCount: 0 }),
  );
  expect(onSent).not.toContain("ledger-toggle-count");
});

test("the grouping toggle marks the active arrangement and offers the other", () => {
  const html = renderToStaticMarkup(
    createElement(GroupingToggle, { active: "clients", onSelect: noop }),
  );
  expect(html).toContain("All invoices");
  expect(html).toContain("By client");
  expect(html).toContain('aria-selected="true"');
});

test("the grouping toggle is a tablist, the same control the ledger sides use", () => {
  const html = renderToStaticMarkup(
    createElement(GroupingToggle, { active: "flat", onSelect: noop }),
  );
  expect(html).toContain('role="tablist"');
  expect(html).toContain("grouping-toggle-option is-active");
});

test("the two toggles stay visually distinct so the sub-control cannot be mistaken for a tab", () => {
  const sides = renderToStaticMarkup(
    createElement(LedgerToggle, { active: ledgerTabFor("history"), onSelect: noop }),
  );
  const grouping = renderToStaticMarkup(
    createElement(GroupingToggle, { active: "flat", onSelect: noop }),
  );
  expect(sides).toContain("ledger-toggle");
  expect(sides).not.toContain("grouping-toggle");
  expect(grouping).not.toContain("ledger-toggle");
});
