# Project rules

## Always fix linting issues (errors and warnings)

After modifying any code file, run `npm run lint`. The lint step must end with
0 errors and 0 warnings before the turn ends. Fix the offending code, or adjust
`eslint.config.js` where the rule itself is wrong.

## Keep work resumable before a limit

Every agent checks available context, time and usage warnings before each
substantial step. At the first warning, before compaction, or with about 20%
or less of a visible budget left, save a checkpoint **before doing more**.
Some tools give no warning. Never guess remaining capacity. For multi-step
work, checkpoint at the start, after each milestone and before long operations
or external changes. If another step may exhaust the budget, hand off first.

The lead replaces one short `## In progress` block in the affected app's
`docs/<app>/STATE.md` (use `docs/site/STATE.md` for shared work). Keep other
tasks intact. Each delegated agent sends its progress to the lead at the same
points, including read-only agents. The lead records assignments before
dispatch and updates the block when reports arrive. Only one writer at a time.
If unable to write, send the checkpoint in chat.

- Give the task ID, goal, approved scope, remaining approval gates and reason
  for handing off. Include the UTC time, checkout relative to the workspace,
  branch and short HEAD.
- Name the active step, owners, changed files, completed checks, failures,
  unverified work and any running command or job. Distinguish local edits,
  commits, pushes and confirmed deployments. Keep secrets, raw logs, personal
  details and private paths out of this public repo.
- Give the exact next safe action and how to verify it. On takeover read the
  block and plan first, check the checkout, `git status`, diff and HEAD, and
  verify any pending job or remote action before retrying it. Preserve other
  work and approval limits. A checkpoint grants no new authority.

Remove the block for that task during normal closeout. A checkpoint alone
never closes a plan item or triggers a commit, push or deployment.

## Start from the latest main, delete the branch once it lands

- **Start fresh.** Run `git fetch origin`, then branch from `origin/main`,
  never from a local `main` or an older branch. One task, one branch.
- **Catch up before publishing.** If `origin/main` has moved, bring it into the
  branch and run the checks again.
- **Delete after landing.** Once the work is on `origin/main` and the deploy has
  passed, delete the branch here and on GitHub, and its worktree.
- **Check before deleting.** `git merge-base --is-ancestor <branch> origin/main`
  must pass, the worktree must have no changed or untracked files, and no other
  session may be using it. If any of these fails, keep it and ask the owner.

## Always close out `STATE.md` when work lands

It lives with the app: `docs/<app>/STATE.md`. Finance, Watchlist, Travel and
the shared site have one. Any other app gets one only while work on it is left
unfinished, and loses it when nothing is open. `docs/README.md` is the index.

When a task closes -- the work is in the tree and the checks below are green --
rewrite the `STATE.md` of the app worked on before the turn ends. Do it without being asked and without
offering first: a handoff written only when someone remembers to ask for it is
the one that is missing when the next session opens cold.

Spawn `scribe` to do it, per *Where a finished item goes* -- the same trigger
already in the delegation table. That section governs what moves where;
this rule only fixes *when*, which is: now, not at some later tidy-up.

The bar is a task closing, not a turn ending. Answering a question, running a
check, or abandoning an attempt closes nothing and needs no rewrite. What
counts is a line that was true in that `STATE.md` and is not true any more.
`docs/README.md` changes when an app is added or its *Next across the site*
table is out of date.

Three things make the rewrite honest, and they matter more than doing it:

- **Say what is still open in the same breath as what closed.** A `STATE.md`
  listing only wins reads as finished work when it is not.
- **Never promote local to done.** A migration applied to the local stack is
  not applied; an uncommitted fix is not shipped. Name which.
- **Carry unverified findings forward as unverified.** Something automation
  could not check is not something that passed.

## One app, one folder

Every app is self-contained, so two agents can work on two apps at once:

