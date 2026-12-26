# Site Vision — Personal OS Suite

A holistic blueprint for every app in this site, how they fit inside one shared frame, and how they connect into a single personal system.

> This folder describes the **destination** for each app. What is already live in the tree lives in [`FEATURES.md`](../FEATURES.md); active engineering tasks live in [`REHAUL_PLAN.md`](../REHAUL_PLAN.md).

## Core Philosophy

1. **Every page is a standalone app.** Each route should feel like a complete, opinionated tool you would happily open on its own (`?standalone=1` or from the app switcher), not a generic database table.
2. **One suite, zero duplicate data.** Clothes live once in `Inventory` and power `Wardrobe`; machines live once in `Inventory` and power `News`; trips live once in `Travel` and pull outfits from `Wardrobe`, gear from `Inventory`, and photos from `Photos`.
3. **Deterministic first, AI optional.** Every calculation, recommendation, filter, and search works locally from structured rows with no API key. AI is an optional layer for phrasing, visual extraction, or semantic recall—never a hard dependency.
4. **Public by default, private by boundary.** Public surfaces share your taste, craft, and logs cleanly. Private surfaces (`Finance`, `Beliefs`, `Dev`, and private travel/wardrobe metadata) are enforced at the database (Supabase RLS), never just hidden in UI.

## Folder Map

### Architecture (`architecture/`)
- [Overall Structure](./architecture/overall-structure.md) — The shared shell, app tiers, inspector contract, data ownership, and public/private boundaries.
- [Cross-App Connections](./architecture/cross-app-connections.md) — How every app feeds and references the others (the entity graph and live `/now` strip).
- [Semantic Indexing & Unified Search](./architecture/semantic-indexing.md) — How `⌘K`, full-text search, structured facets, and optional hybrid semantic search work across the whole suite without leaking private data.

### Flagship Apps (`apps/`)
| App | Route | Access | One-line role |
|---|---|---|---|
| [Home](./apps/home.md) | `/` | Public | Digital front door, CV timeline, and live `/now` launchpad |
| [Finance](./apps/finance.md) | `/finance` | Private | UK personal finance OS: banking, spending, tax, wealth, relocation |
| [Travel](./apps/travel.md) | `/travel` | Public + Private | World atlas, flight logbook, trip planner, and travel wrapped |
| [Watchlist](./apps/watchlist.md) | `/watchlist` | Public + Owner | TV & film companion: tonight picker, shelves, diary, taste engine |
| [News](./apps/news.md) | `/news` | Public | Personal AI radar: model drops, benchmarks, headlines, local hardware fit |
| [Inventory & EDC](./apps/inventory.md) | `/inventory` | Public + Owner | Curated catalogue of gear you own/want, loadouts, and EDC showcase |
| [Wardrobe & Lookbook](./apps/wardrobe.md) | `/wardrobe` *(proposed)* | Public + Owner | Bidirectional closet & editorial lookbook (`LOOKS NOTE` × `tandpfun/wardrobe`) |

### Curated Collections & Personal Tools (`apps/`)
| App | Route | Access | One-line role |
|---|---|---|---|
| [Projects](./apps/projects.md) | `/projects` | Public | Workshop of built, active, and planned work with case studies |
| [Books](./apps/books.md) | `/books` | Public + Owner | Personal library, reading diary, takeaways, and saved quotes |
| [Articles](./apps/articles.md) | `/articles` | Public + Owner | Read-it-later queue, highlights, and rot-proof essay archive |
| [Links](./apps/links.md) | `/links` | Public + Owner | Rot-checked directory of tools, apps, and curated starter stacks |
| [Recipes](./apps/recipes.md) | `/recipes` | Public + Owner | Personal cookbook with Cook Mode, serving scaler, and tweak notes |
| [Inspiration](./apps/inspiration.md) | `/inspiration` | Public | Visual moodboard with colour-palette search and thematic boards |
| [Photos](./apps/photos.md) | `/photos` | Public | Curated photography gallery with EXIF metadata and film rolls |
| [Thoughts](./apps/thoughts.md) | `/thoughts` | Public | Long-form essays, digital garden notes, and interactive explainers |
| [Beliefs](./apps/beliefs.md) | `/beliefs` | Private | Personal operating manual of principles, convictions, and revisions |
| [Dev](./apps/dev.md) | `/dev` | Private | Mission control for API health, logs, crons, storage, and deploys |
