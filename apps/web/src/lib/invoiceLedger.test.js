import { describe, expect, test } from "bun:test";
import {
  firstPage,
  clientCells,
  clientColumns,
  groupingModes,
  ledgerCells,
  ledgerTabFor,
  ledgerTabs,
  pagerBack,
  pagerCursor,
  pagerForward,
  pagerHasPages,
  pagerLoaded,
} from "./invoiceLedger";

const fmt = (cents, currency) => `${currency} ${(cents / 100).toFixed(2)}`;

const sent = ledgerTabFor("history");
const received = ledgerTabFor("inbox");

describe("ledgerTabFor", () => {
  test("the inbox view is the received tab, everything else is sent", () => {
    expect(received.id).toBe("received");
    expect(sent.id).toBe("sent");
    expect(ledgerTabFor("list").id).toBe("sent");
  });

  test("each tab keeps the dashboard view its URLs already use", () => {
    expect(sent.view).toBe("history");
    expect(received.view).toBe("inbox");
    expect(ledgerTabs.map((tab) => tab.id)).toEqual(["sent", "received"]);
  });

  test("only the received tab opens invoices as the recipient", () => {
    expect(received.detailMode).toBe("received");
    expect(received.showPaymentReports).toBe(true);
    expect(sent.detailMode).toBeUndefined();
    expect(sent.showPaymentReports).toBe(false);
  });
});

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

  test("a raised invoice is named by its customer", () => {
    expect(ledgerCells(sent, invoice, fmt).map((cell) => cell.text)).toEqual([
      "INV-014",
      "Meridian",
      "Jan 2, 2026",
      "USD 120.00",
      "Overdue",
    ]);
  });

  test("a received invoice is named by its sender and shows the due date", () => {
    expect(ledgerCells(received, invoice, fmt).map((cell) => cell.text)).toEqual([
      "Kettle Works",
      "INV-014",
      "Jan 2, 2026",
      "Feb 1, 2026",
      "USD 120.00",
      "Overdue",
    ]);
  });

  test("the status cell carries its pill class", () => {
    const status = ledgerCells(sent, invoice, fmt).at(-1);
    expect(status.kind).toBe("status");
    expect(status.statusClass).toBe("status-overdue");
  });

  test("missing names and dates fall back rather than render undefined", () => {
    const bare = { invoiceNumber: "INV-2", totalCents: 0, currency: "EUR" };
    expect(ledgerCells(sent, bare, fmt).map((cell) => cell.text)).toEqual([
      "INV-2",
      "Unknown",
      "-",
      "EUR 0.00",
      "",
    ]);
    expect(ledgerCells(received, bare, fmt)[0].text).toBe("Unknown");
    expect(ledgerCells(received, bare, fmt)[3].text).toBe("-");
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

  test("switching tabs resets to the first page, not the other tab's cursor", () => {
    const deep = pagerForward(pagerLoaded(firstPage, { cursor: "c1", isDone: false }));
    expect(pagerCursor(deep)).toBe("c1");
    expect(pagerCursor(firstPage)).toBeNull();
    expect(firstPage.cursors).toEqual([null]);
  });
});

describe("groupingModes", () => {
  test("offers all invoices and by client, in that order", () => {
    expect(groupingModes.map(mode => mode.id)).toEqual(["flat", "clients"]);
  });

  test("labels name what the reader gets, not the data shape", () => {
    expect(groupingModes.map(mode => mode.label)).toEqual(["All invoices", "By client"]);
  });

  test("the flat mode borrows the tab's own lede, by client states its own", () => {
    const [flat, clients] = groupingModes;
    expect(flat.lede).toBeUndefined();
    expect(clients.lede).toBe("Every client, with what they've been billed in total.");
  });

  test("the subtitle tracks the page in flat mode and ignores it when grouped", () => {
    const [flat, clients] = groupingModes;
    expect(flat.subtitle(3)).toBe("Archive · page 3");
    expect(clients.subtitle(3)).toBe("Archive · by client");
  });
});

describe("clientCells", () => {
  const group = { customerId: "c1", name: "Acme", invoiceCount: 4, totalCents: 125_000, lastIssueDate: "2026-02-01" };

  test("renders the client rollup in the declared column order", () => {
    expect(clientCells(group, "USD", fmt).map(cell => cell.text)).toEqual([
      "Acme", "4 invoices", "Feb 1, 2026", "USD 1250.00", "",
    ]);
  });

  test("is exactly as wide as the sent tab so nested rows line up", () => {
    expect(clientColumns).toHaveLength(sent.columns.length);
    expect(clientCells(group, "USD", fmt)).toHaveLength(ledgerCells(sent, {}, fmt).length);
  });

  test("says invoice, not invoices, for a client with one", () => {
    expect(clientCells({ ...group, invoiceCount: 1 }, "USD", fmt)[1].text).toBe("1 invoice");
  });

  test("shows a dash when a client has no dated invoice", () => {
    expect(clientCells({ ...group, lastIssueDate: null }, "USD", fmt)[2].text).toBe("-");
  });

  test("totals in the reporting currency, not each invoice's own", () => {
    expect(clientCells(group, "EUR", fmt)[3].text).toBe("EUR 1250.00");
  });

  test("the header labels the total as billed so it is not read as outstanding", () => {
    expect(clientColumns.map(column => column.label)).toEqual([
      "Client", "Invoices", "Last activity", "Total billed", "",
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
