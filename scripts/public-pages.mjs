/**
 * After a build: gives each public page its own file, so GitHub Pages answers its address as found, with the
 * page's own title and preview for whoever reads the HTML without running it (a chat app, a search engine).
 * Also writes the site map. Both come from the app list. Every other address still gets 404.html, which opens
 * the app all the same.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createServer } from 'vite';

const DIST = 'dist';
const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { PUBLIC_ROUTE_META, canonicalUrlFor } = await vite.ssrLoadModule('/src/config/route-meta.ts');
await vite.close();

const index = readFileSync(join(DIST, 'index.html'), 'utf8');
const escape = value => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The index with the page's own words. Stops the build if index.html no longer has one of the places. */
function pageFor({ path, title, description }) {
  const url = canonicalUrlFor(path);
  let html = index;
  for (const [place, value] of [
    [/(<title>)[^<]*(<\/title>)/, title],
    [/(<meta name="description" content=")[^"]*(")/, description],
    [/(<link rel="canonical" href=")[^"]*(")/, url],
    [/(<meta property="og:title" content=")[^"]*(")/, title],
    [/(<meta property="og:description" content=")[^"]*(")/, description],
    [/(<meta property="og:url" content=")[^"]*(")/, url],
  ]) {
    if (!place.test(html)) throw new Error(`index.html has nothing that matches ${place}`);
    html = html.replace(place, (_, before, after) => before + escape(value) + after);
  }
  return html;
}

const write = (file, text) => {
  mkdirSync(dirname(join(DIST, file)), { recursive: true });
  writeFileSync(join(DIST, file), text);
};

for (const page of PUBLIC_ROUTE_META) {
  if (page.path === '/') continue;
  const html = pageFor(page);
  write(`${page.path}.html`, html);
  // A page with pages under it is a folder too, and /watchlist/ asks for the folder's index.
  if (PUBLIC_ROUTE_META.some(other => other.path.startsWith(`${page.path}/`))) write(`${page.path}/index.html`, html);
}
copyFileSync(join(DIST, 'index.html'), join(DIST, '404.html'));
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${PUBLIC_ROUTE_META.map(({ path }) => `  <url><loc>${escape(canonicalUrlFor(path))}</loc></url>`).join('\n')}
</urlset>
`);
console.log(`${PUBLIC_ROUTE_META.length} public pages and the site map written.`);
