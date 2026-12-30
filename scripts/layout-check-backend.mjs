import { rowsFor, rpcRowsFor, USER } from './layout-check-rows.mjs';

const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const expires = Math.floor(Date.now() / 1000) + 86400;
const user = { id: USER, aud: 'authenticated', role: 'authenticated', email: 'owner@example.com', app_metadata: {}, user_metadata: {}, factors: [], created_at: '2026-01-01T00:00:00Z' };
export const session = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER, exp: expires, aal: 'aal2', amr: [], role: 'authenticated', aud: 'authenticated', session_id: 'x' })}.c2ln`, refresh_token: 'x', token_type: 'bearer', expires_in: 86400, expires_at: expires, user };
const headersFor = origin => ({ 'access-control-allow-origin': origin, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' });

/** Stands in for Supabase, signed in as an owner. Refuses every write. */
export const answer = (route, origin, { calendar = 403, snapshot, shows, presets } = {}) => {
  const CORS = headersFor(origin);
  const request = route.request(), url = new URL(request.url()), method = request.method(), table = url.pathname.split('/').pop();
  const send = (status, json, headers) => route.fulfill({ status, headers: { ...CORS, ...headers }, json });
  if (url.origin !== 'https://layoutcheck.supabase.co') return route.abort();
  if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: CORS });
  if (url.pathname.startsWith('/auth/')) return send(200, table === 'user' ? user : session);
  if (method === 'POST' && url.pathname === '/storage/v1/object/list/calendar-feeds') {
    return send(calendar, calendar === 200 ? [] : { message: 'Listing refused.' });
  }
  if (snapshot && method === 'GET' && url.pathname === '/rest/v1/rpc/finance_transaction_snapshot') return send(200, snapshot);
  if (table === 'is_admin') return send(200, true);
  // Read-only functions with invented answers; they are called with POST.
  if (url.pathname.includes('/rpc/') && rpcRowsFor(table)) return send(200, rpcRowsFor(table));
  if (method !== 'GET' && method !== 'HEAD') return send(403, { message: 'The layout check saves nothing.' });
  if (!url.pathname.startsWith('/rest/') || url.pathname.includes('/rpc/')) return send(404, { code: 'PGRST202', message: 'Not in the layout check.' });
  if (!shows && table === 'watchlist_tv_library') return send(404, { code: 'PGRST205', message: `Could not find the table 'public.${table}' in the schema cache` });
  let rows = table === 'watchlist_tv_library' ? shows : table === 'finance_budget_presets' && presets ? presets : rowsFor(table);
  for (const [key, value] of url.searchParams) if (value.startsWith('eq.') && rows[0] && key in rows[0]) rows = rows.filter(row => String(row[key]) === value.slice(3));
  const total = rows.length, from = Number(url.searchParams.get('offset') ?? 0);
  rows = rows.slice(from, from + Number(url.searchParams.get('limit') ?? 1e4));
  const single = (request.headers().accept ?? '').includes('object');
  return send(200, single ? rows[0] ?? null : rows, { 'content-range': `${rows.length ? `${from}-${from + rows.length - 1}` : '*'}/${total}` });
};