- `src/features/<app>/` -- its pages, parts, hooks, styles and tests. `<app>` is
  the id in `src/apps/manifests.ts`.
- `docs/<app>/` -- `FEATURES.md` (what it does) and `PLAN.md` (bugs, features and
  cleanups, each with an ID, a priority and a size), plus `HISTORY.md` and
  `STATE.md` where there is something to hold.
- Its server functions and tables stay in `supabase/functions/` and
  `supabase/schemas/`, because the Supabase tools fix their place. Each
  `PLAN.md` names its own under *Where it lives*.

Code goes in `src/components/`, `src/collections/`, `src/hooks/` or `src/lib/`
only once two apps use it. Two exceptions stay shared on purpose: `src/lib/finance/`,
pure sums, and the plain building blocks in `src/components/ui/`
(`docs/site/PLAN.md`, *One app, one folder*).
`src/apps/manifests.test.ts` fails an app with no folder in `docs/`.

A task is named by its ID: "fix TRA-B1" is enough for a new chat, because the row
in `docs/travel/PLAN.md` says what is wrong and where. A subagent's brief adds the
rest of *The brief* below.

## This repository is public

- Tests, comments, commit messages and documents use invented figures only.
- A plan row about privacy or security says what to do, not how to reach what is
  exposed. Tell the owner the rest in the chat.
- Its history was rewritten on 2026-12-23 to remove the owner's real figures.
  **Never pull, merge or push the old history.** A folder made before that still
  has it: `git fetch origin`, then
  `git rebase --onto origin/main <last old commit that is not yours>`. Never
  write an old commit id here.

## graphify and floorplan

This project maintains two complementary code graphs — `graphify-out/` (AST symbol graph for agents) and `floorplan/` (interactive system map, health check, and recent-work board for the owner, gitignored):

- Before answering architecture or codebase questions, read `graphify-out/GRAPH_REPORT.md` for god nodes and community structure
- If `graphify-out/wiki/index.md` exists, navigate it instead of reading raw files
- For cross-module "how does X relate to Y" questions, prefer `graphify query "<question>"`, `graphify path "<A>" "<B>"` or `graphify explain "<concept>"` over grep -- these traverse the graph's EXTRACTED + INFERRED edges instead of scanning files
- After modifying code files, always run **both**:
  - `graphify update .` to keep the AST graph current (no API cost)
  - `node .agents/skills/floorplan/scripts/refresh.mjs .` (and update `floorplan/recent-work.json` + `node .agents/skills/floorplan/scripts/build.mjs .` when a task closes) so `floorplan/index.html` and its **Recent work** and **Health** panels stay in sync automatically

## Checks before shipping

- `npm run ci` -- **mandatory before every push to `main`**. Runs the six local
  check and build gates shared with `.github/workflows/deploy.yml` and `ci.yml`:
  `npm run lint`, `npm run typecheck` (`src/` only), `npm run typecheck:functions`,
  `npm run test:functions`, the full `npm test` suite (including `card-spacing`
  and `spacing-grid`), and `npm run build` (including `postbuild`). `deploy.yml`
  additionally runs `Verify Env` against GitHub Secrets. `.githooks/pre-push`
  enforces `npm run ci` automatically on every push to `main`; never bypass it
  with `--no-verify`. After pushing to `main`, find the run via `gh run list`
  and watch `Deploy static content to Pages` (`gh run watch <id> --exit-status`)
  until it completes with `success`.
- `yes | npx --yes impeccable detect src/` -- 0 UI anti-patterns (also run `npx --yes impeccable detect http://localhost:PORT` against the running preview/dev server when verifying rendered pages)
- `npm run check:layout` -- opens every page and sub page at phone, tablet and laptop widths, invented
  rows and no backend, and fails on buttons that cover each other or anything wider than the screen.
  Run it for any change to `src/` that can move something, and again with `-- --larger`; `-- /travel`
  checks one app. Takes several minutes. Needs Playwright
