import { describe, expect, test } from "bun:test";
import {
  firstPage,
  clientCells,
  clientColumns,
  ledgerCells,
  ledgerColumns,
  pagerBack,
  pagerCursor,
  pagerForward,
  pagerHasPages,
  pagerLoaded,
} from "./invoiceLedger";

const fmt = (cents, currency) => `${currency} ${(cents / 100).toFixed(2)}`;

describe("ledgerCells", () => {
  const invoice = {
    invoiceNumber: "INV-014",
    customerName: "Meridian",
    fromName: "Kettle Works",
    issueDate: "2026-01-02",
    dueDate: "2026-02-01",
    totalCents: 12000,
    currency: "USD",
    statusLabel: "Overdue",
    statusClass: "status-overdue",
  };

  test("an invoice is named by its customer and shows when it is due", () => {
    expect(ledgerCells(invoice, fmt).map((cell) => cell.text)).toEqual([
      "INV-014",
      "Meridian",
      "Jan 2, 2026",
      "Feb 1, 2026",
      "USD 120.00",
      "Overdue",
    ]);
  });

  test("a part-paid invoice says what is left; an untouched or settled one does not", () => {
    const note = (remainingCents) => ledgerCells({ ...invoice, remainingCents }, fmt).find((cell) => cell.key === "total").note;
    expect(note(5000)).toBe("USD 50.00 left");
    expect(note(12000)).toBeUndefined();
    expect(note(0)).toBeUndefined();
    // An older backend does not send the figure at all.
    expect(note(undefined)).toBeUndefined();
  });

  test("the status cell carries its pill class", () => {
    const status = ledgerCells(invoice, fmt).at(-1);
    expect(status.kind).toBe("status");
    expect(status.statusClass).toBe("status-overdue");
  });

  test("missing names and dates fall back rather than render undefined", () => {
    const bare = { invoiceNumber: "INV-2", totalCents: 0, currency: "EUR" };
    expect(ledgerCells(bare, fmt).map((cell) => cell.text)).toEqual([
      "INV-2",
      "Unknown",
      "-",
      "-",
      "EUR 0.00",
      "",
    ]);
  });
});

describe("pager", () => {
  const page = (state, cursor, isDone = false) => pagerLoaded(state, { cursor, isDone });

  test("the first page reads from no cursor", () => {
    expect(pagerCursor(firstPage)).toBeNull();
    expect(firstPage.index).toBe(0);
  });

  test("paging forward walks the cursors the server handed back", () => {
    let state = page(firstPage, "c1");
    state = pagerForward(state);
    expect(pagerCursor(state)).toBe("c1");
    expect(state.index).toBe(1);

    state = pagerForward(page(state, "c2"));
    expect(pagerCursor(state)).toBe("c2");
    expect(state.index).toBe(2);
  });

  test("paging back returns to the cursor that page was loaded with", () => {
    let state = pagerForward(page(firstPage, "c1"));
    state = pagerForward(page(state, "c2"));
    state = pagerBack(state);
    expect(pagerCursor(state)).toBe("c1");
    state = pagerBack(state);
    expect(pagerCursor(state)).toBeNull();
    expect(state.index).toBe(0);
  });

  test("forward stops at the end and back stops at the start", () => {
    const end = page(firstPage, undefined, true);
    expect(pagerForward(end)).toBe(end);
    expect(pagerBack(firstPage)).toBe(firstPage);
  });

  test("changing the filter resets to the first page, not the last list's cursor", () => {
    const deep = pagerForward(pagerLoaded(firstPage, { cursor: "c1", isDone: false }));
    expect(pagerCursor(deep)).toBe("c1");
    expect(pagerCursor(firstPage)).toBeNull();
    expect(firstPage.cursors).toEqual([null]);
  });
});

describe("clientCells", () => {
  const group = { customerId: "c1", name: "Acme", invoiceCount: 4, totalCents: 125_000, lastIssueDate: "2026-02-01" };

  test("renders the client rollup in the declared column order", () => {
    expect(clientCells(group, "USD", fmt).map(cell => cell.text)).toEqual([
      "Acme", "4 invoices", "Feb 1, 2026", "", "USD 1250.00", "",
    ]);
  });

  test("is exactly as wide as the invoice list so nested rows line up", () => {
    expect(clientColumns).toHaveLength(ledgerColumns.length);
    expect(clientCells(group, "USD", fmt)).toHaveLength(ledgerCells({}, fmt).length);
  });

  test("says invoice, not invoices, for a client with one", () => {
    expect(clientCells({ ...group, invoiceCount: 1 }, "USD", fmt)[1].text).toBe("1 invoice");
  });

  test("shows a dash when a client has no dated invoice", () => {
    expect(clientCells({ ...group, lastIssueDate: null }, "USD", fmt)[2].text).toBe("-");
  });

  test("totals in the reporting currency, not each invoice's own", () => {
    expect(clientCells(group, "EUR", fmt)[4].text).toBe("EUR 1250.00");
  });

  test("the header labels the total as billed so it is not read as outstanding", () => {
    expect(clientColumns.map(column => column.label)).toEqual([
      "Client", "Invoices", "Last issued", "", "Total billed", "",
    ]);
  });
});

describe("pagerHasPages", () => {
  test("a list that fits on one page shows no pager at all", () => {
    expect(pagerHasPages(pagerLoaded(firstPage, { cursor: undefined, isDone: true }))).toBe(false);
  });

  test("a full first page with more behind it shows the pager", () => {
    expect(pagerHasPages(pagerLoaded(firstPage, { cursor: "c1", isDone: false }))).toBe(true);
  });

  test("the last page still shows the pager, so Prev remains reachable", () => {
    const deep = pagerForward(pagerLoaded(firstPage, { cursor: "c1", isDone: false }));
    expect(pagerHasPages(pagerLoaded(deep, { cursor: undefined, isDone: true }))).toBe(true);
  });

  test("an unloaded first page stays quiet rather than flashing a pager", () => {
    expect(pagerHasPages(firstPage)).toBe(false);
  });
});
