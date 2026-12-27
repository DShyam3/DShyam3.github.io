# Thoughts plan

Written pieces, and pages to use rather than read: **Money Hub** and **A year in hours**.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md), and
Money Hub's specification in [MONEY_HUB.md](MONEY_HUB.md). Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/thoughts/`.

## Next, in order

1. **THO-F1**, a page and an address for each piece. There were no pieces on 2026-12-25; this is what makes
   writing one worthwhile.
2. **THO-F2 and THO-F3**, drafts and formatting.
3. Money Hub's browser checks, under *Not checked*.

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| THO-F1 | P1 | M | Each piece on its own page and address, in a comfortable reading width | a `slug` column |
| THO-F2 | P1 | M | Drafts only the owner sees | `published_at`, and an access rule |
| THO-F3 | P1 | M | Headings, links, lists, quotes and code | cleaned before it is shown |
| THO-F4 | P2 | S | Reading time; seedling, budding or evergreen; last tended | columns |
| THO-F5 | P3 | M | Contents beside a long piece; an RSS feed | THO-F1; the feed is made at build time |
| THO-F6 | P3 | M | Links to books, films and projects, and "mentioned in" back on them | the shared links table |
| THO-F7 | P3 | M | More pages to use: compounding, commute trade-offs, attention | nothing |
| THO-F12 | P3 | S | Quotes and short thoughts beside the long pieces. | nothing |
| THO-F8 | P2 | M | Money Hub: keep a scenario | owner: what is stored, and for whom |
| THO-F9 | P3 | L | Money Hub: tax for countries beyond the UK, Germany and the Netherlands, and services and protections for the 25 places the visitor fills in | official worked examples for each |
| THO-F10 | P3 | L | Money Hub: sourced city budgets | a licence, and someone to keep them current |
| THO-F11 | P3 | L | Money Hub: households, and more than one year | rules and worked examples |
| THO-F13 | P2 | M | **Show less at once.** **The list:** title and one line. **Money Hub:** salary and two cities, then the one answer; currency, payroll and moving costs open when wanted, and a line with no figure is left out. **A year in hours:** the answer and its chart above the sliders, with one group of sliders open at a time | the owner agrees; built with this app's look. The rule is *Show what is needed now* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction) |
| THO-F14 | P3 | L | **Earth through time.** Asked for by the owner, 2026-12-27; described below | the globe moved out of Travel into shared code; map data with a licence that allows it |

## Earth through time (THO-F14)

The globe with a time wheel under it, from Pangaea to today. Turn the wheel and the land moves; stop, and the map
shows what began where. The map is the place to look things up, not a page of text.

- **Two stretches, one wheel.** The land: about 250 million years ago to now. People: the last 12,000 years or so. The
  wheel changes pace between them, or the second would be too thin to touch.
- **Firsts**, one kind at a time: writing first, then farming, cities, metal, money, printing. A pin where the earliest
  known example was found; a tap gives what it is, how old, how sure, and the source.
- **Societies**: when each began and ended, shaded on the map while the wheel is inside those years.
- **Connected**: a country's page in Travel links to what began there, and a pin links to the country, a book or an article.
- **Honest**: "earliest known", with a range of years, never a single certain date. Every pin has a source.
- **First version:** writing only, about ten places, the last 12,000 years on today's map. Moving land comes second.
- **To check before building:** a source for past coastlines that may be used here (GPlates publishes models), its size on a
  phone, and whether the hex globe can redraw smoothly while the wheel turns.

## Cleanups

| ID | Size | What |
|---|---|---|
| THO-C1 | M | Split `MoneyHub.tsx` (about 830 lines): settings, city card, provisions |
| THO-C2 | S | `src/lib/finance/money-hub.ts` holds about 340 lines of fixed text. Move it to its own file |
| THO-C3 | S | The slice colours of Year in hours are written twice |

## Decisions that bind

- Money Hub has no personal data and saves nothing. Its sums are Finance's pure modules in
  `src/lib/finance/`, so a tax rule is written once.
- Monospace body text stays until there are real essays; then one reading face for this section only.

## Not checked

- Money Hub: keyboard, screen reader, dark theme, and the live page signed out.

## Where it is going

- **Home** shows the latest piece.
- **For taste:** Maggie Appleton, Nicky Case, Bartosz Ciechanowski, Gwern.

## Where it lives

`src/features/thoughts/`; pieces use the shared collection system in `src/collections/`. Table:
`supabase/schemas/19_thoughts.sql`.
