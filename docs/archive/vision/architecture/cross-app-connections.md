# Cross-App Connections

The biggest jump from "17 nice pages" to a **Personal OS** is letting apps reference each other's data cleanly—with one canonical owner per record and lightweight join tables or typed references between them.

## 1. The Hub-and-Spoke Graph

```mermaid
flowchart LR
  Home["Home (/now)"]
  Inv["Inventory & EDC"]
  Ward["Wardrobe & Lookbook"]
  Trav["Travel"]
  Fin["Finance (private)"]
  News["News (AI)"]
  Watch["Watchlist"]
  Books["Books"]
  Art["Articles"]
  Thou["Thoughts"]
  Bel["Beliefs (private)"]
  Photo["Photos"]

  Inv -->|"wardrobe items + cutouts"| Ward
  Inv -->|"computer RAM specs"| News
  Inv -->|"gear loadouts"| Trav
  Ward -->|"trip outfit capsules → packing list"| Trav
  Fin -->|"purchase / warranty link"| Inv
  Fin -->|"trip spend tag"| Trav
  News -->|"1-click save headline"| Art
  Photo -->|"city / trip EXIF link"| Trav
  Books -->|"cited source"| Bel
  Art -->|"cited source"| Bel
  Books -->|"backlink"| Thou
  Art -->|"backlink"| Thou
  Watch -->|"currently watching"| Home
  Books -->|"currently reading"| Home
  Trav -->|"last / next city"| Home
  Inv -->|"EDC / gear count"| Home
```

## 2. High-Value Bridges (What Connects to What)

### Physical World: `Inventory` ↔ `Wardrobe` ↔ `Travel` ↔ `Finance`
- **Inventory → Wardrobe:** Every wardrobe piece already lives in `inventory` (`category = 'wardrobe'`) with transparent cutouts. `Wardrobe` adds `wardrobe_looks` + `wardrobe_look_items` on top, and surfaces a *"Used in N looks"* count back on the Inventory item.
- **Wardrobe + Inventory → Travel (Packing Engine):** Attach a 5-day outfit capsule from `Wardrobe` + a tech/EDC loadout from `Inventory` to an upcoming trip in `Travel` → auto-generates a deduplicated packing checklist.
- **Inventory → News:** Already live—computers in `Inventory` with RAM specs automatically populate *Run It Yourself* on `/news`.
- **Finance → Inventory & Travel (private):** Optionally link a bank transaction to an `Inventory` item (auto-fills purchase date/price for cost-per-wear & warranty tracking) or tag transactions to a `Travel` trip ID to see true trip cost.

### Knowledge & Taste: `News` ↔ `Articles` ↔ `Books` ↔ `Thoughts` ↔ `Beliefs`
- **News → Articles:** One-click *"Save to Articles"* on any AI headline so standout pieces move from the ephemeral feed into your permanent reading queue.
- **Books + Articles → Beliefs (private):** Attach book/article IDs as evidence behind a personal principle in `Beliefs`, so you can always see *what changed your mind*.
- **Books + Articles + Projects → Thoughts:** Lightweight backlinks (`[[book:...]]` or explicit references) let essays cite items in your own library and show *"Mentioned in Thoughts"* inside those item inspectors.

### Places & Memories: `Travel` ↔ `Photos`
- **Photos → Travel:** Tagging a curated photo with a `travel_city_id` or `travel_trip_id` (or reading EXIF GPS on upload) links your best photography directly into that city's Travel journal without duplicating uploads.

### Live Presence: Everything → `Home` (`/now`)
- **Home** pulls a small, deterministic live snapshot:
  - Currently reading (`Books` status = `Currently Reading`)
  - Currently watching (`Watchlist` top `Watching` show)
  - Active project (`Projects` status = `In progress`)
  - Recent/next city (`Travel` latest published visit)
  - Latest published Look (`Wardrobe`) or Essay (`Thoughts`)

## 3. Shared Link Table Pattern

Instead of adding dozens of nullable foreign keys across every table, cross-app links can use a single lightweight polymorphic edge table when needed:

```text
entity_links (
  id,
  source_app, source_id,   -- e.g. ('beliefs', uuid)
  target_app, target_id,   -- e.g. ('books', uuid)
  relation,                -- 'cites' | 'packed_for' | 'shot_in' | 'purchased_via' | 'styled_in'
  visibility,              -- 'public' | 'private' (inherits strictest of both sides)
  created_at
)
```

- **Strictest-visibility rule:** If either side of a link is private (e.g. `Finance` → `Inventory`, or `Beliefs` → `Books`), the link itself is private and invisible to signed-out visitors.
- **High-frequency structural joins** (like `wardrobe_look_items` → `inventory` or `travel_packing_items` → `inventory`) stay dedicated tables for speed and integrity; `entity_links` handles loose knowledge-graph connections.
