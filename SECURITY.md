# Security posture

This site is a static React SPA hosted on GitHub Pages (`dshyam3.github.io`).
GitHub Pages does not allow custom HTTP response headers, so anything normally
delivered as a header has to be either declared in the document or accepted as
out of our control. This file records both, so scanner reports can be triaged
quickly.

## Implemented

| Control | Where | Notes |
| --- | --- | --- |
| Content-Security-Policy | `<meta http-equiv>` injected at build time by the `inject-csp-meta` plugin in `vite.config.ts` | Build-only, because the dev server needs inline scripts and `eval` for the react-refresh preamble and HMR. Supabase origins are read from `VITE_SUPABASE_URL`. |
| Referrer-Policy | `<meta name="referrer" content="strict-origin-when-cross-origin">` in `index.html` | Equivalent to the header for this document. |
| Clickjacking defence | `src/lib/frame-guard.ts`, called from `src/main.tsx` | `X-Frame-Options` needs a header, and CSP `frame-ancestors` is ignored in a `<meta>` policy. The script breaks the page out of any cross-origin frame. |
| HTTPS enforcement | GitHub Pages sends `Strict-Transport-Security: max-age=31556952`, and `github.io` is on the browser HSTS preload list | `includeSubDomains`/`preload` on our own response are not settable, but preload coverage already applies to the domain. |

### Changing the CSP

Edit the `policy` array in `vite.config.ts`. Any new third-party host (analytics,
API, font provider) must be added to the matching directive or the browser will
block it. Verify with `npm run build && npm run preview` and check the console
for `Content Security Policy` violations before deploying.

Current allowances worth knowing about:

- `script-src` allows only `'self'` and `https://cloud.umami.is` (analytics).
- `connect-src` allows Supabase (HTTPS + WSS), the Umami ingest endpoints,
  Google Books, Open Library, `www.gov.uk` (bank holidays) and
  `nominatim.openstreetmap.org` (Travel stop search for stations, ports and
  bus stops) and `vector.openstreetmap.org` (local place, street and building names, house numbers and coastline in Travel). Not TMDB: the browser reaches it only through the `tmdb-proxy`
  edge function.
- `style-src` includes `'unsafe-inline'`: React inline style attributes require it.
- `style-src` and `font-src` allow no third-party host. Doto and Space Mono are
  bundled from `@fontsource` (`src/theme/fonts.ts`), so a visit sends no request
  to Google Fonts.
- `frame-src` allows only `https://www.youtube-nocookie.com`, for Watchlist
  trailers. The iframe is mounted only after the trailer button is pressed,
  its video id is checked against `^[A-Za-z0-9_-]{6,20}$` in the browser and
  by a database constraint, and it is sandboxed (`TrailerButton.tsx`).
  Pressing the button sends the visitor's IP and this site's origin (as
  Referer) to Google, and the player may then write to its own storage.
- `img-src https:` is deliberately broad — book covers, posters and flags come
  from user-supplied URLs stored in the database.

## Not fixable on GitHub Pages

These appear in scanner output and cannot be resolved without moving the site
behind a CDN/proxy (e.g. a custom domain on Cloudflare, where Transform Rules
can add response headers):

- `X-Frame-Options` — mitigated by the frame guard above.
- `X-Content-Type-Options: nosniff` — no `<meta>` equivalent exists.
- `Permissions-Policy` — header only.
- `Cache-Control` — GitHub Pages sends `max-age=600` for all assets.
- `Access-Control-Allow-Origin: *` — GitHub Pages sets this on every static
  asset. Everything served here is public, so there is no data exposure; the
  private data lives behind Supabase, where CORS and Row Level Security are
  configured separately.
- `Server: GitHub.com` — set by the host.
- COOP / COEP / CORP — header only, and not needed for this site (no cross-origin
  isolation requirements, no `SharedArrayBuffer`).

## Reviewed, no action taken

- **Supabase anon key in the client bundle.** Expected: it is the publishable
  key. Access control depends entirely on Row Level Security policies in
  `supabase/migrations`.
