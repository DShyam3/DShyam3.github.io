/**
 * After a build: gives each public page its own file, so GitHub Pages answers its address as found, with the
 * page's own title and preview for whoever reads the HTML without running it (a chat app, a search engine).
 * Also writes the site map. Both come from the app list, and from the pieces of Thoughts a visitor can read on the
 * day of the build. Every other address still gets 404.html, which opens the app all the same.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createServer, loadEnv } from 'vite';

const DIST = 'dist';
const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { PUBLIC_ROUTE_META, canonicalUrlFor } = await vite.ssrLoadModule('/src/config/route-meta.ts');
const { londonToday, piecePages } = await vite.ssrLoadModule('/src/features/thoughts/piece.ts');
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

/** The published pieces, read as a visitor reads them. A build without them is still a good build: 404.html opens them. */
async function pieces() {
  const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = loadEnv('production', process.cwd());
  try {
    if (!url || !key) throw new Error('no database address set');
    const query = new URLSearchParams({ select: 'slug,title,excerpt', published_on: `lte.${londonToday()}`, order: 'slug' });
    const answer = await fetch(`${url}/rest/v1/thoughts?${query}`, { headers: { apikey: key }, signal: AbortSignal.timeout(10_000) });
    if (!answer.ok) throw new Error(`the database answered ${answer.status}`);
    return piecePages(await answer.json(), PUBLIC_ROUTE_META.find(page => page.path === '/thoughts').description);
  } catch (error) {
    console.warn(`Pieces of Thoughts keep the general title this time: ${error.message}`);
    return [];
  }
}
const pages = [...PUBLIC_ROUTE_META, ...await pieces()];

const write = (file, text) => {
  mkdirSync(dirname(join(DIST, file)), { recursive: true });
  writeFileSync(join(DIST, file), text);
};

for (const page of pages) {
  if (page.path === '/') continue;
  const html = pageFor(page);
  write(`${page.path}.html`, html);
  // A page with pages under it is a folder too, and /watchlist/ asks for the folder's index.
  if (pages.some(other => other.path.startsWith(`${page.path}/`))) write(`${page.path}/index.html`, html);
}
copyFileSync(join(DIST, 'index.html'), join(DIST, '404.html'));
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(({ path }) => `  <url><loc>${escape(canonicalUrlFor(path))}</loc></url>`).join('\n')}
</urlset>
`);
console.log(`${pages.length} public pages and the site map written.`);