- `npm run ship-check` -- should-i-ship launch-readiness scan, writes to `.should-i-ship/` (gitignored)
- `security/AI-CHECKLIST.md` -- the vibe-check audit, run on request: "Run the security audit defined in security/AI-CHECKLIST.md against this project"
- A migration reaches hosted through `supabase db push --remote` (preview with
  `--dry-run`), or `execute_sql` recorded at the file's own version -- never the
  MCP `apply_migration`, which stamps its own version and makes `db push` refuse

### End-of-task skill gate (when UI, motion, or React components change)

Before closing out the app's `STATE.md` on any task that touches `src/`, apply the relevant end-of-task review skills from `.agents/skills/`:

| Trigger | Skill(s) to run at the end of the task | What it enforces |
|---|---|---|
| Any UI, CSS, or component change | `impeccable` (`yes | npx --yes impeccable detect src/`) + `web-design-guidelines` + `mobile-native` + `npm run check:layout` | 0 anti-patterns, no overlapping buttons on a phone, 44px coarse-pointer touch targets, visible focus rings, keyboard reachability, focus restoration, and `@media (hover: hover) and (pointer: fine)` gating |
| Any animation, transition, drawer, or motion change | `review-animations` + `animation-performance` | No `transition: all`, no `scale(0)` entrance, no `ease-in`, UI durations < 300ms, origin-aware popovers, compositor-only `transform`/`opacity`, and `@media (prefers-reduced-motion: reduce)` |
| New or refactored React hooks, queries, or large lists | `react-best-practices` | No async waterfalls, no derived state in `useEffect`, no barrel-import bloat, and $O(1)$ `Map`/`Set` lookups in hot paths |
| A new card, table, inspector, or data view | `break-ui` | Survives worst-case data (long titles, unbreakable strings, missing artwork, zero items, huge numbers) without clipping or horizontal scroll |
| The owner corrected a design, layout, or motion detail | `learn-taste` | Captures the correction and its reasoning into `DESIGN_SYSTEM.md` so future sessions do not repeat the mistake |
| Code files changed and task is closing | `floorplan` (`refresh.mjs` + `recent-work.json` + `build.mjs`) + `graphify update .` + `scribe` | Updates `floorplan/index.html`, `graphify-out/`, and the app's `FEATURES.md`, `HISTORY.md` and `STATE.md` |

## Which file to read, and which to write

One job each. Reading the wrong one wastes a context window;
writing to the wrong one is how a plan rots into a diary.

| File | Holds | Lifetime |
|---|---|---|
| `AGENTS.md` | rules that bind every change | permanent |
| `docs/README.md` | the index: every app, what is next across the site, how to read a plan | matches the plans |
| `docs/<app>/FEATURES.md` | what the app does, present tense | matches the tree |
| `docs/<app>/PLAN.md` | what is left for the app, in order, and the decisions that bind it | until the work lands or the decision changes |
| `docs/<app>/HISTORY.md` | closed decisions and why | append-only |
| `docs/ideas/PLAN.md` | apps that do not exist yet | until one is started or declined |
| `docs/archive/` | old proposals; never an instruction | frozen |
| `DESIGN_SYSTEM.md` | how the UI is built | permanent |
| `docs/<app>/STATE.md` | branch, last green checks, next task, blockers for that app | one session |

`docs/<app>/STATE.md` is the handoff. Read the one for the app you work on first,
and rewrite only that one; it is short by construction. It is a pointer rather
than a record -- where it disagrees with the app's `PLAN.md`, the plan wins, and
the fix is to correct the state. Anything shared by every app is in `docs/site/`.

Older comments, migrations and commits cite `REHAUL_PLAN.md` and
`REHAUL_HISTORY.md`. Both were split by app on 2026-12-26 with their section
numbers kept: search `docs/*/HISTORY.md` and `docs/*/PLAN.md` for the number.

