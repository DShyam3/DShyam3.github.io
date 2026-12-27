# News plan

AI models, benchmark scores, headlines, and which open models the owner's own computers can run.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md).
Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/news/`.

## Next, in order

1. **NEW-F1**, save a headline to Articles.
2. **NEW-F2**, now that *Run it yourself* is right.

## Bugs

| ID | Pri | Size | What goes wrong | Where and how |
|---|---|---|---|---|
| NEW-B9 | P3 | S | A mixture-of-experts model whose config Hugging Face will not show, and whose name and repo give no active size, is still judged on its full size | `modelSize` in `ai-catalogue.ts`; `mixture_of_experts` is null for these. Treating every null as unknown would also hide the speed of gated dense models |

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| NEW-F1 | P1 | S | Save a headline to Articles | nothing: a saved article starts as unread |
| NEW-F2 | P2 | S | Choose 4-bit, 8-bit or full precision, and the context length | nothing |
| NEW-F3 | P2 | M | Compare two or three models side by side | nothing |
| NEW-F4 | P2 | S | Show a score's interval and vote count again; both are stored | nothing |
| NEW-F5 | P2 | S | Mark the best-value models on the score and price chart | nothing |
| NEW-F6 | P2 | M | A badge when a model takes first place, or best open model | keep yesterday's rank |
| NEW-F7 | P2 | S | Search | nothing |
| NEW-F8 | P3 | M | Rank and price over time. Scores and prices are written over at each sync, so the history starts on the day the table is added | a history table |
| NEW-F9 | P3 | S | Choose the feeds; links to OpenRouter and Hugging Face; save a tool to Links | nothing |
| NEW-F10 | P2 | M | **Show less at once.** First: the headlines and one leading model. The leaderboard, new releases and "Run it yourself" each open from one line. The three rows of leaderboard choices become one, with the rest under Filters. An empty board is left out | the owner agrees; built with this app's look. The rule is *Show what is needed now* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction) |
| NEW-F11 | P3 | S | **Everything named opens.** A source's name filters to it; a model's name shows it wherever it appears (leaderboard, new models, Run it yourself); its maker lists their models | the rule *What stands for something opens it* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction). A model needs an address |

## Cleanups

| ID | Size | What |
|---|---|---|
| NEW-C3 | S | `RUNNABLE` is written twice; `hasVotes` and some rating columns are unused |
| NEW-C4 | S | The sync rewrites every row every two hours. Write only what changed, as `_shared/changed-rows.ts` does |

## Decisions that bind

- Speeds are estimates and say so. No source needs a key.
- A board that fails or repeats a page keeps its last good scores, and the page shows how old the oldest source is.

## Where it is going

- **Inventory** supplies the machines. Already live. **Articles** and **Links** take what is worth keeping.
- **For taste:** Artificial Analysis, Techmeme, Ollama and LM Studio.

## Where it lives

| Part | Place |
|---|---|
| Page | `src/features/news/` |
| Function | `supabase/functions/news-sync`, every two hours |
| Tables | `supabase/schemas/50_news.sql` |

## Not checked

- A real iPhone or Safari.
- Headlines stored before 2026-12-26 keep the titles they were saved with; only new ones keep their tags.
- Google AI's feed timed out in the run of 2026-12-26 14:56 UTC, the only failure in a day of runs. If it repeats, it is a bug.
