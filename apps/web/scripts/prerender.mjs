import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { notFoundPage, publicPages } from "../src/prerender.tsx";

// Render the actual public components without credentials, network calls, or
// an authenticated app. React replaces this markup when the client starts.
//
// These files come out of one built template:
//   index.html     the landing page, prerendered
//   document.html  the manual, prerendered
//   document/mcp.html  Scaly MCP setup and tool reference
//   blog.html      the blog index, and blog/<slug>.html for each post
//   app.html       an empty shell for the signed-in workspace routes, so a
//                  dashboard load no longer flashes the landing page first
//   404.html       a static page the host serves, with a 404 status, for any
//                  URL that is none of the above
const escape = (value) => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const ROOT = /<div id="root">[\s\S]*?<\/div>/;
const HEAD_SLOT = "<!--route-head-->";

function withMeta(template, meta, url) {
  let output = template.replace(/<title>[^<]*<\/title>/, () => `<title>${escape(meta.title)}</title>`);
  for (const [key, value] of Object.entries({ description: meta.description, "og:title": meta.title, "og:description": meta.description, "og:url": url, "twitter:title": meta.title, "twitter:description": meta.description })) {
    output = output.replace(new RegExp(`(<meta\\s+(?:name|property)="${key}"\\s+content=")[^"]*("\\s*\\/?>)`), (_, before, after) => before + escape(value) + after);
  }
  return output.replace(/(<link rel="canonical" href=")[^"]*("\s*\/?>)/, (_, before, after) => before + escape(url) + after);
}

const noindex = (html) => html
  .replace(/(<meta name="robots" content=")[^"]*(")/, (_, before, after) => `${before}noindex, nofollow${after}`)
  .replace(/\s*<link rel="canonical"[^>]*>/, "");

/** When a page's source last changed, so the sitemap's lastmod means something. */
function lastModified(source) {
  try {
    const stamp = execFileSync("git", ["log", "-1", "--format=%cs", "--", source], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(stamp)) return stamp;
  } catch { /* Shallow clone or no git: fall through to the build date. */ }
  return new Date().toISOString().slice(0, 10);
}

{
  const template = await readFile("dist/index.html", "utf8");
  if (!template.includes(HEAD_SLOT)) throw new Error("index.html lost its <!--route-head--> slot; prerender cannot place per-page head tags.");
  const pages = publicPages();

  for (const { meta, file, url, html, head, article } of pages) {
    let output = withMeta(template, meta, url)
      .replace(HEAD_SLOT, () => head)
      .replace(ROOT, () => `<div id="root">${html}</div>`);
    if (article) output = output.replace(/(<meta property="og:type" content=")[^"]*(")/, (_, before, after) => `${before}article${after}`);
    await mkdir(dirname(`dist/${file}`), { recursive: true });
    await writeFile(`dist/${file}`, output);
  }

  // The workspace shell: the app's script and styles, nothing prerendered.
  await writeFile("dist/app.html", noindex(template.replace(HEAD_SLOT, "").replace(/<title>[^<]*<\/title>/, "<title>Scaly</title>")));

  // The 404 page is static on purpose: with the app's script it would boot the
  // router, which has no such route either, and the message would be replaced.
  const missing = notFoundPage();
  const notFound = noindex(withMeta(template, missing.meta, ""))
    .replace(HEAD_SLOT, "")
    .replace(ROOT, () => `<div id="root">${missing.html}</div>`)
    .replace(/\s*<script type="module"[^>]*src="\/assets\/[^"]*"[^>]*><\/script>/g, "")
    .replace(/\s*<link rel="modulepreload"[^>]*>/g, "");
  await writeFile("dist/404.html", notFound);

  await writeFile(
    "dist/sitemap.xml",
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map(({ url, source, lastmod }) => `  <url><loc>${escape(url)}</loc><lastmod>${lastmod || lastModified(source)}</lastmod></url>`).join("\n")}\n</urlset>\n`,
  );
  // A plain index of the public pages for language-model crawlers, alongside
  // the sitemap that search engines read.
  await writeFile(
    "dist/llms.txt",
    [
      "# Scaly",
      "",
      "> Invoicing for freelancers and small teams. Create invoices by hand or with AI, export PDFs, schedule recurring drafts, and track balances, part payments, and withholding.",
      "",
      "## Pages",
      "",
      ...pages.map(({ meta, url }) => `- [${meta.title}](${url}): ${meta.description}`),
      "",
    ].join("\n"),
  );

  console.log(`Prerendered ${pages.length} public pages, the app shell, the 404 page, the sitemap and llms.txt.`);
}