Three rules keep it from becoming a second plan:

- **Rewrite it, never append.** Every line is stale after the work it describes
  lands.
- **Cap each at ~60 lines.** Over that, a task has finished without being closed:
  move it into `docs/<app>/HISTORY.md` and delete the lines.
- **Checkpoint during work** as described above. Rewrite state at session end
  and when a task closes. Decisions and their reasoning go in the plan.

## Where a finished item goes

A plan that keeps its finished items becomes a diary, and a diary is not read.
So the plan holds only what is left -- but deleting a line loses the reasoning,
which is the expensive half. Finishing something is therefore a move, not a
deletion:

```
docs/<app>/PLAN.md            the row is deleted when the work lands
      |
      +--> docs/<app>/FEATURES.md   always. present tense, what it now does
      |
      +--> docs/<app>/HISTORY.md    only if the work closed a decision
```

- **`FEATURES.md` always.** If the change is not visible to someone using the
  site, it was not a feature and belongs in neither file -- just delete the
  plan line.
- **`HISTORY.md` only when a decision was closed.** Why balances are
  anchored rather than floating; why extraction runs in the browser. A finished
  task that settled nothing adds length without adding reasoning, and history
  earns its length by being worth re-reading.
- **Write `FEATURES.md` for a reader, not for an agent.** Present tense, no
  dates, no rationale, no phase numbers. It is the only document that answers
  "what does this actually do" without reading the plan, which makes it the
  one worth keeping honest.
- **Never claim in `FEATURES.md` what is not in the tree.** It describes the
  built thing. Anything aspirational stays in the plan until it ships.

## Delegating work

**Spawn subagents in this project without asking first.** This section is the
standing authorisation. The roster lives in `.claude/agents/`; each definition
carries its own model, so the tiering below happens by picking the right agent
rather than by remembering to set a flag.

| Agent | Model | For |
|---|---|---|
| `locator` | Haiku | where is X, what calls Y, which files touch Z. Consults graphify before grepping |
| `builder` | Sonnet | bounded implementation against a pattern that already exists |
| `finance-calc` | Sonnet | a pure module under `src/lib/finance/` plus its paired test |
| `migration` | Sonnet | a schema file and its migration, with the RLS and grant checklist |
| `reviewer` | Opus | a diff judged against this project's rules, not generic ones |
| `scribe` | Haiku | moving a finished item through the document flow above |

Reach for the smallest model that can do the job. Cost is the obvious reason;
the better one is that a locator returning a `file:line` table pollutes far
less context than one that reasons about the code on the way past.

### When to spawn, rather than decide case by case

The roster above is not a menu to consider. These triggers are the default
behaviour; doing the work inline instead is the exception, and needs a reason.

| Trigger | Spawn |
|---|---|
| The answer is a list of locations spanning more than one directory or naming convention | `locator` |
| Two or more independent questions | one `locator` each, in a single block, in parallel |
| An edit across three or more files against a pattern that already exists | `builder` |
| A figure the app shows is new or changing | `finance-calc` |
| Any schema, policy, grant or index change | `migration` |
| Before a commit touching finance, the database, or three or more files | `reviewer` |
| Work landed, checks green | `scribe` |

**Judge the trigger by the question, not by how easy the search turns out to
be.** "It was only one grep" is knowable only after running it, and by then the
work is done inline -- which is how the rule gets bypassed every time. The one
exception is narrow enough to check beforehand: you already know the file and
need only a line number in it.

**A message with two or more independent questions fans out completely.** Every
question gets its own `locator`, in one block, including the ones that look
trivial. Answering one inline and delegating the other costs a round trip and
throws away the parallelism that made delegating worth it.

**Say which agent ran.** The interface shows a subagent block but never the
model, so the reply has to carry it: name the agent and its tier -- "`locator`
(Haiku) found three call sites" -- before the answer. Without that line there
is no way to tell delegation from an inline grep, and no way to tell whether
the cheap model is being used at all.

