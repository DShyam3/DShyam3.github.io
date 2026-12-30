/**
 * Finance to Library, with a successful calendar list and with a denied one.
 * Run against a local fixture build only. See performance/dev-loading-baseline.md.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { setTimeout as wait } from 'node:timers/promises';
import { preview } from 'vite';
import { answer, session } from './layout-check-backend.mjs';
import { rowsFor } from './layout-check-rows.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const rounds = Number(process.argv[2] ?? 10);
assert(Number.isSafeInteger(rounds) && rounds > 0, 'Expected a positive number of rounds');
const origin = 'http://127.0.0.1:5321';
const library = '/watchlist/library?shelf=to-watch';
const fields = 'id name merchant provider_category category amount date is_reviewed account_id bank_account_id goal_id notes tags is_recurring'.split(' ');
const rows = rowsFor('finance_transactions').map(row => fields.map(key => row[key]));
const snapshot = { profile_id: rowsFor('finance_profiles')[0].id, count: rows.length, rows };
const presets = [{ id: 'demo', preset_type: 'categories', name: 'Housing', is_default: true, group_type: 'needs' }];
const shows = rowsFor('tv_shows').map(({ tv_show_seasons, ...show }) => ({
  ...show,
  packed_seasons: tv_show_seasons.map(({ id, season_number, release_date, watched, tv_show_episodes: episodes }) => [
    id, season_number, release_date, watched, episodes.length,
    ...['id', 'episode_number', 'watched', 'watched_at', 'runtime', 'release_date'].map(key => episodes.map(e => e[key])),
  ]),
}));

function observe(value) {
  localStorage.setItem('sb-layoutcheck-auth-token', value);
  sessionStorage.setItem('opening-sequence-seen', 'true');
  window.reads = [];
  const raw = window.fetch;
  window.fetch = async (input, init) => {
    const url = new URL(input.url ?? input, location.href);
    const name = url.pathname.split('/').pop();
    if (!['calendar-feeds', 'watchlist_tv_library', 'tv_shows', 'movies', 'favourites', 'visited_countries', 'inventory_items'].includes(name)) {
      return raw(input, init);
    }
    const read = { name, at: Math.round(performance.now()), offset: Number(url.searchParams.get('offset')) };
    window.reads.push(read);
    const response = await raw(input, init);
    read.status = response.status;
    read.end = Math.round(performance.now());
    return response;
  };
}

async function trial(browser, delay, pause, calendar) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  try {
    await context.addInitScript(observe, JSON.stringify(session));
    const errors = [];
    await context.route(url => url.origin !== origin, async route => {
      const request = route.request(), path = new URL(request.url()).pathname;
      if (delay && request.method() === 'GET' && path.startsWith('/rest/v1/')) await wait(delay);
      await answer(route, origin, { calendar, snapshot, shows, presets });
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.name));
    const ready = text => page.evaluate(async text => {
      while (!document.querySelector('main')?.innerText.includes(text)) {
        if (performance.now() > 20000) throw Error('Missing fixture content: ' + text);
        await new Promise(requestAnimationFrame);
      }
      return Math.round(performance.now());
    }, text);
    const navigate = path => page.evaluate(path => {
      const at = Math.round(performance.now());
      history.pushState({ idx: 1 }, '', path);
      dispatchEvent(new PopStateEvent('popstate'));
      return at;
    }, path);

    const direct = pause === null;
    await page.goto(origin + (direct ? library : '/finance'), { waitUntil: 'domcontentloaded' });
    const first = direct ? null : await ready('Owed on cards');
    if (pause) await wait(pause);
    const at = direct ? 0 : await navigate(library);
    const switchMs = await ready('Example Title') - at;
    await wait(320);
    await navigate('/finance');
    await ready('Owed on cards');
    const reAt = await navigate(library);
    const reMs = await ready('Example Title') - reAt;
    await wait(250);
    const { reads, hidden } = await page.evaluate(() => ({ reads: window.reads, hidden: document.hidden }));
    assert.deepEqual(errors, []);
    assert(!hidden);
    const matching = name => reads.filter(row => row.name === name);
    assert.deepEqual(matching('watchlist_tv_library').map(row => row.status), [200]);
    assert.equal(matching('tv_shows').length, 0);
    assert.deepEqual(matching('movies').map(row => row.offset).sort((a, b) => a - b), [0, 1000]);
    assert.equal(matching('favourites').length, 1);
    if (pause) assert.equal(matching('calendar-feeds').find(row => row.at < at)?.status, calendar);
    console.log(JSON.stringify({ calendar, delay, pause, first, at, switchMs, reMs, reads }));
  } finally {
    await context.close();
  }
}

const server = await preview({ preview: { host: '127.0.0.1', port: 5321, strictPort: true }, logLevel: 'error' });
try {
  const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL, args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  try {
    for (let i = 0; i < rounds; i++) for (const delay of [0, 80]) {
      await trial(browser, delay, null, 200);
      for (const pause of [0, 6000]) await Promise.all([200, 403].map(status => trial(browser, delay, pause, status)));
    }
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
