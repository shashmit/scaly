import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ChatMarkdown } from "./ChatMarkdown";

const render = (content) =>
  renderToStaticMarkup(createElement(ChatMarkdown, { content }));

test("renders emphasis instead of leaving stars in the text", () => {
  const html = render("You owe **USD 1,200** to *Acme*.");
  expect(html).toContain("<strong>USD 1,200</strong>");
  expect(html).toContain("<em>Acme</em>");
  expect(html).not.toContain("*");
});

test("renders star and dash bullets as a list", () => {
  const html = render("Overdue:\n* Acme — USD 400\n- Globex — USD 800");
  expect(html).toContain("<ul>");
  expect((html.match(/<li>/g) || []).length).toBe(2);
});

test("renders numbered lists, headings, code and tables", () => {
  const html = render(
    "## Summary\n1. First\n2. Second\n\nUse `INV-001`.\n\n| Customer | Total |\n| --- | --- |\n| Acme | 400 |",
  );
  expect(html).toContain("<h2>Summary</h2>");
  expect(html).toContain("<ol>");
  expect(html).toContain("<code>INV-001</code>");
  expect(html).toContain("<table>");
  expect(html).toContain("<td>Acme</td>");
});

test("links open in a new tab and raw html is not injected", () => {
  const html = render("See [the invoice](https://scaly.site/x) <script>alert(1)</script>");
  expect(html).toContain('href="https://scaly.site/x"');
  expect(html).toContain('target="_blank"');
  expect(html).not.toContain("<script>");
});

test("keeps single line breaks inside a paragraph", () => {
  const html = render("Line one\nLine two");
  expect(html).toContain("<br");
});