### The same roster, three times

The roster exists once per tool, because no two of them read the same format:

| Tool | Location | Format | Model lever |
|---|---|---|---|
| Claude Code | `.claude/agents/*.md` | YAML frontmatter + markdown body | `model: haiku \| sonnet \| opus` |
| Gemini CLI | `.gemini/agents/*.md` | YAML frontmatter + markdown body | `model:` — a model id, verify it against the installed CLI |
| Codex CLI | `.codex/agents/*.toml` | TOML, body in `developer_instructions` | `model_reasoning_effort = "low" \| "medium" \| "high"` |

**Change one, change all three.** This is a standing hazard, accepted because
there is no format the three tools share, so the choice is duplication or only
one of them working.

Duplication is survivable here only because the bodies are thin. The substance
lives in this file; an agent definition says which rules apply to it and what
to run before reporting, not what the rules are. Keep it that way -- the moment
a definition starts restating a rule, three copies of that rule start drifting.

### What stays on the main thread

Delegation is not free -- a spawn starts cold and re-derives whatever it is not
told. These are the exceptions to the trigger table above, not a competing
default. Do the work inline when:

- The answer is already in context. Re-deriving it costs more than using it
- The task is one edit to one file you have already read
- You know the file already and need only a line number from it
- The decision is architectural, or touches the deterministic/model boundary in
  *How AI is used in this project*. Those are judgement, and judgement does not delegate well
- You would have to explain more than the work is worth. If the brief is longer
  than the diff, write the diff

### Running them in parallel

Independent calls issued in one block run at the same time. Two rules decide
whether that is safe:

- **Reads always parallelise.** Four `locator` spawns answering four unrelated
  questions is the cheapest thing in this document -- one round trip, four
  Haiku contexts, and the main thread eats only the four tables
- **Writes parallelise only across disjoint file sets.** Two agents editing the
  same file will clobber each other. Either split the work so no file appears
  in two briefs, or give one of them `isolation: "worktree"` and merge after

A useful shape: fan out `locator` arms to map the ground, decide on the main
thread, then fan out `builder` arms over file sets that do not overlap, then one
`reviewer` over the whole diff. Reads wide, decision narrow, writes wide,
review narrow.

### The brief

A subagent cannot see this conversation. The brief carries the task or the
spawn is worse than doing it inline:

- **The files, by path.** Not "the finance components"
- **The pattern to copy**, named by an existing file
- **The acceptance command** -- `npm run lint && npm run typecheck`, plus
  `npm run typecheck:functions` for anything under `supabase/functions/`
- **What not to touch**, where it is not obvious
- **The edge cases**, for anything computing a figure

Do not point a subagent at a `PLAN.md` and expect it to choose its own task.
Name the ID ("TRA-B1 in `docs/travel/PLAN.md`"): the row says what is wrong and
where, and the brief adds the acceptance command and what not to touch.

Report what came back honestly. A subagent can be wrong, and a confident table
of `file:line` rows is exactly as convincing when the file does not exist.

# How AI is used in this project

Architectural rules, not preferences. The argument that produced them is in
`docs/finance/HISTORY.md`, sections 7.P and 7.Q.

- **No feature may hard-depend on a model.** With no API key set, everything
  works except the chat box. Every figure the app shows is computed locally
  from rows, deterministically, and covered by tests.
- **A model may choose, phrase and explain. It may not compute.** Anything
  that must be reproducible -- a balance, a projection, the standing summary --
  is rules over rows, never generated prose. A wrong number reads exactly like
  a right one, so the arithmetic never leaves the codebase.
- **Documents are stored, never sent.** PDFs are archived for download; their
  figures are captured into columns and rendered natively. Extraction runs in
  the browser (`pdf.js` for a digital PDF's text layer, templates for layouts
  that recur, Tesseract WASM only for photographed images), so a document is
  parsed before it is uploaded anywhere.
