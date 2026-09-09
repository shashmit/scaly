import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { Document, DOCUMENT_META } from "./Document";
import { Landing, LANDING_META } from "./landing/Landing";
import { SITE_URL } from "./lib/pageMeta";

export function publicPages() {
  return [
    { meta: LANDING_META, element: <Landing />, file: "index.html" },
    { meta: DOCUMENT_META, element: <Document staticRender />, file: "document.html" },
  ].map(({ meta, element, file }) => ({
    meta,
    file,
    url: `${SITE_URL}${meta.path}`,
    html: renderToStaticMarkup(<StaticRouter location={meta.path}>{element}</StaticRouter>),
  }));
}
