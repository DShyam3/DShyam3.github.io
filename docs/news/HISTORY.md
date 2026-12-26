# News history

Closed decisions and the reasons for them, oldest first. Append only. Nothing here is an instruction.

---

### News data is synced server-side, sources are rows, and the hardware fit is arithmetic — 2026-12-05

Why: The News page needs RSS headlines, the OpenRouter catalogue, LMArena scores and Hugging Face model cards. RSS feeds send no CORS headers, so a browser cannot read them directly. Fetching them from each visitor's browser would also send third-party requests from every visitor's browser, and would need the Content Security Policy widened for each host.

Decision: One Edge Function, `news-sync`, runs every two hours from pg_cron and writes four public-read, admin-write tables: `news_sources`, `news_items`, `ai_models` and `ai_arena_scores`. The page reads only those tables. Sources are registry rows, not code, matching the rule that providers are registry rows; a new feed, or a non-AI topic through the `topic` column, is an insert. Benchmarks come from LMArena's public leaderboard through the Hugging Face dataset viewer, with no key. Artificial Analysis was ruled out because its free API key does not permit redistribution on a public site. The "what can I run" view is deterministic arithmetic over the inventory's RAM specs and each model's size and precision (weights × bits, plus 10% and 1 GB; speed from memory bandwidth). No model is involved, so a wrong figure cannot come from generated prose.

Closure: Hosted on 2026-12-05: migration `20261205170000_news.sql` pushed with `supabase db push --linked`, `news-sync` deployed, and its first run returned 9 of 9 feeds, 340 models and 427 Arena rows. The page `src/features/news/` lands with the commit carrying this entry; whether Pages serves it is for `STATE.md` to say. Speed figures are estimates and have not been checked against real hardware.

### A Hugging Face refusal is rechecked once a day, not on every news run — 2026-12-07

Why: 4 of 152 Hugging Face-linked models never resolve. Each 2-hourly `news-sync` run asked Hugging Face about them and got 401 for all four: 56 refused calls on 2026-12-06.

Decision: A repo that refuses is asked at most once a day (`HF_RECHECK_DAYS = 1`). A refusal is often a repo that is not public yet, so it is retried daily rather than dropped. The check time is kept on each model (`ai_models.hf_checked_at`).

Closure: Pushed on `main`; migration `20261207220000` on hosted (column confirmed), then `news-sync` v8 deployed 2026-12-07 21:55 UTC. Expected about 4 calls a day; not yet measured.