- **What reaches a model is a projection, built as an allowlist.** List what to
  include; never take a row and strip fields, because a denylist leaks whatever
  is added to the table next. Never sent: National Insurance number, account
  and sort numbers, card numbers, addresses, employer references, payroll
  numbers, dates of birth, any third party's name.
- **Providers are registry rows, not integrations.** There are two wire
  protocols -- OpenAI-compatible and Anthropic -- and `src/lib/finance/llm.ts`
  translates both. Adding a vendor is a row: id, protocol, base URL, model,
  which secret holds the key. The registry stays server-side; a client that
  could name a URL rather than an id would be an SSRF hole.

# Ponytail (always-on)

Lazy senior dev mode is active by default on every task (skills in `.agents/skills/ponytail*`; switch with `/ponytail lite|full|ultra|off`). The best code is the code never written: solve the whole problem with the least new code. End your reply with 1-2 lines: what you skipped or did not check, and any risk the user must know.

- **Before writing:** read the task and touched code; list every caller, test, fixture, config, and export it must reach; check what it could break (data destroyed/exposed, callers broken). That is scope; extra features are not.
- **Smallest complete change (first option that works):** (1) Does it need to exist? Skip unrequested features/options/flexibility and name them in one line. (2) Already in this codebase? Reuse it. (3) Standard library / platform feature? Use it unless the project has its own. (4) Installed dependency? Use it; never add a dep for a few lines. (5) Readable one-liner? Write one line. (6) Otherwise, minimum code that works.
- **Discipline:** finish every part the task needs (callers, tests, fixtures). No unrequested abstractions, wrappers, options, config, boilerplate, or "for later" code; deletion beats addition. Comment only the *why* in one line. Bug fix: grep every caller first, fix root cause once in shared code.
- **Verification & shortcuts:** non-trivial new logic (branch, loop, parser, money, security, new script/app) leaves one small test or assert-based check. Mark deliberate shortcuts as `shortcut: <limit>, <when to upgrade>` (`/ponytail-debt` harvests them).
- **Never cut:** validation at trust boundaries, data-loss error handling, security, accessibility, real-hardware calibration, or anything the user asked for.

# Security rules

Copied verbatim from benavlabs/vibe-check so this stays diffable against
upstream. They are non-negotiable for code generated in this project, read with
the shape of this project in mind:

- **This is a static React SPA on GitHub Pages.** There is no server and no
  middleware, so "set these headers via a single global middleware" cannot be
  followed literally. `SECURITY.md` records what is set instead (CSP via a
  build-time `<meta>`, Referrer-Policy via `<meta>`, a JS frame guard standing
  in for `X-Frame-Options`) and what is out of our control. Read it before
  acting on the Security Headers section.
- **The backend is Supabase**, so the Database and Authorization rules are the
  load-bearing ones here: RLS on every table, `is_admin()` on every write, and
  no policy left as `USING (true)` for anything but public reads. A policy
  writes the check as `(SELECT public.is_admin())`, never bare: the function
  cannot be inlined, so a bare call runs once per row tested and the wrapped
  one once per statement. `src/integrations/supabase/rls-admin-check.test.ts`
  fails a bare call anywhere in `supabase/schemas/`, or in any policy still
  bare once `supabase/migrations/` is replayed.
- **`VITE_SUPABASE_URL` and the publishable key belong in the client.** The
  anon key is public by design and is safe only because RLS is correct --
  which is why the Database rules matter more here than the Secrets ones. No
  other secret may carry the `VITE_` prefix.
- Firebase, Stripe, Python `pickle` and the Express/Next specifics do not apply
  today. They are kept so the file diffs cleanly if the stack grows.

## Secrets

