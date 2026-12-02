import { describe, expect, test } from "bun:test";
import { parseRgb, sliceIntoPages } from "./pdf";

describe("sliceIntoPages", () => {
  test("short content is one page", () => {
    expect(sliceIntoPages(500, 1000, [])).toEqual([0]);
    expect(sliceIntoPages(1000, 1000, [])).toEqual([0]);
  });

  test("cuts at page height when no row straddles the cut", () => {
    expect(sliceIntoPages(2500, 1000, [{ top: 100, bottom: 200 }])).toEqual([0, 1000, 2000]);
  });

  test("nudges a cut up to the top of a straddling row", () => {
    const rows = [{ top: 950, bottom: 1050 }];
    expect(sliceIntoPages(1500, 1000, rows)).toEqual([0, 950]);
  });

  test("never cuts inside any row", () => {
    const rows = [];
    for (let top = 100; top < 3000; top += 70) rows.push({ top, bottom: top + 60 });
    const cuts = sliceIntoPages(3000, 1000, rows);
    for (const cut of cuts.slice(1)) {
      const inside = rows.find((r) => r.top < cut && r.bottom > cut);
      expect(inside).toBeUndefined();
    }
  });

  test("a row taller than a page is cut rather than looping forever", () => {
    const rows = [{ top: 100, bottom: 2500 }];
    expect(sliceIntoPages(2600, 1000, rows)).toEqual([0, 1000, 2000]);
  });

  test("never nudges above the previous cut", () => {
    // Second cut wants 2000; row 1500..2100 straddles; nudge to 1500 is fine.
    // Third cut wants 2500; row 1400..2600 would nudge below the previous cut (1500), so keep 2500.
    const rows = [{ top: 1400, bottom: 2600 }];
    const cuts = sliceIntoPages(3000, 1000, rows);
    for (let i = 1; i < cuts.length; i++) expect(cuts[i]).toBeGreaterThan(cuts[i - 1]);
  });
});

describe("page margins", () => {
  const margins = { top: 48, bottom: 40 };

  test("a single page is untouched: the template carries its own padding", () => {
    expect(sliceIntoPages(1000, 1000, [], margins)).toEqual([0]);
  });

  test("every page but the last stops short of the bottom edge", () => {
    // Page one holds 1000 - 40; page two starts 48 down, so it holds 952 if last.
    expect(sliceIntoPages(1500, 1000, [], margins)).toEqual([0, 960]);
  });

  test("continuation pages hold less, so a long document gets the pages it needs", () => {
    const cuts = sliceIntoPages(3000, 1000, [], margins);
    expect(cuts).toEqual([0, 960, 1872, 2784]);
    // No page is asked to show more than fits beneath its top margin.
    for (let i = 1; i < cuts.length; i++) {
      const end = i + 1 < cuts.length ? cuts[i + 1] : 3000;
      expect(end - cuts[i]).toBeLessThanOrEqual(1000 - margins.top);
    }
  });

  test("rows are still kept whole", () => {
    expect(sliceIntoPages(1500, 1000, [{ top: 930, bottom: 990 }], margins)).toEqual([0, 930]);
  });
});

describe("parseRgb", () => {
  test("reads the computed paper colour, and falls back to white", () => {
    expect(parseRgb("rgb(245, 242, 233)")).toEqual([245, 242, 233]);
    expect(parseRgb("rgba(250, 246, 236, 1)")).toEqual([250, 246, 236]);
    expect(parseRgb("")).toEqual([255, 255, 255]);
  });
});
