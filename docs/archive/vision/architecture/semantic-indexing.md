# Semantic Indexing & Unified Search

How `⌘K` and cross-app discovery can evolve from simple substring matching into a fast, privacy-safe, **hybrid search & knowledge index** across the entire suite.

## 1. The Problem Today

Right now, `⌘K` searches stored rows in memory using each collection's substring matcher. That is instant and zero-cost, but it misses:
- **Conceptual queries:** Searching *"rainy Tokyo jacket"*, *"books about decision making"*, or *"Japanese minimalist aesthetic"* when those exact words aren't in the title.
- **Cross-app recall:** Finding a Book, an Article, a Thought, a Belief, and an Inspiration image that all relate to the same theme.
- **Related items:** Seeing *"Related across your site"* inside any inspector (e.g. viewing a film in Watchlist and seeing a Thought you wrote about it, or viewing a city in Travel and seeing your Inspiration & Photos from there).

## 2. Three-Layer Search Architecture (Graceful Degradation)

Following the project's deterministic-first rule, search should layer cleanly so **Layer 1 & 2 work 100% with zero AI key**, and **Layer 3 turns on automatically if embeddings are enabled**:

| Layer | How it works | Works offline / no AI? | Best for |
|---|---|---|---|
| **1. Exact & Fuzzy Lexical** | Client-side normalised text + Postgres `tsvector` / trigram (`pg_trgm`) | Yes | Exact titles, brands, merchants, cities, tags, typos |
| **2. Structured Facets & Graph** | Shared taxonomy (tags, colours, seasons, locations, dates) + `entity_links` | Yes | *"All autumn outerwear"*, *"Everything tagged Tokyo"*, *"Sources behind this belief"* |
| **3. Semantic Vector Index** | Embeddings (`pgvector` in Supabase) over an allowlisted text projection per public/private record | Optional add-on | Meaning-based search (*"calm sci-fi"*, *"smart casual rain outfit"*), cross-app *"Related items"* |

## 3. Unified Search Document Projection

Every indexable app emits a small, normalised **search document** (via a pure projection function—an **allowlist**, never raw rows):

```text
search_documents (
  app_id,            -- 'books' | 'watchlist' | 'wardrobe' | 'travel' | 'articles' | ...
  record_id,
  visibility,        -- 'public' | 'private'
  title,
  subtitle,          -- author, brand, city/country, director
  body_text,         -- allowlisted summary, notes, quotes, looknotes, tags
  facets_json,       -- { tags, colour, season, year, status, location }
  tsv,               -- Postgres tsvector for fast keyword/stemming search
  embedding,         -- optional vector(384 or 1536) for semantic similarity
  content_hash,      -- skip re-indexing unchanged rows
  updated_at
)
```

### Privacy & Security Rules (Non-Negotiable)
- **Hard visibility partition:** RLS enforces `visibility = 'public' OR (SELECT public.is_admin())`. A visitor's query can never score, rank, or infer the existence of private rows.
- **Strict Finance exclusion by default:** Raw bank descriptions, account numbers, sort codes, employer refs, and third-party names are **never** embedded or sent to an external embedding API. Finance keeps its own local deterministic *Ask Your Money* engine.
- **Local-only option for private notes:** If you ever want semantic search over `Beliefs` or private `Thoughts`, run a small local/in-browser embedding model (e.g. `all-MiniLM-L6-v2` via WebGPU/WASM) or a self-hosted Ollama model so private text never leaves your device.

## 4. Where Semantic & Unified Indexing Shows Up in the UI

1. **Upgraded `⌘K` Command Palette:**
   - Instant lexical matches appear in <20 ms as you type.
   - Hybrid/semantic matches blend in under a *"Related by meaning"* section with app badges and match reasons.
   - Supports quick filters like `@books`, `@wardrobe`, `@travel`, `#tokyo`, or `colour:olive`.
2. **Inspector "Connected & Related" Strip:**
   - At the bottom of any record's inspector, show explicit `entity_links` first (*"Used in 4 Looks"*, *"Cited in 2 Beliefs"*), followed by top 3 semantic neighbours across other apps.
3. **Tag & Topic Pages (Virtual Collections):**
   - Clicking any topic (e.g. `Japan`, `Minimalism`, `Coffee`, `Sci-Fi`) opens a unified cross-app view gathering matching Travel cities, Photos, Books, Articles, Inspiration, Recipes, and Wardrobe looks.

## 5. Rollout Order

1. **Phase A (Zero AI):** Shared tag/facet normaliser + `entity_links` table + upgraded `⌘K` with `@app` prefixes and Postgres `tsvector` search.
2. **Phase B (Public Semantic):** Nightly/on-save edge job embeds public `search_documents` into `pgvector` and enables hybrid RRF (Reciprocal Rank Fusion: keyword + vector) in `⌘K` and inspector *"Related"*.
3. **Phase C (Private Local Semantic):** Optional WebGPU/local embedding pass for private `Beliefs` and `Thoughts`—zero third-party data egress.
