import { SITE_URL } from "../lib/pageMeta";
import { BLOG_META, POSTS, postPath, type Post } from "./posts";

/**
 * Structured data for the blog, written into each prerendered page's head.
 * Built from the same post data the page renders, so the markup can never
 * claim a question or an answer the reader cannot see.
 */
const publisher = { "@type": "Organization", "@id": `${SITE_URL}/#org`, name: "Scaly", url: `${SITE_URL}/` };

const breadcrumb = (trail: Array<{ name: string; path: string }>) => ({
  "@type": "BreadcrumbList",
  itemListElement: trail.map((item, index) => ({
    "@type": "ListItem",
    position: index + 1,
    name: item.name,
    item: `${SITE_URL}${item.path}`,
  })),
});

export const faqPage = (faq: ReadonlyArray<{ q: string; a: string }>) => ({
  "@type": "FAQPage",
  mainEntity: faq.map((item) => ({
    "@type": "Question",
    name: item.q,
    acceptedAnswer: { "@type": "Answer", text: item.a },
  })),
});

export function postJsonLd(post: Post) {
  const url = `${SITE_URL}${postPath(post.slug)}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BlogPosting",
        "@id": `${url}#post`,
        headline: post.title,
        description: post.description,
        abstract: post.answer,
        datePublished: post.date,
        dateModified: post.date,
        inLanguage: "en",
        url,
        mainEntityOfPage: url,
        author: publisher,
        publisher,
      },
      faqPage(post.faq),
      breadcrumb([
        { name: "Scaly", path: "/" },
        { name: "Blog", path: BLOG_META.path },
        { name: post.title, path: postPath(post.slug) },
      ]),
    ],
  };
}

export function blogIndexJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Blog",
        "@id": `${SITE_URL}${BLOG_META.path}#blog`,
        name: "The Scaly blog",
        description: BLOG_META.description,
        url: `${SITE_URL}${BLOG_META.path}`,
        publisher,
        blogPost: POSTS.map((post) => ({
          "@type": "BlogPosting",
          headline: post.title,
          url: `${SITE_URL}${postPath(post.slug)}`,
          datePublished: post.date,
        })),
      },
      breadcrumb([
        { name: "Scaly", path: "/" },
        { name: "Blog", path: BLOG_META.path },
      ]),
    ],
  };
}

/** A <script> tag safe to place in HTML: "<" cannot end the element early. */
export const jsonLdScript = (data: unknown) =>
  `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
