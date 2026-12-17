# Overall Structure

How all 17 apps fit into one cohesive personal OS without turning into a monolith.

## 1. The Shared Shell Contract

Every app registers in `src/apps/` and inherits one predictable frame:
- **Header:** Owner identity on the left (returns to Home); active app badge, title, and subtitle on the right; theme pull-cord and quick search.
- **Navigation:** Collapsible left rail on desktop, App Switcher on mobile, `⌘K` palette everywhere, and `?standalone=1` focus mode so any app can feel like its own web app.
- **Middle Card:** The app's primary workspace (tabs, filters, canvas, grid, or dashboard).
- **Inspector Column / Bottom Sheet:** Selecting any record (a film, transaction, jacket, city, book, or recipe) opens rich details in the right-hand inspector on wide screens and a swipe-to-dismiss sheet on phones—never a jarring full-page reload when browsing a list.

## 2. Three Tiers of Apps

Not every page needs the same complexity. Keeping apps in three clear tiers prevents over-engineering:

| Tier | Apps | Characteristics |
|---|---|---|
| **Flagship Workspaces** | Finance, Travel, Watchlist, News, Inventory, Wardrobe | Multi-view apps with their own sub-navigation, custom visualisations (maps, charts, flat-lays, calendars), background syncs, and rich inspectors. |
| **Signature Collections** | Projects, Books, Articles, Links, Recipes, Inspiration, Photos, Thoughts | Built on the shared collection engine, each elevated by **one signature standalone interaction** (e.g. Cook Mode for Recipes, Reading Diary for Books, Colour Masonry for Inspiration, EXIF Lightbox for Photos). |
| **Private Operator Tools** | Beliefs, Dev | Admin-only surfaces for personal reflection and site operations. |

## 3. Data & Ownership Rules

- **Single source of truth per entity:** An item belongs to one canonical table and is *referenced*—never copied—by other apps:
  - Physical items → `inventory` (referenced by `Wardrobe`, `Travel` packing lists, `News` machines, `Finance` warranties).
  - Places / Cities / Trips → `travel_*` (referenced by `Photos` EXIF locations, `Wardrobe` trip capsules, `Home` stats).
  - Media / Reading → `watchlist_*`, `books`, `articles` (referenced by `Beliefs` sources, `Thoughts` backlinks, `Home` `/now`).
- **Derived state stays deterministic:** Counts, balances, cost-per-wear, packing lists, taste profiles, and hardware token-speed estimates are pure functions over stored rows.
- **Local-first resilience:** Public queries hydrate from browser cache; key interactive surfaces (`Watchlist`, `Recipes` Cook Mode, `Travel` itineraries) work offline or on flaky connections.

## 4. Public / Private Boundary

| Visibility | Apps & Data | Enforcement |
|---|---|---|
| **Fully Public** | Home, News, Projects, Inspiration, Photos, Thoughts | Public read; admin-only write via Supabase RLS. |
| **Public Read, Owner Layers** | Travel (published trips vs. private flights/seats), Watchlist (library vs. hidden/stopped/subscriptions), Inventory & Wardrobe (owned vs. prices/wear logs), Books, Articles, Links (rot alerts), Recipes | Column/table split + RLS policies; private columns never leave the database for visitors. |
| **Fully Private** | Finance, Beliefs, Dev | Admin-only RLS (`(SELECT public.is_admin())`) + 2FA-verified session; zero data fetched when signed out. |

## 5. How New Apps Join the Suite

A new app earns its own top-level slot only when it has:
1. A distinct daily/weekly mental mode (e.g. *Wardrobe* is "getting dressed / styling", distinct from *Inventory* "what I own").
2. At least one dedicated primary view that a generic card grid cannot express well.
3. Clear links into at least one existing entity in the suite.
