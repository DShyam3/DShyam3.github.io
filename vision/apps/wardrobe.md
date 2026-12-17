# Wardrobe & Lookbook (`/wardrobe` — *proposed*)

**Access:** Public (published looks & owned pieces) + Owner (draft looks, wear log, cost-per-wear, private fit photos)  
**Tier:** Flagship Workspace

## Purpose
A bidirectional personal closet and editorial lookbook combining **`LOOKS NOTE`** (`looksnote.com` / `@sevenlooks.jp`) with **`tandpfun/wardrobe`**—showing both your individual pieces and the outfits built from them, explorable in both directions (*1 piece → N looks*, *1 look → N pieces*).

## Foundation Already Built
- All 22 wardrobe subcategories (`jackets`, `hoodies`, `sweaters`, `shirts`, `t-shirts`, `trousers`, `jeans`, `shoes`, `watches`, `sunglasses`, `perfumes-colognes`, `bags`, `jewellery`, `suits`, etc.) already exist in `Inventory`.
- Studio background removal into transparent PNG cutouts is already built and hosted in your own storage.

## Core Views
1. **Looks (Default):** Editorial grid of composed outfits—each card displays a clean flat-lay of your piece cutouts (or a fit photo / optional modelled preview), season/weather tags (*Cold / Mild / Warm / Rain*), occasion (*Work / Casual / Smart / Travel*), and short **looknotes** on silhouette, layering, and colour pairing.
2. **Pieces (Closet):** Filtered view of your `Inventory` wardrobe items, now displaying a **"Used in N looks"** badge, colour swatch, and wear count. Clicking any piece opens its *"N Looks with this piece"* strip right in the inspector.
3. **Side-by-Side Compare:** Pin 2–3 Looks next to each other (just like `looksnote.com`) to see how swapping a jacket, trouser, or shoe changes the feel.
4. **7-Look Capsules & Trip Sets:** Group Looks into themed 7-day rotations (*Autumn Workwear*, *Smart Casual*, *Tokyo 7-Day Capsule*) that double as trip packing sources.
5. **Look Builder & Shuffle:** Pick pieces into slots (*Outerwear → Top → Bottom → Footwear → Watch / Scent / Bag*), lock 1–2 anchor pieces, and deterministically shuffle compatible pieces from your closet—zero AI key required.

## What Completes It
- **Wear Log & Cost-Per-Wear:** One-tap *"Wore this today"* on a Look (which increments wear counts for every piece in it) → surfaces most-worn staples, unworn closet pieces, and cost-per-wear from `Inventory.price`.
- **Colour & Season Facets:** Lightweight tags on wardrobe items (primary colour, warmth level, formality) so filtering and deterministic shuffling actually produce cohesive outfits.
- **Optional AI Add-On (non-blocking):** `tandpfun/wardrobe`-style modelled editorial try-on preview or auto-extracting garment cutouts from mirror/flat-lay photos when an API key is configured.

## Data Model (Minimal Lift)
- Reuses `inventory` rows (`category = 'wardrobe'`) as the single source of truth—zero duplicate clothing items.
- Adds `wardrobe_looks` (title, looknotes, season, occasion, weather, cover/fit image, published flag) + `wardrobe_look_items` (look_id, inventory_id, slot, canvas position) + optional `wardrobe_wear_logs` (date, look_id or inventory_id).

## Cross-App Connections
- **Inventory ↔ Wardrobe:** Shared piece records, cutouts, and prices; Inventory cards show *"Used in N looks"*.
- **Wardrobe → Travel:** Attach a 7-Look capsule to an upcoming trip to auto-generate a deduplicated clothing packing list.
- **Wardrobe → Home:** Latest published Look can appear in the live `/now` strip.

## Inspiration
- **LOOKS NOTE (`looksnote.com` / `@sevenlooks.jp`)** — *kimawashi* ("1 piece, 7 looks"), bidirectional item↔outfit browsing, side-by-side comparison.
- **`tandpfun/wardrobe`** — local-first cutout pipeline and clean editorial previews.
- **Indyx** — refined flat-lay outfit boards and wear calendar.
- **Whering / Stylebook** — slot-based outfit shuffler, packing lists, and cost-per-wear.
- **Japanese menswear magazines (*POPEYE*, *FUDGE*, *CLUEL*, *WEAR.jp*)** — numbered piece callouts and calm editorial typography.
