import { useEffect } from "react";

/** Canonical origin. www is the host that currently serves the site with a valid certificate. */
export const SITE_URL = "https://www.scaly.site";

export type PageMeta = {
  title: string;
  description: string;
  /** Route path starting with "/", used to build the canonical URL. */
  path: string;
};

// Minimal slice of Document the helper touches, so tests can pass a fake.
type MetaDocument = Pick<Document, "title" | "querySelector" | "createElement"> & {
  head: Pick<HTMLHeadElement, "appendChild">;
};

function upsert(doc: MetaDocument, tagName: "meta" | "link", keyAttr: string, keyValue: string, valueAttr: string, value: string) {
  let el = doc.querySelector(`${tagName}[${keyAttr}="${keyValue}"]`) as Element | null;
  if (!el) {
    el = doc.createElement(tagName);
    el.setAttribute(keyAttr, keyValue);
    doc.head.appendChild(el);
  }
  el.setAttribute(valueAttr, value);
}

/**
 * Sync the document head with a route's metadata. index.html ships the landing
 * defaults so crawlers see them without JavaScript; this keeps them correct as
 * the SPA navigates between public routes.
 */
export function applyPageMeta(doc: MetaDocument, meta: PageMeta) {
  const url = `${SITE_URL}${meta.path}`;
  doc.title = meta.title;
  upsert(doc, "meta", "name", "description", "content", meta.description);
  upsert(doc, "link", "rel", "canonical", "href", url);
  upsert(doc, "meta", "property", "og:title", "content", meta.title);
  upsert(doc, "meta", "property", "og:description", "content", meta.description);
  upsert(doc, "meta", "property", "og:url", "content", url);
  upsert(doc, "meta", "name", "twitter:title", "content", meta.title);
  upsert(doc, "meta", "name", "twitter:description", "content", meta.description);
}

export function usePageMeta(meta: PageMeta) {
  useEffect(() => {
    applyPageMeta(document, meta);
  }, [meta.title, meta.description, meta.path]);
}
