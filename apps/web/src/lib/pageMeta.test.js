import { expect, test } from "bun:test";
import { applyPageMeta, SITE_URL } from "./pageMeta";

function fakeDocument() {
  const nodes = [];
  const doc = {
    title: "",
    head: { appendChild: (n) => nodes.push(n) },
    createElement: (tagName) => {
      const attrs = {};
      return { tagName, setAttribute: (k, v) => (attrs[k] = v), getAttribute: (k) => attrs[k] ?? null };
    },
    querySelector: (selector) => {
      const m = selector.match(/^(\w+)\[(\w+(?::\w+)?)="([^"]+)"\]$/);
      if (!m) return null;
      return nodes.find((n) => n.tagName === m[1] && n.getAttribute(m[2]) === m[3]) ?? null;
    },
  };
  return { doc, nodes };
}

test("applyPageMeta writes title, description, canonical and social tags", () => {
  const { doc } = fakeDocument();
  applyPageMeta(doc, { title: "Docs · Scaly", description: "How Scaly works.", path: "/document" });

  expect(doc.title).toBe("Docs · Scaly");
  expect(doc.querySelector('meta[name="description"]').getAttribute("content")).toBe("How Scaly works.");
  expect(doc.querySelector('link[rel="canonical"]').getAttribute("href")).toBe(`${SITE_URL}/document`);
  expect(doc.querySelector('meta[property="og:title"]').getAttribute("content")).toBe("Docs · Scaly");
  expect(doc.querySelector('meta[property="og:description"]').getAttribute("content")).toBe("How Scaly works.");
  expect(doc.querySelector('meta[property="og:url"]').getAttribute("content")).toBe(`${SITE_URL}/document`);
  expect(doc.querySelector('meta[name="twitter:title"]').getAttribute("content")).toBe("Docs · Scaly");
});

test("applyPageMeta updates existing tags instead of duplicating them", () => {
  const { doc, nodes } = fakeDocument();
  applyPageMeta(doc, { title: "A", description: "one", path: "/" });
  const count = nodes.length;
  applyPageMeta(doc, { title: "B", description: "two", path: "/document" });

  expect(nodes.length).toBe(count);
  expect(doc.querySelector('meta[name="description"]').getAttribute("content")).toBe("two");
  expect(doc.querySelector('link[rel="canonical"]').getAttribute("href")).toBe(`${SITE_URL}/document`);
});

test("root path canonical ends with a trailing slash", () => {
  const { doc } = fakeDocument();
  applyPageMeta(doc, { title: "A", description: "one", path: "/" });
  expect(doc.querySelector('link[rel="canonical"]').getAttribute("href")).toBe(`${SITE_URL}/`);
});
