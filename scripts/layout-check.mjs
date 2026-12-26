/**
 * Opens every page of every app at phone, tablet and laptop widths and fails when buttons cover each other,
 * something is wider than the screen, or a page breaks. Pages come from the app list, so a new app or
 * sub page is checked without being added here. Its tabs, menus, cards and forms are opened too.
 *
 *   npm run check:layout                  every page
 *   npm run check:layout -- /travel       only the addresses that start with this
 *   npm run check:layout -- --larger      at the larger display size
 *
 * No real data and no real backend: the rows are invented (`layout-check-rows.mjs`), every request
 * is answered here, and nothing leaves the machine. Needs Playwright with Chromium, installed globally.
 */
import { spawn, execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { rowsFor, rpcRowsFor, USER } from './layout-check-rows.mjs';

const LARGER = process.argv.includes('--larger');
// A port each, so the two sizes can run side by side.
const PORT = LARGER ? 5199 : 5198, BASE = `http://127.0.0.1:${PORT}`, WORKERS = 4;
const only = process.argv.slice(2).find(word => !word.startsWith('--')) ?? '/';
// Touch, except the last two. 320px is the narrowest phone, 820px an upright iPad, 1024px a small one on its side.
const WIDTHS = [402, 320, 820, 1024, 1512];
// What a press can open over the page. Left open, it takes every press after it.
const OPENED = '[role=dialog], [role=listbox], [role=menu], .navigation-panel';
const OUT = join('node_modules', '.cache', LARGER ? 'layout-check-larger' : 'layout-check');

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch {
  try { ({ chromium } = require(join(execSync('npm root -g').toString().trim(), 'playwright'))); } catch {
    console.error('Playwright is not installed: npm install -g playwright && npx playwright install chromium');
    process.exit(2);
  }
}

/** Runs in the page. Two pressable things in one scroller may not cover each other. */
const measure = width => {
  const drawn = e => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }); };
  const seen = e => {
    const r = e.getBoundingClientRect(), box = { l: r.left, r: r.right, t: r.top, b: r.bottom };
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p), q = p.getBoundingClientRect();
      if (s.overflowX !== 'visible') { box.l = Math.max(box.l, q.left); box.r = Math.min(box.r, q.right); }
      if (s.overflowY !== 'visible') { box.t = Math.max(box.t, q.top); box.b = Math.min(box.b, q.bottom); }
    }
    return box;
  };
  // Pinned bars and the open menu lie over the page on purpose, so each is only compared with itself.
  const layer = e => {
    for (let p = e; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.position === 'fixed' || s.position === 'sticky' || p.matches('.navigation-panel')) return p;
      if (p !== e && /auto|scroll/.test(s.overflowY) && p.scrollHeight > p.clientHeight) return p;
    }
    return null;
  };
  const name = e => (e.getAttribute('aria-label') || e.innerText || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 40);
  const all = [...document.querySelectorAll('button,a[href],[role=button],[role=tab],[role=combobox],input,select,textarea,summary')]
    .filter(e => drawn(e) && !e.closest('[data-sonner-toaster]')).map(e => ({ e, box: seen(e), on: layer(e) }));
  const tag = e => `${e.tagName.toLowerCase()}.${String(e.className?.baseVal ?? e.className).split(' ').slice(0, 4).join('.')}`;
  /** What reaches past the right edge of `box`: the innermost one, as the outer ones only follow it. */
  const past = (box, edge) => { const out = [...box.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > edge + 1 && layer(e) === layer(box.firstElementChild ?? box)); return out.length ? `, from ${tag(out.at(-1))}` : ''; };
  const faults = [];
  all.forEach((a, i) => all.slice(i + 1).forEach(b => {
    if (a.on !== b.on || a.e.contains(b.e) || b.e.contains(a.e)) return;
    const w = Math.min(a.box.r, b.box.r) - Math.max(a.box.l, b.box.l), h = Math.min(a.box.b, b.box.b) - Math.max(a.box.t, b.box.t);
    if (w <= 1.5 || h <= 1.5) return;
    // Meant to be there: the clear button in a search box, and a small button wholly on a card that is
    // itself pressable, such as a poster's menu. Not on a row: there it lies on the row's own words.
    const [small] = [a.box, b.box].map(box => (box.r - box.l) * (box.b - box.t)).sort((x, y) => x - y);
    const field = [a, b].find(x => x.e.matches('input'));
    if (field && w * h > small * 0.98 && w * h < 0.98 * (field.box.r - field.box.l) * (field.box.b - field.box.t)) return;
    // By its full size: a card half scrolled out of view is still a card.
    const [, under] = [a, b].map(x => x.e.getBoundingClientRect()).sort((x, y) => x.width * x.height - y.width * y.height);
    if (w * h > small * 0.98 && small < under.width * under.height / 4 && under.height > 2 * h) return;
    faults.push(`"${name(a.e)}" and "${name(b.e)}" overlap by ${Math.round(w)}x${Math.round(h)}px`);
  }));
  // A frame or a card that hides what sticks out keeps the page narrow, so a button cut off by one is looked for by itself.
  for (const { e, box } of all) {
    const r = e.getBoundingClientRect(), cut = Math.round(Math.max(r.right - Math.min(box.r, width), Math.max(box.l, 0) - r.left));
    if (cut > 1 && box.b - box.t > 1 && !e.closest('[class*=overflow-x-auto], [data-scroll-x]')) faults.push(`"${name(e)}" (${tag(e)}) is cut off by ${cut}px at the side`);
  }
  const wide = document.scrollingElement.scrollWidth - width;
  if (wide > 1) faults.push(`the page is ${wide}px wider than the screen${past(document.body, width)}`);
  // The page scrolls inside `main`, and a sheet inside itself: a box made to scroll up and down also hides
  // what is too wide for it. One that is meant to go sideways says so with `overflow-x-auto` or `data-scroll-x`.
  for (const e of document.querySelectorAll('main, main *, [role=dialog], [role=dialog] *')) {
    const over = e.scrollWidth - e.clientWidth;
    if (over > 1 && e.clientWidth && /auto|scroll/.test(getComputedStyle(e).overflowX) && drawn(e) && !e.matches('[class*=overflow-x-auto], [data-scroll-x], textarea, input'))
      faults.push(`"${name(e)}" (${tag(e)}) scrolls sideways by ${over}px${past(e, e.getBoundingClientRect().left + e.clientWidth)}`);
  }
  return faults;
};

