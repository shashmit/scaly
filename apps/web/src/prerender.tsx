import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { Document, DOCUMENT_META } from "./Document";
import { Landing, LANDING_META } from "./landing/Landing";
import { NotFound, NOT_FOUND_META } from "./NotFound";
import { SITE_URL } from "./lib/pageMeta";

/** The hero is the landing page's largest paint; fetch it with the HTML. */
const HERO_PRELOAD =
  '<link rel="preload" as="image" type="image/avif" href="/hero-landscape.avif" imagesrcset="/hero-landscape-960.avif 960w, /hero-landscape.avif 1672w" imagesizes="100vw" fetchpriority="high" />';

export function publicPages() {
  return [
    { meta: LANDING_META, element: <Landing />, file: "index.html", source: "src/landing/Landing.tsx", head: HERO_PRELOAD },
    { meta: DOCUMENT_META, element: <Document staticRender />, file: "document.html", source: "src/Document.tsx", head: "" },
  ].map(({ meta, element, file, source, head }) => ({
    meta,
    file,
    source,
    head,
    url: `${SITE_URL}${meta.path}`,
    html: renderToStaticMarkup(<StaticRouter location={meta.path}>{element}</StaticRouter>),
  }));
}

/** Static markup for dist/404.html. */
export function notFoundPage() {
  return { meta: NOT_FOUND_META, html: renderToStaticMarkup(<NotFound />) };
}
