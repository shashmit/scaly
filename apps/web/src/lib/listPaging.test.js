import { describe, expect, test } from "bun:test";
import { PAGE_SIZE, clampPage, hasPages, pageCount, pageSlice } from "./listPaging";

const rows = (n) => Array.from({ length: n }, (_, i) => i + 1);

test("a page holds fifteen rows", () => {
  expect(PAGE_SIZE).toBe(15);
});

describe("hasPages", () => {
  test("stays hidden until a list outgrows one page", () => {
    expect(hasPages(0)).toBe(false);
    expect(hasPages(1)).toBe(false);
    expect(hasPages(15)).toBe(false);
  });

  test("appears the moment there is a sixteenth row", () => {
    expect(hasPages(16)).toBe(true);
    expect(hasPages(200)).toBe(true);
  });
});

describe("pageCount", () => {
  test("counts a partial last page", () => {
    expect(pageCount(16)).toBe(2);
    expect(pageCount(30)).toBe(2);
    expect(pageCount(31)).toBe(3);
  });

  test("an empty list is still one page, so the pager never reads page 0 of 0", () => {
    expect(pageCount(0)).toBe(1);
  });
});

describe("pageSlice", () => {
  test("returns the rows belonging to the page", () => {
    expect(pageSlice(rows(20), 0)).toEqual(rows(15));
    expect(pageSlice(rows(20), 1)).toEqual([16, 17, 18, 19, 20]);
  });

  test("a short list is returned whole on page one", () => {
    expect(pageSlice(rows(4), 0)).toEqual(rows(4));
  });

  test("a page past the end is empty rather than undefined", () => {
    expect(pageSlice(rows(4), 3)).toEqual([]);
  });
});

describe("clampPage", () => {
  test("keeps a valid page where it is", () => {
    expect(clampPage(1, 20)).toBe(1);
  });

  test("pulls back to the last page when rows are deleted out from under it", () => {
    expect(clampPage(3, 16)).toBe(1);
  });

  test("never goes below page one", () => {
    expect(clampPage(-2, 100)).toBe(0);
    expect(clampPage(2, 0)).toBe(0);
  });
});