- NEVER put API keys, database credentials, or tokens in frontend code (anything under src/, app/, pages/, components/, public/)
- NEVER put secret keys in environment variables prefixed with NEXT_PUBLIC_, VITE_, or REACT_APP_ (these are bundled into the client)
- NEVER hardcode credentials in source files. Use environment variables loaded server-side only
- The .env file MUST be in .gitignore before the first commit. Verify this before creating any .env file
- Use .env.example with placeholder values only, never real credentials

## Database

- Enable Row Level Security on EVERY Supabase table before deployment. Default policy: deny all. Write explicit policies scoped to auth.uid()
- NEVER set a Supabase RLS policy to `USING (true)` or `FOR ALL` without a WHERE condition
- Firebase Security Rules MUST require `request.auth != null` and scope access to `request.auth.uid`
- NEVER use `pickle.loads`, `pickle.load`, or any deserialization on user-supplied data. Use JSON for all network data exchange

## Authentication and Authorization

- EVERY API route that returns or modifies user data MUST have authentication middleware that runs BEFORE the handler, not inside it
- Unauthenticated requests to protected endpoints MUST return 401
- EVERY route that takes a resource ID MUST verify the authenticated user owns that resource: `current_user.id == resource.owner_id`. This is a SEPARATE check from authentication
- Admin endpoints MUST verify admin role and return 403 for non-admin users
- Session cookies MUST set `httpOnly: true`, `secure: true`, and `sameSite: 'lax'`

## Input and Output

- NEVER concatenate user input into SQL queries. ALWAYS use parameterized queries or ORM methods
- NEVER use `dangerouslySetInnerHTML`, `v-html`, or `innerHTML` with user-supplied content unless it is first sanitized with DOMPurify
- ALL user input MUST be validated server-side. Client-side validation is for UX only
- File uploads MUST validate file type by reading magic bytes, not by checking the filename extension. Rename all uploads to UUIDs server-side. Store on a separate domain (S3, R2, GCS), never on the app origin

## URL Fetching (SSRF Prevention)

- If the application fetches URLs provided by users (link previews, image proxies, URL validators), it MUST:
  - Block all private/internal IP ranges: 127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.0.0/16, ::1
  - Allow only http and https schemes
  - Resolve the hostname and check the IP BEFORE making the request

## Security Headers

- Set these headers on ALL responses via a single global middleware:
  - `Content-Security-Policy: default-src 'self'` (adjust as needed for your app)
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains`
  - `X-Frame-Options: DENY`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
- In Express, use the `helmet` package. In Next.js, set headers in next.config.js

## CORS

- NEVER set CORS origin to `*` (wildcard). Use an explicit allowlist of your actual domains
- NEVER combine `origin: '*'` with `credentials: true`

## Rate Limiting

- Login, registration, and password reset endpoints MUST have rate limiting (block after N failed attempts per IP within a time window)
- Do NOT trust X-Forwarded-For for rate limiting unless behind a trusted reverse proxy

## Payments

- Stripe webhook endpoints MUST verify the signature using `stripe.Webhook.construct_event` (or equivalent) on every request. Reject any request with an invalid or missing signature
- Webhook handlers MUST track processed event IDs and skip duplicates (idempotency)
- Handle the full event lifecycle: payment_intent.succeeded, invoice.payment_failed, customer.subscription.deleted, customer.subscription.past_due

## Error Handling

- NEVER expose stack traces, SQL errors, file paths, or library names in API responses
- Production error responses MUST return only generic messages: `{"error": "Something went wrong"}`
- Full error details go to server-side logs only
- Debug mode / development error pages MUST be disabled in production

## Password Hashing

- ALWAYS use bcrypt, Argon2, or scrypt for password hashing
- NEVER use MD5, SHA-1, or plain SHA-256 for passwords

## Dependencies

- Before installing any package, verify it exists on the official registry with a reasonable download count and history
- Pin exact versions in package.json / requirements.txt (no ^ or ~ in production)
- Commit lock files (package-lock.json, poetry.lock, yarn.lock)