const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const expires = Math.floor(Date.now() / 1000) + 86400;
const user = { id: USER, aud: 'authenticated', role: 'authenticated', email: 'owner@example.com', app_metadata: {}, user_metadata: {}, factors: [], created_at: '2026-01-01T00:00:00Z' };
const session = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER, exp: expires, aal: 'aal2', amr: [], role: 'authenticated', aud: 'authenticated', session_id: 'x' })}.c2ln`, refresh_token: 'x', token_type: 'bearer', expires_in: 86400, expires_at: expires, user };
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };

/** Stands in for Supabase, signed in as an owner. Refuses every write. */
const answer = route => {
  const request = route.request(), url = new URL(request.url()), method = request.method(), table = url.pathname.split('/').pop();
  const send = (status, json, headers) => route.fulfill({ status, headers: { ...CORS, ...headers }, json });
  if (!url.hostname.endsWith('.supabase.co')) return route.abort();
  if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: CORS });
  if (url.pathname.startsWith('/auth/')) return send(200, table === 'user' ? user : session);
  if (table === 'is_admin') return send(200, true);
  // Read-only functions with invented answers; they are called with POST.
  if (url.pathname.includes('/rpc/') && rpcRowsFor(table)) return send(200, rpcRowsFor(table));
  if (method !== 'GET' && method !== 'HEAD') return send(403, { message: 'The layout check saves nothing.' });
  if (!url.pathname.startsWith('/rest/') || url.pathname.includes('/rpc/')) return send(404, { code: 'PGRST202', message: 'Not in the layout check.' });
  if (table === 'watchlist_tv_library') return send(404, { code: 'PGRST205', message: `Could not find the table 'public.${table}' in the schema cache` });
  let rows = rowsFor(table);
  for (const [key, value] of url.searchParams) if (value.startsWith('eq.') && rows[0] && key in rows[0]) rows = rows.filter(row => String(row[key]) === value.slice(3));
  const total = rows.length, from = Number(url.searchParams.get('offset') ?? 0);
  rows = rows.slice(from, from + Number(url.searchParams.get('limit') ?? 1e4));
  const single = (request.headers().accept ?? '').includes('object');
  return send(200, single ? rows[0] ?? null : rows, { 'content-range': `${rows.length ? `${from}-${from + rows.length - 1}` : '*'}/${total}` });
};

async function check(browser, path, width) {
  const context = await browser.newContext({ viewport: { width, height: 874 }, hasTouch: width < 1000, isMobile: width < 640, reducedMotion: 'reduce', serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
  await context.addInitScript(([value, larger]) => {
    if (larger) localStorage.setItem('display-mode', 'larger');
    sessionStorage.setItem('opening-sequence-seen', 'true');
    localStorage.setItem('sb-layoutcheck-auth-token', value);
  }, [JSON.stringify(session), LARGER]);
  const page = await context.newPage(), found = new Map();
  let opened = 0, cut = false;
  const missed = [];
  const note = (fault, at) => { if (!found.has(fault)) found.set(fault, at); };
  page.on('pageerror', error => note(`the page threw: ${error.message.slice(0, 140)}`, 'page'));
  await page.route(url => url.hostname !== '127.0.0.1', answer);
  const look = async at => { (await page.evaluate(measure, width)).forEach(fault => note(fault, at)); };
  const open = async () => {
    await page.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('main', { timeout: 30000 });
    await page.waitForFunction(() => !document.querySelector('main .animate-pulse') && !/(^|\n)\s*Loading\b[^\n]*…/.test(document.body.innerText), null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(500);
  };
  try {
    await open();
    const tall = await page.evaluate(() => Math.max(874, ...[...document.querySelectorAll('main, main *')].map(e => e.scrollHeight)));
    await page.setViewportSize({ width, height: Math.min(6000, tall + 260) });
    await page.waitForTimeout(400);
    await look('page');
    if (await page.getByText('Something went wrong').count()) note('the page shows an error', 'page');
    await page.screenshot({ path: join(OUT, `${width}${path.replace(/\W/g, '_')}.png`) });
    if (width === 402) {
      await page.setViewportSize({ width, height: 1500 });
      // The top bar and Finance's round Add button are the same on every page of an app, so once each is enough.
      const controls = `main button, main [role=button], main summary, main .item-card${path.lastIndexOf('/') === 0 ? ', header button, [aria-label=Add]' : ''}`;
      const tried = new Set(), until = Date.now() + 240000;
      for (let i = 0; ; i++) {
        const control = (await page.$$(controls))[i];
        if (!control) break;
        if (Date.now() > until) { cut = true; break; }
        const [label, kind] = await control.evaluate(e => e.checkVisibility() && !e.disabled && !e.closest('[inert]') && e.ariaDisabled !== 'true'
          ? [(e.getAttribute('aria-label') || e.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 34), e.tagName + String(e.className).slice(0, 70)] : ['', '']).catch(() => ['', '']);
        // One of each kind: twelve posters open the same sheet.
        const key = kind.includes('item-card') ? kind : kind + label.slice(0, 8);
        // The display size would stay switched for everything after it.
        if (!label || tried.has(key) || /^display size/i.test(label)) continue;
        tried.add(key);
        if (!await control.click({ timeout: 1500 }).then(() => true, () => false)) { missed.push(label); continue; }
        await page.waitForTimeout(350);
        await look(`after "${label}"`).catch(() => {});
        if (await page.locator(OPENED).filter({ visible: true }).count()) {
          opened++;
          await page.keyboard.press('Escape');
          await page.waitForTimeout(250);
          if (await page.locator(OPENED).filter({ visible: true }).count()) await open();
        }
        if (new URL(page.url()).pathname !== path) await open();
      }
    }
  } catch (error) { note(`could not be checked: ${error.message.split('\n')[0]}`, 'page'); }
  await context.close();
  return { path, width, opened, cut, missed, found };
}

mkdirSync(OUT, { recursive: true });
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
  stdio: 'ignore', env: { ...process.env, VITE_SUPABASE_URL: 'https://layoutcheck.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'layout-check' },
});
let failed = 0, short = 0;
try {
  for (let i = 0; ; i++) {
    if (await fetch(BASE).then(r => r.ok, () => false)) break;
    if (i > 60 || server.exitCode !== null) throw new Error(`Vite did not start on port ${PORT}.`);
    await new Promise(done => setTimeout(done, 500));
  }
  const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  const lister = await browser.newPage();
  await lister.route(url => url.hostname !== '127.0.0.1', route => route.abort());
  await lister.goto(BASE, { waitUntil: 'domcontentloaded' });
  const pages = await lister.evaluate(async () => {
    const [apps, finance, income] = await Promise.all(['/src/apps/useActiveApp.ts', '/src/features/finance/surfaces.ts', '/src/features/finance/next/income/paths.ts'].map(file => import(/* @vite-ignore */ file)));
    return [
      ...apps.ALL_APP_MANIFESTS.flatMap(app => [app.basePath, ...(app.subRoutes ?? []).map(sub => sub.path)]),
      ...finance.SURFACES.flatMap(surface => surface.tabs.map(finance.pathForTab)),
      ...income.INCOME_SUBTABS.map(tab => income.pathForIncome(tab.key)), income.pathForIncome('breakdown'),
      '/auth',
    ];
  });
  await lister.close();
  const jobs = WIDTHS.flatMap(width => [...new Set(pages)].filter(path => path.startsWith(only)).map(path => [path, width]));
  if (!jobs.length) throw new Error(`No page starts with ${only}. Try -- /travel.`);
  console.log(`Checking ${jobs.length / WIDTHS.length} pages at ${WIDTHS.join(', ')}px${LARGER ? ', larger display' : ''}.`);
  await Promise.all(Array.from({ length: WORKERS }, async () => {
    for (let job; (job = jobs.shift());) {
      const { path, width, opened, cut, missed, found } = await check(browser, ...job);
      failed += found.size;
      if (cut) short++;
      console.log(`${found.size ? 'FAIL' : 'ok  '} ${width}px ${path}${opened ? ` (${opened} opened)` : ''}${cut ? ' (long page: not every control was tried)' : ''}`);
      for (const [fault, at] of found) console.log(`       ${at}: ${fault}`);
      if (missed.length) console.log(`       could not press: ${missed.join(', ')}`);
    }
  }));
  await browser.close();
  if (short) console.log(`\n${short} long pages were not tried to the end.`);
} finally { server.kill(); }
console.log(failed ? `\n${failed} to fix. Pictures are in ${OUT}.` : '\nNothing that was opened overlaps or is wider than the screen.');
process.exit(failed ? 1 : 0);
