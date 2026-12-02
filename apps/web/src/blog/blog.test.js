import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { BlogIndex, BlogPostView } from "./Blog";
import { BLOG_META, POSTS, findPost, postPath } from "./posts";
import { blogIndexJsonLd, jsonLdScript, postJsonLd } from "./jsonld";

const render = (element, location) => renderToStaticMarkup(createElement(StaticRouter, { location }, element));
const textOf = (post) => JSON.stringify([post.answer, post.body, post.faq]);

describe("posts", () => {
  test("there are ten, each with its own slug and title", () => {
    expect(POSTS).toHaveLength(10);
    expect(new Set(POSTS.map((post) => post.slug)).size).toBe(10);
    expect(new Set(POSTS.map((post) => post.title)).size).toBe(10);
    for (const post of POSTS) expect(post.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  test("each opens with a self-contained answer and carries real questions", () => {
    for (const post of POSTS) {
      expect(post.answer.length).toBeGreaterThan(120);
      expect(post.answer.length).toBeLessThan(420);
      expect(post.faq.length).toBeGreaterThanOrEqual(3);
      for (const item of post.faq) {
        expect(item.q.endsWith("?")).toBe(true);
        expect(item.a.length).toBeGreaterThan(40);
      }
    }
  });

  test("descriptions fit a search result", () => {
    for (const post of POSTS) {
      expect(post.description.length).toBeGreaterThanOrEqual(110);
      expect(post.description.length).toBeLessThanOrEqual(165);
    }
    expect(BLOG_META.description.length).toBeLessThanOrEqual(165);
  });

  test("related posts and in-text links all lead somewhere real", () => {
    const known = new Set(["/", "/document", "/blog", ...POSTS.map((post) => postPath(post.slug))]);
    for (const post of POSTS) {
      expect(post.related.length).toBeGreaterThanOrEqual(2);
      for (const slug of post.related) {
        expect(findPost(slug)).toBeDefined();
        expect(slug).not.toBe(post.slug);
      }
      for (const match of textOf(post).matchAll(/\]\(([^)]+)\)/g)) expect(known.has(match[1])).toBe(true);
    }
  });

  test("nothing promises what the product does not do", () => {
    for (const post of POSTS) {
      const text = textOf(post).toLowerCase();
      expect(text).not.toContain("scaly sends reminders");
      expect(text).not.toContain("scaly emails");
      expect(text).not.toContain("scaly collects");
    }
  });
});

describe("pages", () => {
  test("the index lists every post", () => {
    const html = render(createElement(BlogIndex), "/blog");
    for (const post of POSTS) {
      expect(html).toContain(`href="${postPath(post.slug)}"`);
      // Titles carry no apostrophes, so they survive HTML escaping unchanged.
      expect(html).toContain(post.title);
    }
  });

  test("a post prints its answer, its questions and its related reading", () => {
    const post = findPost("tds-on-invoices");
    const html = render(createElement(BlogPostView, { post }), postPath(post.slug));
    expect(html).toContain("<h1");
    expect(html).toContain("tax credit that you claim when you file your return");
    expect(html).toContain(`<time dateTime="${post.date}">`);
    for (const item of post.faq) expect(html).toContain(item.q);
    for (const slug of post.related) expect(html).toContain(`href="${postPath(slug)}"`);
    // Bold and links in post text become real markup, not literal asterisks or brackets.
    expect(html).toContain("<strong>Deduct TDS</strong>");
    expect(html).not.toContain("**");
    expect(html).not.toContain("](/");
  });

  test("the blog is linked from the footer, not the header", () => {
    const html = render(createElement(BlogIndex), "/blog");
    const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
    const footer = html.slice(html.indexOf("<footer"));
    expect(header).not.toContain('href="/blog"');
    expect(footer).toContain('href="/blog"');
  });
});

describe("structured data", () => {
  test("a post is a BlogPosting with the FAQ a reader can see", () => {
    const post = POSTS[0];
    const graph = postJsonLd(post)["@graph"];
    const posting = graph.find((node) => node["@type"] === "BlogPosting");
    const faq = graph.find((node) => node["@type"] === "FAQPage");
    expect(posting.headline).toBe(post.title);
    expect(posting.datePublished).toBe(post.date);
    expect(posting.url).toBe(`https://www.scaly.site${postPath(post.slug)}`);
    expect(faq.mainEntity.map((entry) => entry.name)).toEqual(post.faq.map((item) => item.q));
    expect(faq.mainEntity[0].acceptedAnswer.text).toBe(post.faq[0].a);
    expect(graph.find((node) => node["@type"] === "BreadcrumbList").itemListElement).toHaveLength(3);
  });

  test("the index lists every post", () => {
    const blog = blogIndexJsonLd()["@graph"].find((node) => node["@type"] === "Blog");
    expect(blog.blogPost).toHaveLength(POSTS.length);
  });

  test("the script tag cannot be closed by text inside it", () => {
    const tag = jsonLdScript({ note: "</script><script>alert(1)</script>" });
    expect(tag.match(/<\/script>/g)).toHaveLength(1);
  });
});
