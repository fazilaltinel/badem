import { defineConfig, type Plugin } from "vite";
import { readFileSync, writeFileSync } from "node:fs";

/**
 * For search engines and link previews. The site lives at https://badem.city (SITE_URL at build time
 * overrides it, for a preview deploy say): the pages carry their canonical address and full links to the
 * preview image, and robots.txt and sitemap.xml are written. Each city also gets a page of its
 * own (/istanbul, /ankara) with its own title and description, the same app underneath.
 */
const CITY_PAGES = [
  {
    id: "istanbul",
    title: "Badem İstanbul'da",
    description: "Gerçek verilerden yapılmış İstanbul'da kedi Badem'le sokak sokak gez, oyna, fotoğraf çek.",
  },
  {
    id: "ankara",
    title: "Badem Ankara'da",
    description: "Gerçek verilerden yapılmış Ankara'da kedi Badem'le sokak sokak gez, oyna, fotoğraf çek.",
  },
];

function seo(): Plugin {
  const site = (process.env.SITE_URL ?? "https://badem.city").replace(/\/$/, "");
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const marker = /<!-- %SITE_TAGS%[^>]*-->/;
  const tags = (path: string) => site
    ? `<link rel="canonical" href="${site}${path}" />\n    <meta property="og:url" content="${site}${path}" />`
    : "";
  let outDir = "dist";
  return {
    name: "badem-seo",
    apply: "build",
    configResolved(c) { outDir = c.build.outDir; },
    transformIndexHtml(html) {
      // (the preview image and the structured data need a full address where one is known)
      const full = site ? html.replace(/"\/brand\/og\.jpg"/g, `"${site}/brand/og.jpg"`) : html;
      return full.replace(marker, tags("/"));
    },
    closeBundle() {
      const index = readFileSync(`${outDir}/index.html`, "utf8");
      for (const c of CITY_PAGES) {
        const page = index
          .replace(/<title>[^<]*<\/title>/, `<title>${esc(c.title)}</title>`)
          .replace(/(<meta name="description" content=")[^"]*/, `$1${esc(c.description)}`)
          .replace(/(<meta property="og:title" content=")[^"]*/, `$1${esc(c.title)}`)
          .replace(/(<meta property="og:description" content=")[^"]*/, `$1${esc(c.description)}`)
          .replace(/<link rel="canonical" href="[^"]*" \/>/, site ? `<link rel="canonical" href="${site}/${c.id}" />` : "")
          .replace(/(<meta property="og:url" content=")[^"]*/, `$1${site}/${c.id}`)
          // the city's first files download alongside the code instead of after it
          .replace("\n  </head>", `\n${["index.json", "terrain.bin"].map((f) => `    <link rel="preload" href="/data/${c.id}/${f}" as="fetch" crossorigin />\n`).join("")}  </head>`);
        // (as istanbul.html: Cloudflare Pages serves it at /istanbul, with no redirect to /istanbul/)
        writeFileSync(`${outDir}/${c.id}.html`, page);
      }
      if (site) {
        writeFileSync(`${outDir}/robots.txt`, `User-agent: *\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n`);
        const urls = ["/", ...CITY_PAGES.map((c) => `/${c.id}`)];
        writeFileSync(`${outDir}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${site}${u}</loc></url>`).join("\n")}\n</urlset>\n`);
      } else {
        writeFileSync(`${outDir}/robots.txt`, "User-agent: *\nAllow: /\n");
      }
    },
  };
}

export default defineConfig({
  // Safari 15 (iOS 15, the first with WebGL 2) and up: newer syntax, three.js's class static blocks among it,
  // is rewritten for them
  build: { target: ["es2022", "safari15", "chrome100", "firefox100", "edge100"], chunkSizeWarningLimit: 1500 },
  plugins: [seo()],
});