- **`dangerouslySetInnerHTML`.** None in application code. It had one use, in
  `src/components/ui/chart.tsx`, which built a CSS variable block from a
  developer-defined chart config, so no user input reached it. The file was
  deleted in `cede7d3a`. Scanner counts of more occurrences came from the
  minified vendor bundle (React internals).
- **Subresource Integrity on the Umami script.** `cloud.umami.is/script.js` is a
  rolling URL with no versioned filename, so an `integrity` hash would break the
  site on the vendor's next release. Self-hosting the script is the way to get
  SRI here if the trade-off is ever worth it.

## What the external scanner cannot see

The public scan only reads response headers and the served HTML. The real
attack surface of this site is Supabase, and it was audited separately
(2026-09-04):

- **RLS**: enabled on all 83 public tables (hosted, 2026-12-21; the public schema
  also holds three views, all `security_invoker`). Every `finance_*` table, including
  `finance_truelayer_connection` (live bank tokens), is `is_admin()`-only at the
  policy layer. Since `20261024150000` (applied to hosted 2026-10-24), that table
  has no `authenticated` grant either, so only `service_role` (the `truelayer-sync`
  function) reaches it.
  Content tables are anonymous-read, `is_admin()`-write. Policies ask it as
  `(SELECT public.is_admin())`, which runs once per statement rather than once
  per row and returns the same answer (migrations `20261024120000` for public
  tables and `20261024130000` for storage, applied to hosted 2026-10-24).
  `src/integrations/supabase/rls-admin-check.test.ts` replays every migration
  and fails on any policy, public or storage, that calls it bare.
- **Edge functions**: browser calls to `truelayer-sync`, `trading212-sync`,
  `merchant-logo-cache` and `watchlist-cron-sync` verify the JWT and then call
  `public.is_admin()` through the caller's own token
  (`_shared/require-admin.ts`), so a function and an RLS policy cannot
  disagree about who is an administrator; `truelayer-sync`,
  `merchant-logo-cache` and `watchlist-cron-sync` also accept the service role, for their
  Vault-authenticated scheduled runs. `tmdb-proxy` is deliberately public but
  restricted to an endpoint allowlist so it cannot be used as a generic TMDB
  proxy. All use an origin allowlist for CORS. Two changes are live on
  hosted as of 2026-10-25: `tmdb-proxy` keys its rate limit with a `tmdb-proxy:`
  prefix, and `truelayer-sync` and `watchlist-cron-sync` refuse a service-role
  request when the key is missing (`_shared/service-role.ts`). A real
  authenticated run of the two syncs on this code is not yet checked.
- **Trading 212** (`trading212-sync`): the key and its secret are Edge Function
  secrets and should be made view-only, so a leak could show holdings but not
  trade. The function calls three fixed addresses on `live.trading212.com`,
  answers only the administrator, stores nothing, and returns names, tickers,
  shares, cost, worth and cash, never the account number
  (`_shared/trading212.ts`).
- **Rate limits**: every function that spends a third-party call limits it
  server-side in the service-role-only `rate_limits` table -- `tmdb-proxy`
  per visitor, the admin-triggered syncs by a cooldown between runs
  (`_shared/cooldown.ts`), `merchant-logo-cache` per five minutes. Scheduled
  runs are exempt; a refused call answers 429 with `retry_after`. See
  README.md, *Spam protection on the edge functions*.
  The visitor is the address in `cf-connecting-ip`, which Cloudflare sets; a
  probe that sent its own was refused with 403 (2026-10-25). An IPv6 visitor is
  limited per /64, since a client can hold the whole block
  (`_shared/client-address.ts`). Until 2026-10-25 the key was the last
  `X-Forwarded-For` entry, a Supabase gateway node: three probes from one machine
  split across three keys. Live after `tmdb-proxy` v13: three probes, one key,
  three hits (IPv4 only; the IPv6 grouping is unit-tested, not probed). A request
  with no usable address shares one `tmdb-proxy:unknown` key.
