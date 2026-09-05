import { describe, expect, test } from "bun:test";
import {
  EMPTY_GROUP,
  appendPage,
  beginLoad,
  failLoad,
  formatCents,
  unloadedCount,
} from "./invoiceGroups";

const page = (ids, over = {}) => ({
  invoices: ids.map(id => ({ _id: id })),
  cursor: "next",
  isDone: false,
  ...over,
});

describe("beginLoad", () => {
  test("marks the group loading and clears a previous error", () => {
    const state = beginLoad({ ...EMPTY_GROUP, error: "boom" });
    expect(state.loading).toBe(true);
    expect(state.error).toBe(null);
  });

  test("keeps invoices already loaded so the rows do not flicker", () => {
    const loaded = appendPage(EMPTY_GROUP, page(["i1"]));
    expect(beginLoad(loaded).invoices).toHaveLength(1);
  });
});

describe("appendPage", () => {
  test("stores the first page and stops loading", () => {
    const state = appendPage(beginLoad(EMPTY_GROUP), page(["i1", "i2"]));
    expect(state.invoices.map(i => i._id)).toEqual(["i1", "i2"]);
    expect(state.cursor).toBe("next");
    expect(state.isDone).toBe(false);
    expect(state.loading).toBe(false);
  });

  test("appends the second page after the first", () => {
    const first = appendPage(EMPTY_GROUP, page(["i1", "i2"]));
    const second = appendPage(first, page(["i3"], { cursor: undefined, isDone: true }));
    expect(second.invoices.map(i => i._id)).toEqual(["i1", "i2", "i3"]);
    expect(second.isDone).toBe(true);
    expect(second.cursor).toBe(null);
  });

  test("drops an invoice already loaded rather than showing it twice", () => {
    const first = appendPage(EMPTY_GROUP, page(["i1", "i2"]));
    const second = appendPage(first, page(["i2", "i3"]));
    expect(second.invoices.map(i => i._id)).toEqual(["i1", "i2", "i3"]);
  });

  test("survives a response with no invoices array", () => {
    const state = appendPage(EMPTY_GROUP, { isDone: true });
    expect(state.invoices).toEqual([]);
    expect(state.isDone).toBe(true);
    expect(state.loading).toBe(false);
  });
});

describe("failLoad", () => {
  test("records the message and stops loading", () => {
    const state = failLoad(beginLoad(EMPTY_GROUP), "network down");
    expect(state.loading).toBe(false);
    expect(state.error).toBe("network down");
  });
});

describe("unloadedCount", () => {
  test("counts what the aggregate says is still unfetched", () => {
    const state = appendPage(EMPTY_GROUP, page(["i1", "i2"]));
    expect(unloadedCount({ invoiceCount: 10 }, state)).toBe(8);
  });

  test("never goes negative when a page outruns a stale count", () => {
    const state = appendPage(EMPTY_GROUP, page(["i1", "i2", "i3"]));
    expect(unloadedCount({ invoiceCount: 2 }, state)).toBe(0);
  });
});

describe("formatCents", () => {
  test("formats cents as the given currency", () => {
    expect(formatCents(125_050, "USD")).toBe("$1,250.50");
  });

  test("falls back to a plain amount instead of throwing on a malformed code", () => {
    expect(formatCents(10_000, "")).toBe(" 100.00");
    expect(formatCents(10_000, "US")).toBe("US 100.00");
  });
});
