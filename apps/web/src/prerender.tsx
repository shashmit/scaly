import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { Document, DOCUMENT_META } from "./Document";
import { McpDocument, MCP_DOCUMENT_META } from "./docs/McpDocument";
import { Landing, LANDING_META } from "./landing/Landing";
import { LANDING_FAQ } from "./landing/faq";
import { NotFound, NOT_FOUND_META } from "./NotFound";
import { BlogIndex, BlogPostView } from "./blog/Blog";
import { BLOG_META, POSTS, postPath } from "./blog/posts";
import { blogIndexJsonLd, faqPage, jsonLdScript, postJsonLd } from "./blog/jsonld";
import { SITE_URL } from "./lib/pageMeta";

/** The hero is the landing page's largest paint; fetch it with the HTML. */
const HERO_PRELOAD =
  '<link rel="preload" as="image" type="image/avif" href="/hero-landscape.avif" imagesrcset="/hero-landscape-960.avif 960w, /hero-landscape.avif 1672w" imagesizes="100vw" fetchpriority="high" />';

/**
 * Every public page, rendered to static HTML at build time. `file` is where it
 * is written under dist/, `head` is extra markup for that page's <head>, and
 * `lastmod` (when the content has a date of its own) goes into the sitemap in
 * place of the source file's last commit.
 */
export function publicPages() {
  const landingFaq = jsonLdScript({ "@context": "https://schema.org", ...faqPage(LANDING_FAQ) });
  return [
    { meta: LANDING_META, element: <Landing />, file: "index.html", source: "src/landing/Landing.tsx", head: HERO_PRELOAD + landingFaq, lastmod: "", article: false },
    { meta: DOCUMENT_META, element: <Document staticRender />, file: "document.html", source: "src/Document.tsx", head: "", lastmod: "", article: false },
    { meta: MCP_DOCUMENT_META, element: <McpDocument staticRender />, file: "document/mcp.html", source: "src/docs/McpDocument.tsx", head: "", lastmod: "", article: false },
    { meta: BLOG_META, element: <BlogIndex />, file: "blog.html", source: "src/blog/posts.ts", head: jsonLdScript(blogIndexJsonLd()), lastmod: "", article: false },
    ...POSTS.map((post) => ({
      meta: { title: `${post.title} — Scaly`, description: post.description, path: postPath(post.slug) },
      element: <BlogPostView post={post} />,
      file: `blog/${post.slug}.html`,
      source: "src/blog/posts.ts",
      head: jsonLdScript(postJsonLd(post)),
      lastmod: post.date,
      article: true,
    })),
  ].map(({ meta, element, file, source, head, lastmod, article }) => ({
    meta,
    file,
    source,
    head,
    lastmod,
    article,
    url: `${SITE_URL}${meta.path}`,
    html: renderToStaticMarkup(<StaticRouter location={meta.path}>{element}</StaticRouter>),
  }));
}

/** Static markup for dist/404.html. */
export function notFoundPage() {
  return { meta: NOT_FOUND_META, html: renderToStaticMarkup(<NotFound />) };
}
