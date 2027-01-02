# Theme

Where the site's look is defined. If you want to change a font, a colour or a
shadow, it is one of these.

For the design direction, component recipes and future page work, see
[DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md).

| What | Where |
|---|---|
| The self-hosted font files | `src/theme/fonts.ts` |
| Colour tokens, shadows, radii (light + dark) | `src/index.css`, the `:root` and `.dark` blocks |
| Tailwind's view of those tokens | `tailwind.config.ts` |
| The card look: rounder corners and softer shadows on cards, dialogs and tooltips | `src/theme/cards.css` |
| The dot-matrix look itself | `src/components/dot-matrix/`; the globe is `src/features/travel/globe/` |

## Fonts

Three families, and they do different jobs:

- **Doto** — the dot-matrix display face. Headings, nav, buttons, anything
  rendered through `DotMatrixText`. This is the site's signature.
- **Space Mono** — everything you read: body copy, card text, form fields.
- **Noto Emoji** — emoji the owner picks, printed in the ink around them.

`src/theme/cards.css` changes the shape of things, never a font or a colour.

All are self-hosted: `src/theme/fonts.ts` imports the `@fontsource` files and
Vite bundles them, so nothing is fetched from Google Fonts.

A font is named once, in `src/index.css` (`--font-matrix`, `--font-body`);
Tailwind's `font-*` classes read those. Changing one means two more places:

1. `src/theme/fonts.ts` — imports the font's files
2. `SemanticConstellation.tsx` and `boarding-pass.tsx` — draw on a canvas or a
   saved picture, so they name Space Mono themselves

Changing one without the others is the failure mode this folder exists to
prevent. It had already happened once: `--font-serif` named JetBrains Mono for
months while `index.html` only ever loaded Doto, so every piece of body text on
the site silently fell back to the system monospace default.

## Type

Tailwind's default `text-*` classes hold the scale. The short version:

- **Sizes**: 12, 14, 16, 18, 20, 24, 30, 36, 48, 60, 72. Nothing below 12.
  Tailwind's default `text-*` classes land exactly on this ladder, so the rule
  is simply to use them and never an arbitrary `text-[11px]`.
- **Body is 16px** (`text-base`), secondary 14 (`text-sm`), fine print 12
  (`text-xs`).
- **Display steps down on mobile**: 48 to 36, 36 to 30. Body and small sizes
  stay put.
- **Two weights**: 400/500 normal, 600/700 emphasis. No `font-extrabold`,
  `font-black`, `font-light` or `font-thin` -- except a light weight is
  allowed on display text 60px and above.

The whole site is on the scale. Finance was the exception -- 263 arbitrary
sub-12px sizes and 19 off-scale weights, deferred to the Phase 7 rewrite rather
than fixed by a find-and-replace across a 12,000-line file. The rewrite cleared
the weights, and the sizes came down with it until only `text-[10px]` and
`text-[11px]` were left; those are now `text-xs`.

One thing changed shape rather than size in the process: the globe's overlay
pills read `text-[10px] sm:text-xs`, a deliberate step down on narrow screens.
There is no on-scale size below 12, so the step is gone and they are `text-xs`
throughout. They are `whitespace-nowrap` and absolutely positioned, so
they were the one real overflow risk; measured at 375px they compute to 12px
with no overflow and 82px of clearance between the two.

## Colour and surfaces

`src/index.css` owns the light/dark HSL tokens. `src/theme/surfaces.css`
composes them into the paper page, cards, navigation and dialogs.
`src/theme/charts.css` gives every Recharts chart the same look.

The palette is **Voyager's Chart**: coffee paper and sepia ink by day, the same
chart by candlelight at night. `--ribbon` (ink) marks what is selected, `--seal`
(wax red) the button that acts, `--brass` (gold) rules and marks. The five
section pigments keep their old token names (`sage`, `sky`, `lavender`, `peach`,
`rose`). `AppShell` publishes `data-section` from the route, and links in the
menu, Today's cards and Home's Lately row carry it too. `--section-colour` is the
pigment, for the top edge of a collection card and the menu's icons.
`--section-ink` is the `chart-*` ink beside it, for a filled panel, such as one
with no picture (`.missing-art`), because `card` words on it clear 4.5:1 in both themes:

| Token | Fill | Pages |
|---|---|---|
| `sage` | `chart-1` teal | About, Finance, Recipes, Thoughts, Projects |
| `sky` | `chart-2` blue | Travel, Links, Inventory, Articles, Dev |
| `lavender` | itself, brown | Books, Auth |
| `peach` | `chart-4` gold | Today, News |
| `rose` | `chart-5` claret | Photos, Beliefs, Watchlist, Inspiration |

Every surface on the page is a solid fill with no gradient wash. Whatever floats
over it takes `.glass`, set once in `surfaces.css`. `ambient-card` and
`data-palette` are kept as names for the palest paper.

Words in gold or map blue use `text-brass`, `text-chart-4` and `text-chart-2`,
which Tailwind points at darker inks than the marks.

Decorative palette tokens are separate from `positive`, `destructive` and
`chart-1..5`; colours never replace a status label or calculation. Text, inputs
and popovers have their own contrast tokens in both themes. Reduced motion
disables decorative card movement.

## Radii

`--radius` is 0.75rem, with `xl`, `2xl` and `3xl` set beside it in
`src/index.css`. What each is for is in *Card look* in
[DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#card-look). The card grid sizing and
scroll ownership remain in `src/index.css` and `CardGrid`.
