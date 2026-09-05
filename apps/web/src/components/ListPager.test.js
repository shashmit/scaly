import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ListPager } from "./ListPager";

const noop = () => {};
const render = (props) => renderToStaticMarkup(createElement(ListPager, { onPrev: noop, onNext: noop, ...props }));

test("shows where you are and offers both directions", () => {
  const html = render({ page: 2, canPrev: true, canNext: true });
  expect(html).toContain("Prev");
  expect(html).toContain("Next");
  expect(html).toContain("Page 2");
  expect(html).toContain("list-pager");
});

test("counts the pages when the list length is known", () => {
  expect(render({ page: 2, totalPages: 4, canPrev: true, canNext: true })).toContain("Page 2 of 4");
});

test("omits the count when paging against a cursor, which cannot know the total", () => {
  const html = render({ page: 2, canPrev: true, canNext: true });
  expect(html).toContain("Page 2");
  expect(html).not.toContain(" of ");
});

test("disables Prev on the first page and Next on the last", () => {
  const first = render({ page: 1, canPrev: false, canNext: true });
  expect(first).toMatch(/Prev[\s\S]*?<\/button>/);
  expect(first.match(/<button[^>]*disabled[^>]*>\s*Prev/)).not.toBeNull();
  expect(first.match(/<button[^>]*disabled[^>]*>\s*Next/)).toBeNull();

  const last = render({ page: 3, canPrev: true, canNext: false });
  expect(last.match(/<button[^>]*disabled[^>]*>\s*Next/)).not.toBeNull();
});

test("names itself for screen readers so two pagers on a page stay distinct", () => {
  expect(render({ page: 1, canPrev: false, canNext: true, label: "Customers" })).toContain('aria-label="Customers pagination"');
});
