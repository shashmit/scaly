import { readFile, writeFile } from "node:fs/promises";
import { publicPages } from "../src/prerender.tsx";

// Render the actual public components without credentials, network calls, or
// an authenticated app. React replaces this markup when the client starts.
const escape = (value) => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
{
  const template = await readFile("dist/index.html", "utf8");
  const pages = publicPages();
  for (const { meta, file, url, html } of pages) {
    let output = template.replace(/<div id="root">[\s\S]*?<\/div>/, () => `<div id="root">${html}</div>`);
    output = output.replace(/<title>[^<]*<\/title>/, () => `<title>${escape(meta.title)}</title>`);
    for (const [key, value] of Object.entries({ description: meta.description, "og:title": meta.title, "og:description": meta.description, "og:url": url, "twitter:title": meta.title, "twitter:description": meta.description })) {
      output = output.replace(new RegExp(`(<meta\\s+(?:name|property)="${key}"\\s+content=")[^"]*("\\s*\\/?>)`), (_, before, after) => before + escape(value) + after);
    }
    output = output.replace(/(<link rel="canonical" href=")[^"]*("\s*\/?>)/, (_, before, after) => before + escape(url) + after);
    await writeFile(`dist/${file}`, output);
  }
  await writeFile("dist/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map(({ url }) => `  <url><loc>${escape(url)}</loc></url>`).join("\n")}\n</urlset>\n`);
  console.log(`Prerendered ${pages.length} public pages and their sitemap.`);
}
