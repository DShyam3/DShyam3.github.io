# News (`/news`)

**Access:** Public  
**Tier:** Flagship Workspace

## Purpose
Your personal AI radar—tracking newly released models, objective capability vs. price benchmarks, curated high-signal headlines, and exactly which open-weight models your own hardware can run locally.

## Already Built
- Automated scheduled ingestion from OpenRouter, Hugging Face, LMArena, Epoch AI (ECI), and 9 curated AI RSS feeds.
- Visual *Overview* strip, *Leaderboard* (Top 10 bars, Score vs. Price log-scatter, full table), *Headlines* with source filter chips, *New Releases*, and *Run It Yourself* matched to your actual computers in `Inventory`.

## What Completes It
- **Model-vs-Model Compare:** Select 2–3 models to compare side-by-side across benchmarks, context window, token cost, licence, and estimated tokens/sec on your own machines.
- **One-Click Save to Articles:** Bookmark any standout headline straight into `Articles` so important pieces survive beyond the 60-headline rolling feed.
- **Notable Shift Callouts:** Deterministic badges when a new model takes #1 overall, becomes the new best open-weight model, or sets a new price-to-performance Pareto frontier.
- **Local Quantisation Toggle:** Switch *Run It Yourself* between `Q4`, `Q8`, and `FP16` (or custom context length) to see how VRAM headroom changes.

## Cross-App Connections
- **Inventory → News:** Already live—computers in `Inventory` with RAM/GPU specs power *Run It Yourself*.
- **News → Articles:** One-click promotion of a headline into your permanent reading queue.
- **News → Links:** Promote a newly discovered AI tool or lab directly into `Links`.

## Inspiration
- **Artificial Analysis** — clear Pareto scatter plots and price/speed visualisations.
- **Techmeme / Hacker News** — high-signal, low-noise headline scanning.
- **Ollama / LM Studio** — transparent local-hardware compatibility gauges.
