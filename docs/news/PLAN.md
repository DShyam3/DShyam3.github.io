# News plan

AI models, benchmark scores, headlines, and which open models the owner's own computers can run.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md).
Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/news/`.

## Next, in order

1. **NEW-B1 and NEW-B2**: the page can call old scores fresh and quote the wrong price.
2. **NEW-F1**, save a headline to Articles.
3. **NEW-B3 and NEW-B4**, then **NEW-F2**, so *Run it yourself* is right before it does more.

## Bugs

Found by reading the code on 2026-12-25. None is fixed.

| ID | Pri | Size | What goes wrong | Where and how |
|---|---|---|---|---|
| NEW-B1 | P1 | M | **Old scores and headlines look fresh.** "Synced" reads the model list only, and a failed board or feed is only logged | `NewsPage.tsx:571`, `settle` in `supabase/functions/news-sync/index.ts`. Keep a last-good time per source and show the oldest |
| NEW-B2 | P1 | S | **A model can show another listing's price.** Names are matched without what is in brackets, so "(Fast)" can win | `modelKey` in `ai-catalogue.ts:112,209`. Drop only effort and date suffixes |
| NEW-B3 | P2 | M | A mixture-of-experts model whose active size is unknown is judged on its full size, so "Too slow" | `ai-catalogue.ts:231`. Say the speed is unknown |
| NEW-B4 | P2 | S | A model whose size could not be read once never gets one | `supabase/functions/news-sync/catalogue.ts:277` |
| NEW-B5 | P3 | S | "No computer in Inventory" also shows when Inventory failed to load | `NewsPage.tsx:576` |
| NEW-B6 | P3 | S | "It will try again shortly" is not true; a half-loaded page looks whole | `NewsPage.tsx:581,590`, `useNewsData.ts:69` |
| NEW-B7 | P3 | S | Some machines' specs are misread | `local-fit.ts:86,152` |
| NEW-B8 | P3 | S | A headline that contains `<tags>` loses them | `supabase/functions/news-sync/feeds.ts:50` |

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| NEW-F1 | P1 | S | Save a headline to Articles | the unread state, ART-F2, makes it better |
| NEW-F2 | P2 | S | Choose 4-bit, 8-bit or full precision, and the context length | nothing |
| NEW-F3 | P2 | M | Compare two or three models side by side | nothing |
| NEW-F4 | P2 | S | Show a score's interval and vote count again; both are stored | nothing |
| NEW-F5 | P2 | S | Mark the best-value models on the score and price chart | nothing |
| NEW-F6 | P2 | M | A badge when a model takes first place, or best open model | keep yesterday's rank |
| NEW-F7 | P2 | S | Search | nothing |
| NEW-F8 | P3 | M | Rank and price over time | a history table |
| NEW-F9 | P3 | S | Choose the feeds; links to OpenRouter and Hugging Face; save a tool to Links | nothing |

## Cleanups

| ID | Size | What |
|---|---|---|
| NEW-C3 | S | `RUNNABLE` is written twice; `hasVotes` and some rating columns are unused |
| NEW-C4 | S | The sync rewrites every row every two hours. Write only what changed, as `_shared/changed-rows.ts` does |

## Decisions that bind

- Speeds are estimates and say so. No source needs a key.
- A board that fails or repeats a page keeps its last good scores.

## Where it is going

- **Inventory** supplies the machines. Already live. **Articles** and **Links** take what is worth keeping.
- **For taste:** Artificial Analysis, Techmeme, Ollama and LM Studio.

## Where it lives

| Part | Place |
|---|---|
| Page | `src/features/news/` |
| Function | `supabase/functions/news-sync`, every two hours |
| Tables | `supabase/schemas/50_news.sql` |