- **Cross-profile keys**: `finance_debt_observations` names its debt by
  `(profile_id, debt_id)`, a composite foreign key onto
  `finance_debts (profile_id, id)` (`20261025090000`, applied to hosted
  2026-10-25). An observation can no longer name another profile's debt or a
  shared default one; before, the key was on `debt_id` alone. The app saves a
  profile's own copy of a default debt before it writes a reading, so nothing it
  does depends on the old behaviour.
- **TrueLayer OAuth (deploy migration and function together)**: the callback
  state is generated with 256 bits of server-side randomness, stored only as a
  SHA-256 hash with a ten-minute expiry, and bound to the exact redirect URI
  and finance profile. The browser checks its own copy first (kept in
  `localStorage`, since a bank's app returns to a new tab); the
  function atomically consumes the matching state before exchanging a code.
- **Outbound fetches (SSRF)**: two functions, `links-check` and
  `links-metadata`, request a host that data rather than code chooses; they
  are covered in the next two bullets, and share one redirect loop
  (`_shared/public-fetch.ts`) and one set of address rules
  (`_shared/public-address.ts`).
  `merchant-logo-cache` talks only to hosts fixed in code:
  `cdn.brandfetch.io`, then for a brand it lacks `itunes.apple.com` with its
  image host `is*-ssl.mzstatic.com`, and `t3.gstatic.com`, Google's site-icon
  cache. The icon address Apple's search returns is checked against the same
  list before it is fetched. No URL, host or path is ever read from the request
  body, so it cannot be steered. A brand's own site is never fetched: its
  domain, stated in our source, is handed to those services. A redirect is
  never followed on trust: at most 3, each re-checked against the same list
  and refused if it is not `https`. What gets stored is decided by magic bytes, not by
  the remote host's `Content-Type`, capped at 256 KB, and SVG is refused:
  served from our own storage origin it could execute script if opened
  directly.
- **The daily link check (`links-check`)** requests every URL in `links`, a
  table only the owner can write; nothing in the request body names a URL.
  Every URL, and every redirect it leads to (at most 5, never followed on
  trust), must pass `_shared/public-address.ts` before it is requested: http or
  https only, no credentials in the URL, no `localhost` or single-label name,
  and every A and AAAA address the name resolves to on the public internet
  (private, loopback, link-local and metadata, carrier-grade NAT, multicast,
  documentation and reserved ranges are refused, including IPv4 written in hex
  or octal and IPv4 inside IPv6). Only the status is read: the body is
  cancelled unread. Results go to `link_checks`, which only the owner can
  read (no anon grant; RLS `is_admin()` for authenticated), so a visitor
  cannot use the check to probe anything. Accepted risk: `fetch` resolves the
  name again, so a host that answers DNS differently a moment later
  (rebinding) is not caught, and a redirect hop's host is chosen by whichever
  site the owner linked to, not by the owner. The runtime has no way to pin
  the address. What bounds it: the function sends no credentials and no body,
  reads no response body, and keeps only the status code where only the owner
  can see it.
- **Reading a pasted link (`links-metadata`)** takes a URL from the request
  body, so the owner alone may call it: no Authorization header is a 401, and
  `requireAdmin` refuses anyone else. The URL, at most 2,048 characters, and
  every redirect it leads to pass the same rules as the daily check. It sends
  one GET with no credentials and no cookies, refuses a response that declares
  any type but `text/html` or `application/xhtml+xml` (one that declares none
  is read), stops at the end of `<head>` or after 512 KiB, and stops waiting
  on the network after 8 seconds. The head is parsed in one forward pass with
  every value capped, so a hostile page cannot make the parse itself run on
  (tested against 512 KiB of unclosed comments, scripts and tags). What comes
  back is two cleaned strings -- a name
  of at most 80 characters and a description of at most 280 -- or a reason
  code; the page itself is neither stored nor passed on. The strings are
  another site's text: they land in the add form as plain values for the
  owner to check, and React renders them as text, never as HTML. Accepted
  risk: the same rebinding gap as the daily check, and here the head of the
  page is read, so a page that rebinds to an internal address could have that
  address's title returned. Only the owner can call it and only the owner sees
  the answer, so it reveals nothing to anyone who did not already hold the
  owner's session.
- **Merchant logos, and why they are not hotlinked**: rendering a logo straight
  from a third-party CDN would send that CDN one request per transaction row,
  with the user's IP and referrer, describing where they shop. The logo is
  resolved once server-side instead and served from the `merchant-logos`
  bucket. That bucket is public — a supermarket's logo is public. Writes to it
  are `is_admin()`; the same is true of its index table
  `finance_merchant_logos`. **Finding (2026-10-24), fixed on hosted:** the index
  and the bucket's object list were readable by anon, and they are not free of
  user data. `merchant-logo-cache` resolves only brands found in the owner's
  transactions, so the slugs (with `resolved_at`) said which directory brands
  the owner pays — 21 on hosted. `20261024140000` (applied to hosted 2026-10-24)
  makes both admin-only: the index's public read policy is dropped, anon's
  privileges on it are revoked, and the bucket's public list policy is replaced
  by an admin-only read. Images still load through public URLs, which need
  neither read; the only in-app reader of the index is admin-gated. After the
  change a public object URL (`merchant-logos/aldi.webp`) returned 200
  `image/webp` on 2026-10-24.
  **Object names (2026-10-25), closed:** `merchant-logo-cache`
  v15 names each new logo `<uuid>.<ext>`, so a name says nothing about a brand,
  and the index is the only map from brand to file. The 41 logos cached on
  2026-10-25 were copied to random names and the index repointed; all 41 new
  URLs return 200 `image/webp`, and logos render on the signed-in Transactions
  list (checked live, read-only). The owner then deleted the 41 brand-named
  objects from before the change; the bucket holds only random names, and the
  old URLs (`aldi.webp` and the rest) return 400, cache-busted or not, so a
  guessed brand can no longer be confirmed.
- **What a merchant lookup discloses**: fetching a logo sends Brandfetch a
  brand's public domain, and when it has no icon sends Apple the brand's name and
  Google its domain. All come from a fixed table in the function that covers
  exactly the brands in `src/lib/finance/merchant-directory.ts`. A merchant the
  directory does not name is never asked about, so the ledger cannot leak
  through this path: not a counterparty, not an employer, not an account label,
  not the account holder's own name.
  This replaced a search by brand name, which never answers "no such brand": it
  gave HMRC a photo of a toy car. Rows cached from any other domain, or under a
  slug the directory no longer names, are deleted, object and all, at the start
  of every run.
  Each brand is asked about once for the whole install, with no user, amount or
  date attached, and the answer is cached in our bucket so it is never asked
  again. `BRANDFETCH_CLIENT_ID` lives in the function's env and carries no
  `VITE_` prefix, so it never reaches the bundle.
- **Secrets**: the TMDB API key lives in edge function env. It was also in
  client bundles built 2026-05-09 to 2026-07-25 under a `VITE_` prefix; that key
  was rotated on 2026-10-25 (the hosted secret's digest changed, and the proxy
  and a full sync work with the new one), and TMDB revoked the old key. The current
  source reads no `VITE_TMDB_API_KEY`. Only `VITE_SUPABASE_URL`,
  `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_TMDB_IMAGE_BASE_URL` and
  `VITE_ADMIN_EMAIL` reach the client.
- **Storage**: see migration `20260904110337` — object policies were gated on
  the `authenticated` role rather than `is_admin()`, and are now `is_admin()`.
  Migration `20261024130000` rewrites the 14 admin policies on
  `storage.objects` to pair each bucket test with the wrapped check,
  `bucket_id = '<bucket>' AND (SELECT public.is_admin())`, changing only the
  call and refusing to run unless every policy reads exactly as expected. On
  the local stack, before and after, anon and a signed-in non-admin can
  neither list, download, sign a URL for, upload, update nor delete a
  `finance-documents` object, and the administrator can do all six. On hosted
  (2026-10-24, roles simulated inside a rolled-back transaction) anon and a
  non-admin read none of the bucket's objects and cannot upload to it; the
  administrator reads all of them and can.
- Photos, documents and site-assets follow the same storage rules as `merchant-logos` from migration `20261226190000`.
- **The calendar link** (`calendar-feeds`, migration `20261226100000`): a public
  bucket, because a calendar app cannot sign in. The file's random name is the
  secret, only the administrator can list or write the bucket, and the file is
  built from names and dates alone (`src/lib/finance/calendar-feed.ts`). Anyone
  given the address can read those until the owner replaces or stops it.
- **Camera details in published photos (removed in the browser)**: a Photos
  original is public, so `src/lib/images/strip-metadata.ts` takes everything but
  the picture (with a HEIC's own thumbnail and depth pictures), its colour
  profile and a JPEG's orientation out of it before it is
  uploaded, and a file it cannot follow is refused. Covers in other lists are
  redrawn, which has the same effect. The camera, lens, settings and date are kept in
  `photo_camera_details`. Visitors can read the camera, lens and settings of a photo
  on the wall, never the date, which only the administrator can; the place is not
  kept. Like the file checks below, this runs in the browser only.
- **Stored links and uploads (checked in the browser, 2026-10-25)**: a saved
  link becomes an `href` only if it parses as an absolute `http:`, `https:` or
  `mailto:` URL (`src/lib/safe-url.ts`), and the admin form refuses any other
  value in a `url` field. An upload is read from its first 32 bytes against the
  kinds its uploader accepts (`src/lib/file-signature.ts`) and sent as a Blob
  typed from those bytes, because supabase-js sends a Blob as a form part typed
  by the Blob and ignores `contentType` for one. Photos and finance documents get
  random UUID names; the CV keeps its fixed name, `cv.pdf`. These checks run in
  the browser. Server-side, only the `is_admin()` write policies and each
  bucket's MIME allowlist apply, and the allowlist sees the declared type, which
  is now the sniffed one. Accepted because the only writer is the administrator:
  there is no server-side CHECK constraint on the link columns and no
  server-side signature check. Migration `20261024170000` (live on hosted
  2026-10-25) removes `image/svg+xml` from the `merchant-logos` and
  `site-assets` allowlists, and the three SVGs that bucket held (unused; the
  header icons are inline) were deleted on 2026-10-25, so neither public bucket
  serves an SVG.
- **Table grants**: RLS is not the only layer. Supabase's defaults `GRANT ALL`
  to `anon` on every table in `public`, and `TRUNCATE` is **not** filtered by
  row-level security. Migration `20260905160000` revokes those grants on the
  content, watchlist and travel tables and grants back only `SELECT`. Finance
  migrations revoke `anon`'s grants from `finance_*` tables, except
  `finance_merchant_logos` (see below). The OAuth state table is deliberately
  included despite being service-role-only in normal operation. The same
  defaults gave `authenticated` `TRUNCATE`, `REFERENCES` and `TRIGGER` as well.
  Migration `20261024150000` narrows `authenticated` on 50 tables. 48 keep
  `SELECT`, `INSERT`, `UPDATE` and `DELETE`. `finance_truelayer_connection` and `finance_truelayer_oauth_states`
  get no `authenticated` grant at all, so only `service_role` (the
  `truelayer-sync` edge function) holds any grant on them: the first stores
  TrueLayer access and refresh tokens in plain columns, and the grant was the
  only thing that let an admin JWT read them through PostgREST.
  `finance_merchant_logos` is one of the 48: `20261024140000` revokes `anon`'s
  privileges on it and drops its public read policy, and `20261024150000`
  narrows `authenticated`. `20261024150000` also turns the `postgres` default
  privileges into an allowlist: a new table gives `authenticated` the four data
  verbs and `anon` nothing, and a public-read table grants `anon` `SELECT` in its
  own schema file. Its post-check rolls the migration back if anything is still
  wider. Both migrations were applied to hosted on 2026-10-24 with
  `supabase db push`, and checked read-only afterwards: no public relation gives
  `anon` or `authenticated` TRUNCATE, REFERENCES or TRIGGER; `authenticated`
  holds only the four data verbs (or SELECT) per table and nothing on the two
  TrueLayer tables; `anon` holds SELECT on 20 tables and nothing on
  `finance_merchant_logos`; and the `postgres` default table ACL gives
  `authenticated` the four verbs and `anon` nothing, with no global row. Over
  HTTP on 2026-10-24, only two routes were checked: a public logo object
  returned 200, and `merchant-logo-cache` refused an unauthenticated POST with
  401. PostgREST table routes were not probed over HTTP.
- **Auth**: public email signup is disabled on hosted (2026-10-25:
  `auth/v1/settings` reports `disable_signup: true`, and a signup request is
  refused with `signup_disabled`). Every policy checks `public.is_admin()`, which
  reads the `admin_users` table, so a self-registered account would hold no
  grant either way. Disable *signup*, not the email provider: the provider
  toggle gates sign-in too, and turning it off locks the password box out of the
  site. The Email provider stays on.

- **Administrator identity**: a row in `public.admin_users`, keyed on
  `auth.users.id`. It used to be an email literal inside `is_admin()`, which
  meant a second administrator or a test account needed a migration, and which
  rested on a claim the account holder can change. The table is readable by an
  administrator and writable only by the service role — an admin session cannot
  grant admin rights over the API. Adding one is a deliberate SQL statement.
  Once that administrator has a verified TOTP factor, `is_admin()` also requires
  the session to be `aal2`, which means the code step has been passed. A
  password-only session then reads no finance rows and makes no admin write
  (checked on the local stack, 2026-10-25). GoTrue refuses to enrol, unenrol or
  add a factor from an `aal1` session while a verified one exists (also checked
  locally; not on hosted). Recovery from a lost authenticator is deleting the
  admin's row in `auth.mfa_factors`, which returns the account to password-only
  sign-in until it is enrolled again. Hosted also limits `aal1` sessions
  (Authentication → Multi-Factor → "Limit duration of AAL1 sessions", on since
  2026-10-25): for an account with a verified factor, a session that has not
  passed the code step within 15 minutes of sign-in can no longer refresh. An
  account with no verified factor is never limited.

## Accepted Supabase advisor lints

These show up in `get_advisors(type: "security")` on every run and are
deliberate. Recorded here so a fresh advisor report can be triaged without
re-deriving the reasoning.

| Lint | Why it stays |
| --- | --- |
| `anon_security_definer_function_executable` and `authenticated_security_definer_function_executable` on `is_admin()` | RLS policy expressions are evaluated with the querying role's own privileges, so revoking `EXECUTE` from `anon`/`authenticated` would break every policy on the project. The function takes no arguments and returns a single boolean about the caller — it leaks nothing an attacker did not already supply. |
| Content tables readable by `anon` | This is a public portfolio. Anonymous `SELECT` on books, links, articles, photos, recipes, the watchlist and travel tables is the product, not a finding. Writes are `is_admin()`-only at both the policy and grant layer. |
| `authenticated_security_definer_function_executable` on `get_active_rate_limits()` | `/dev` calls it as the signed-in owner to show open rate-limit windows. `rate_limits` holds no grant for `authenticated`, so the function has to run as its definer to read it, and its first statement raises `42501 Forbidden` unless `(SELECT public.is_admin())`. `anon` holds no `EXECUTE`. |
| `rls_enabled_no_policy` (INFO) on `rate_limits` and `finance_truelayer_source_sync` | RLS is on and no policy is written, on purpose. Both tables are service-role-only: `anon` and `authenticated` hold no grant, and service_role bypasses RLS. A policy would add nothing except a route to them. |
| `auth_leaked_password_protection` (leaked-password protection off) | The HaveIBeenPwned check is offered on the Pro plan and above only. The project is on Free, where the option is not offered, and the owner accepted the risk on 2026-10-25 (docs/site/HISTORY.md). It stays off because the account is the single administrator, every write is gated by `admin_users` through `is_admin()`, and public signup has been turned off (2026-10-25). Minimum length and character rules are still available on Free and are not changed by this. |

Not accepted, still open, and only fixable from the dashboard:

Nothing dashboard-only is open as of 2026-10-25, except enrolment, which is done in the app on `/auth`. Project ref: `yvtiybyuifkiwyrnjebe`.

## Audit (2026-12-21)

Run after the 2026-12-13 dependency updates, over all 17 categories of
`security/AI-CHECKLIST.md`. Nothing critical or high, and no code or database fix
was needed. The one MEDIUM is an account setting, tracked in docs/site/PLAN.md.

| Category | Result |
| --- | --- |
| Secrets, frontend secrets | PASS. No key pattern in tracked files, `.env` untracked, four `VITE_` values, all public. |
| Database access | PASS. RLS on all 83 public tables then in place; `anon` can write to none and reads no `finance_*` table. Every write policy asks `is_admin()`; the three on `travel-photos` that do not are restrictive, so they only take access away. |
| Auth middleware, access control | PASS in code; the MEDIUM is the account setting above. Nine of the ten functions refused a call with no sign-in (401; `tmdb-proxy` is public by design), and `truelayer-sync`, `links-metadata` and `news-sync` also refused the publishable key. |
| SSRF | PASS. `item-image`, `links-check`, `links-metadata` and the feeds in `news-sync` go through `_shared/public-fetch.ts`; every other request has a host fixed in code. The rebinding gap above stays accepted. |
| CSRF, CORS | PASS. Sessions are bearer tokens, not cookies. An unknown origin is answered with the site's own origin. |
| Security headers | LOW, a limit of GitHub Pages (see above). The live CSP is present. |
| Rate limiting | PASS. Supabase Auth limits sign-in; signup is off. |
| SQL injection | PASS. The one function with dynamic SQL takes its identifiers from a closed list and its values as parameters. |
| XSS | PASS. No raw HTML in `src`. Links from stored rows go through `safeHref`, or `isMemoryLink` for a Travel memory. |
| File uploads | PASS. `travel-photo` checks the bytes, the size and the administrator, and names the file itself. The browser-only checks noted above stay accepted. |
| Error handling | PASS. Functions answer with a generic message and keep the detail in their log. |
| Dependencies | LOW. `npm audit` reports nothing; versions are exact and every locked package has an integrity hash from the npm registry. The functions still load `supabase-js` 2.39.8, whose auth package matches the low-severity GHSA-8r88-6cj9-9fh5. No function calls the admin methods it concerns. |
| Payments, password hashing | N/A. No payments; Supabase Auth holds the password. |

`npm run ship-check` raised four high findings, all in the agent tooling under
`.agents/`, none in code the site ships. Its CORS finding in `site-origins.ts` is
the false positive described below.

Not checked: anything that needs the administrator's session, and a real upload.

## Audit and scan (2026-10-24)

- **Audit** (`security/AI-CHECKLIST.md`): overall MEDIUM, with nothing critical or
  high. The MEDIUM comes from dashboard auth only: MFA and leaked-password
  protection are off (see the accepted lints above), and the login email is public
  in the client bundle (`VITE_ADMIN_EMAIL`). The LOW items are listed in
  docs/site/PLAN.md.
- **Scan** (`npm run ship-check`) on `9568b7d4`: 98/100, OSV engine available, no
  dependency advisory in the findings. One high: the potential N+1 in
  `FinanceDataContext.tsx`, which is the long-standing item below. Four medium:
  66 oversized files, two circular-dependency chains, 91 console statements, and
  the CORS finding that follows. One low, two info. That scan ran the unpinned
  command; `npm run ship-check` is pinned to `should-i-ship@0.1.12` from
  `3279c6f6`.
- **CORS "allows all origins"** at `supabase/functions/_shared/site-origins.ts` is a
  false positive. No code path there emits a wildcard; the match is in the file's
  doc comments. `corsOriginHeader` echoes a request's `Origin` only when it is on
  the allowlist; otherwise it sends the configured `SITE_ORIGIN`, or no header when
  that is unset.

## Readiness scan triage (2026-10-23)

The scan remains unsuppressed. These findings have different exposure and follow-up
requirements; a successful build does not mean the advisories are fixed.

### Build-tool dependency follow-up

- `braces@3.0.3` arrives through Tailwind's watch/glob tools and the TypeScript
  ESLint tooling. The [upstream advisory](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm)
  was withdrawn on 2026-10-23 as not practically exploitable. The package is
  unchanged; disappearance from the refreshed scan is an advisory withdrawal,
  not a code fix. Tailwind's inputs remain repository-defined globs, and no
  application or Edge Function import was found.
- `postcss-selector-parser` is pinned to 7.1.7 through `package.json` overrides
  for Tailwind and postcss-nested. This includes the linear-time parsing fix in
  the [upstream advisory](https://github.com/advisories/GHSA-rj75-hqrm-r3gf).
  Tailwind 3 still requests parser 6, so this is an explicitly validated major
  override: a clean install, lint, both typechecks, 1,001 tests and production
  build pass, and both emitted CSS files are byte-identical to the parser 6.1.4
  baseline. This covers the current site's CSS, not every possible future
  selector. Recheck the override when upgrading either parent and remove it
  when both parents request a patched version themselves. npm audit reports
  zero vulnerabilities on 2026-10-23; this is not a whole-application security audit.
- The unused `@tailwindcss/typography` dependency has been removed, along with its
  separate parser 6.0.10 copy. It was not registered in the Tailwind plugin list.

### Potential N+1 queries

The scanner's four-file finding is reviewed, not resolved or suppressed:

| Location | Observed behaviour | Follow-up |
| --- | --- | --- |
| `FinanceDataContext.tsx`, `finance-list-reads.ts` | Transactions, goal contributions, investment activity, debt observations, and the transfer, payslip and net-worth reads page through every row. Other collections in the load still use single responses. Inserts, ID lookups and deletes batch at 100. Updates group identical patches, then batch IDs. Distinct patches still take one request each. | Measured locally 2026-10-24: 1,000 distinct per-row edits take about 6 s as 1,000 sequential requests (`performance/README.md`, "Saves and TV imports"). Hosted is not measured. Left as it is by decision on 2026-10-25 (docs/site/HISTORY.md). |
| `PaymentList.tsx` | Bulk filing and deletes pass rows to the context's batching. | No per-row request established at these call sites. |
| `WatchlistContext.tsx`, `watchlist-additions.ts`, `watchlist-sync.ts` | Initial reads paginate. Show imports fetch/insert per season with batched episodes. Favourite-facts sync makes sequential TMDB and update requests, capped at 50, with cancellation between items. | TV import and removal requests are counted and timed locally, without TMDB calls (`performance/README.md`). The favourite-facts sync is not measured. Preserve partial-failure and cancellation behaviour when batching. |

Two local synthetic runners now measure
([performance/README.md](performance/README.md)): paged reads of movie and
private-profile transaction rows through the real helper and REST API, and finance
saves and TV imports, including the nested TV library read. Neither measures full
providers and rendering, TMDB sync, Watchlist cron CPU, live workloads, or hosted
timings after the admin-check migrations. Finance save races remain unverified.

### Newly reported dependency follow-up (2026-10-24)

The scan reported `zod@3.25.76` under
[GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5), patched in
4.6.6. The advisory concerns memory exhaustion while validating oversized
collections. Nothing in the tree imported `zod`, `react-hook-form` or
`@hookform/resolvers`, so all three were removed (`2cdb02f8`) rather than upgraded.
`npm audit` reports zero vulnerabilities as of 2026-10-24. The 2026-10-24 scan on
`9568b7d4` ran after the removal and lists no dependency advisory.
