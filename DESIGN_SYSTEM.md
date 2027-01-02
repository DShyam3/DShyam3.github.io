# Digital Garden — visual design system

Status: the "Voyager's Chart" theme below is the look of every page.

## Adding something new

Start here. Each line says what to use; the linked section says why. If a piece
you need is not listed, look for the nearest page that has one and copy that
before making another.

| You are adding | Use | Rules |
|---|---|---|
| A page or an app | [the template](src/apps/_template/README.md), registered once in `src/apps/portable.tsx`. It brings the frame, menu, search and title | One answer first: [Direction](#direction) |
| A card | `Card`, or `CARD` in Finance | No border, never a card in a card. A box inside one is `bg-well`: [Card look](#card-look) |
| Space | `gap-4 lg:gap-6` between cards, `p-4 sm:p-6` in them | 4px steps only: [Spacing and containers](#spacing-and-containers) |
| A menu, dialog, sheet, message or tip | The shared ones in `src/components/ui`, which are already glass. One made by hand takes the `glass` class and no `bg-`, `border-` colour or `shadow-` of its own | Glass floats, cards stay paper: [Layers](#layers) |
| The main button | `Button` | One red button to a view, the rest quiet: [Palette](#palette) |
| A choice, tab or filter | `SegmentedControl`; in Finance `SEG_BAR` on the page or `SEG_BOX` in a card, with `Seg` | Chosen is ink, never red |
| A heading, words, an amount | `h1` to `h4`; plain text; `font-mono tabular-nums` | Doto for headings, Space Mono for the rest, sentence case, nothing under 12px: [Typography](#typography) |
| A colour | A token: `positive`, `destructive`, `chart-1` to `chart-5`, `brass` | Never a hex value, never red for plain data, except money out: [Palette](#palette) |
| An icon | `@/components/ui/icons` | No other icon package; ESLint refuses it |
| An amount over time | `MonthBars`, `ColumnCard` for up to twelve named columns, or `CellColumn`; `<CellBar />` in Recharts | Amount beside its mark, months named: [Charts](#charts) |
| A share, budget or progress | `BarList`, `CategoryBar`, or a `ticks` row | Drawn against the whole. No pies |
| Totals above their chart | `FigureStrip` | Pressing one draws it |
| Something that stands for a record | `ThingName` in Finance, a link elsewhere | What stands for something opens it: [Direction](#direction) |
| An empty or missing page | One line and the first step; `AsciiArt` if the whole page is empty | Nothing to say, nothing shown |
| Motion | `opacity` and `transform`, under 300ms, off with reduced motion | [Interaction](#interaction-accessibility-and-performance) |

Before it is finished:

1. Look at it by day and by night, at 402, 430, 820 and 1440px.
2. Try a very long name, no rows at all, and a huge amount.
3. Use it with the keyboard alone. Anything pressed is at least 44px on a phone.
4. Run `npm run lint`, `npm run typecheck`, `npm run check:layout -- /your-page`
   and `npx --yes impeccable detect src/`.
5. Say what it does in that app's `docs/<app>/FEATURES.md`.

## Direction

An old, coffee-stained sea chart read on a retro-futuristic instrument: paper
grounds, sepia ink, dot-matrix lettering, gold for rules and one spot of wax
red. The Travel atlas set the colours; the rest of the site follows it.

The owner's words (December 2026), which settle arguments about taste:

- "a old coffee paper (pirates map) look ... and then royal accents like gold
  and red", "largely doing a retro futuristic vibe".
- On what it replaced: "neon looking colours and highlights ... just AI slop",
  and "vibe coded" icons. So: no glow, no gradient fills, no pastel or
  saturated highlight, no second icon family.
- "minimal charts that look nice and also informative".
- "everything is too rectangular ... it should be a bit more rounded".
- "maybe this is too dark", about the first paper, so the ground is light.

Things that carry the theme:

- **Paper, with glass laid over it.** The page is one sheet with a soft stain
  (`paper-grain.svg`), the same on every app. Cards are plain paper in the
  shape that [Card look](#card-look) sets: big corners, a soft shadow, no frame. Only what floats over
  the page for a moment is glass: [Layers](#layers).
- **No decorative bars at the page's edges.** A striped scale bar under the
  header and over the footer was tried; the owner did not like it. One thin
  line is enough there.
- **Play answers the hand, then stops.** The theme dial turns as its cord is
  pulled and settles once. The owner had its extra spin after letting go
  removed: nothing keeps moving once the press is over.
- **Night is the same chart by candlelight**, not a separate design: dark brown
  paper, cream ink, the same gold.
- **Ink is chosen, red is action.** See [Palette](#palette).
- **ASCII engravings** (`AsciiArt`) stand in for illustrations, few and large:
  the galleon on Home and the loader, the sea serpent on 404 and error pages.
  Never inside a card: a treasure chest on an empty Asset allocation card looked
  poor to the owner and was removed. Each was matched to Space Mono's own
  letter shapes, so it is only right in that face at line height 1. Draw a new
  one the same way; three or four lines of slashes looked poor and was rejected.
- **One icon set.** `src/components/ui/icons.tsx` wraps Pixelarticons, and
  ESLint refuses any other source. Emoji the owner picks print in one ink
  through Noto Emoji. Brand logos keep their own colours.

**Show what is needed now; the rest comes when it is needed.** The owner, 26 December 2026: "functional ui and
ux and showing only what is needed and slowly as things come up instead of showing everything at once". For every
app, page, card and form, those not built yet included:

- **One answer first.** A page opens on the one thing it was opened for, in the first screen of a phone. What
  supports it follows, and the detail opens on a press.
- **Nothing to say, nothing shown.** A section with no content for now is left out, heading and all. The exception
  is a page that is empty altogether, which says so and offers the first step.
- **It comes up when it matters.** A bill due, a warranty ending or a job that failed shows itself, then goes when
  dealt with. Not a permanent card for something that is fine.
- **Say a thing once.** The same rows never appear twice on one page in two forms.
- **A long list starts short**: about five rows, then "Show all" with the count. Inventory is the exception: it is
  browsed like a catalogue, so the owner wants it all there to scroll.
- **Controls arrive with their use.** Filters behind one button, edit and delete inside the opened card, extra
  fields under More.
- **Hidden is not lost.** What is folded away has a named, visible way in, works by keyboard, and stays open or
  closed as it was left. A warning, an error, an amount owed or old data is never folded away.

**Say it with the interface before saying it in words.** The owner, 26 December 2026: "I don't like adding too much
text when something can be also said with ui / ux". Before writing a sentence, try these in order:

1. **Place and grouping.** What sits together belongs together; the biggest figure is the answer.
2. **State.** A tick, a fill, a bar, a faded row or a disabled button says done, how much, later or not yet.
3. **A picture or a mark** the owner knows: a logo, a flag, a cover, an icon with a one-word label.
4. **Motion** that shows where a thing went.
5. **One or two words.** Then a fragment. A sentence is the last choice, and goes behind an `InfoTip`.

An icon alone still needs its accessible name, colour is never the only sign, and money owed, errors and anything that
cannot be undone keep their words.

**What stands for something opens it.** The owner, the same day: a connected site "is what makes the difference in
UX". A name, a total, a chip or a section heading that has a page, a card or a list of its own is pressable wherever it
appears, and lands on that exact thing, not on the front page of its app. Back returns to the same place. In Finance
use `useThings()`; elsewhere, the record's own address. A private thing is never named on a page a visitor can read.

**Every view has one thing seen first.** The owner, 27 December 2026: "I want visual hierarchy". Three levels, and no more:

1. **The answer**: one to a view. The largest figure, title or picture, with the most space round it.
2. **What supports it**: smaller, in cards that look alike.
3. **The detail**: 12 to 14px and quiet, or folded away.

Set the levels apart by size first, then space, then weight, and colour last. Each level differs from the next in at least
two of those: a heading one step bigger in the same weight and colour is not a level. Two things of the same size side by
side say they matter equally, so use that only when they do. The test: blur the page or step back from the phone, and the
answer should still be the first thing seen.

**Keep the original fonts, on every page.** Doto and Space Mono are part of the
site's identity, and a refresh must not swap either for a general sans-serif.

## Card look

The owner's choice for the whole site, made on 22 December 2026 from a reference
picture. Finance had it first; since 23 December 2026 every section has it. Where an
older part of this file says otherwise, this section wins.

It changes the **shape** of the widgets and nothing else. Colours, fonts, light and
dark are the site's own, the same on every page. Finance was first built with grey,
white, black pills and the system font, and the owner took that back on 23 December
2026: "I just wanted the look of the widgets to change not the colour and theme".

What it is: cards with big round corners and a very soft shadow, one idea to a card
(a big figure, a small quiet label, one action), pill buttons, and colour that means
something: [Colour on every page](#colour-on-every-page).

| Part | Rule |
|---|---|
| Tokens | Radii and shadows are in [src/index.css](src/index.css), the shadows mixed from `--foreground` so both themes follow. [src/theme/cards.css](src/theme/cards.css) puts them on `.surface-card`, dialogs and chart tooltips, and keeps the frame round the page (top bar, side rail, footer, search dock) at its own smaller corners |
| Card | `rounded-2xl bg-card shadow-card`, or filled for a headline tile ([Colour on every page](#colour-on-every-page)), no border: `CARD` in [ui.tsx](src/features/finance/next/ui.tsx) for Finance, `Card` in [card.tsx](src/components/ui/card.tsx) or those three classes elsewhere. A border is for a state only, such as a service that is down or the top of a ranking. No corner brackets, no double frame. An item in a collection has the 16px corner and keeps its section's colour along the top edge |
| Space in and round a card | See [Spacing and containers](#spacing-and-containers) |
| Box inside a card | `WELL`: `rounded-xl bg-well`, or `bg-positive/10` where it holds money in. Never a card on a card, never a bordered box in a bordered box |
| Buttons and pickers | Pills. One filled pill (`bg-seal`) to a view, the rest quiet |
| Row of choices | `SEG_BOX` in a card, `SEG_BAR` on the page, with `Seg` inside. The chosen one is filled |
| Section menu | The filled pill marks the section; the sub-menu marks its page with a quiet pill, so there is one filled pill in the menus |
| Forms and details | `PillCardContent` in [pill-card.tsx](src/components/ui/pill-card.tsx). Opens centred in the middle of the viewport (and centred in the visible strip above a phone's soft keyboard), matching `DialogContent` elsewhere on the site: 180ms `transform` (`scale(0.96)` → `1`) and `opacity` entrance, plain fade with reduced motion. Why, in the owner's words (January 2027): "all these pop up cards should open in the middle of the screen throughout the website? To make it easier to view" |
| Calendars | One look for all of them, from [parts.tsx](src/features/finance/next/calendar/parts.tsx): `MonthHead`, `WeekDays`, `DayFace`, `DayMarks`, `Strip`, `Key`. [MoneyCalendar.tsx](src/features/finance/next/calendar/MoneyCalendar.tsx) and [LeaveYear.tsx](src/features/finance/next/income/LeaveYear.tsx) differ only in what a day holds, and [date-range-picker.css](src/components/ui/date-range-picker.css) follow the same rules. Watchlist's week, month and diary hold titles and posters, so they draw their own days to the same rules: no box round a day, the weekday names centred over it, the number in the middle of the top, today a filled circle, the picked day outlined. Never draw a day by hand in Finance. Why, in the owner's words (December 2026): "all the calendars throughout should look the same? I don't like how this has a blue dot in the corner and how it is different" |
| Days that belong together | One bar in one tone, round at both ends of every row it is on, and at the end of the month too. No darker pill inside it, no dot on it, no flat edge. Leave takes in the weekends and bank holidays it runs into, a bank holiday alone is a day off like any other, half a day is a lighter pill of its own, and what is picked is an outline on top. Why: "I don't like the sharp start on the calendar and all the individual pills within another coloured pill doesn't seem seamless" |
| Marks in a day | The number is always in the middle of the day, the same size and in the same place whether the day is empty or full. What lands on the day sits in a row under it: up to three logos in one stack, the first on top, and what is only expected at half strength. Pay and bills come first, then the shops paid that day, each once. Initials show only for a bill that is late, or where no bill that day has a logo (December 2026: "a logo (only when known) of the first three per day"). Nothing covers the number and it never moves to a corner. Today is a filled circle. Why, in the owner's words (December 2026): "I don't think this 23 on the side is the one. Doesn't look good and is hard to read on the calendar" |
| A day that opens | A bubble grows out of the day's number and stays joined to it by a neck, over the page dimmed to 70%: [DayBubble.tsx](src/features/finance/next/calendar/DayBubble.tsx). About 0.3s to open and 0.2s to close, one spring, rows fading in after the box; with reduced motion it only fades. It never leaves the calendar's sides, and it goes under the day where there is no room over it. The month itself slides a little the way it was turned, never flips. Why, in the owner's words (December 2026): "This is a nice feature" and "Our one is close could do with a more fluid animation", of a video of another app |
| Amounts | Never broken inside the number, at any width from 320px. Two headline figures sit side by side on a phone through `Tile`, whose figure follows the width of the tile itself, so four across an iPad fit as well as two across a phone. A sum is one piece: its minus, pound sign and pence never go on lines of their own (December 2026: "the - sign and the numbers are on different levels which should not be the case"). Check at 430 and 440px too: the owner's phone is that wide, and a break at `min-width: 420px` was missed by checking 375px alone |
| A view choice | A tab, filter or sort goes in the address through `useChoice` ([useChoice.ts](src/hooks/useChoice.ts)), and its key in `VIEW_KEYS` ([last-address.ts](src/lib/last-address.ts)), so it is there on coming back. Never typed text, a name or an amount. An app's own tabs link with `tabLink` ([useScrollPlace.ts](src/hooks/useScrollPlace.ts)), and a list that scrolls inside its page carries `data-page-scroll`. Why, in the owner's words (December 2026): "The page should start remembering stuff" |
| Long lists | Payments, shops and tax stay dense tables, inside one card. A row is not a card |
| Scroll bars | One for the whole site, drawn by [index.css](src/index.css): a slim pill in the border ink, no track, darker under the pointer. It needs no class. Never set `scrollbar-width` or `scrollbar-color` on a box, because Chrome then ignores the shared look; `scrollbar-hide` is for a row of tabs or filters that is swiped. Touch screens keep their own bar |
| Rows that open | One way on every page: `OpenRow` in [ui.tsx](src/features/finance/next/ui.tsx). Rows sit in one card with a hairline between them: mark, name, a quiet second line, the figure, then the chevron at the right edge. Down means it opens here, in a `bg-well` box under the row; right means it leads to a card or a page. The row itself is never tinted, and each one opens and closes by itself. Pills inside the box are `bg-card`. A card over the page is for a thing with its own history, such as one account or one payment, and for forms. Why, in the owner's words (December 2026): "change some of the other responses I have given on others so everything is cohesive throughout the page", then "And the app" |
| Forms in a card | Ask only what the app cannot work out: for a bill found at the bank, its name, amount, category and how often. What the bank already says is filled in and not asked. Everything else sits behind a More line, built from the pieces in [form.tsx](src/features/finance/next/form.tsx): the line shows the answer inside it, and says "Needs fixing" when something in there is wrong. An amount a figure is worked out from is either required or, left blank, kept as not known; it is never saved as £0. A name left blank takes the suggestion shown in its box. Why, in the owner's words (December 2026): "why do I need last known paid date etc on here that should all be auto handled" and "some of the inner menus can be way more simplified". Where the app guesses, such as which payments are one subscription, there is a way to say so by hand. [BillCard.tsx](src/features/finance/dialogs/BillCard.tsx) is the pattern; bank account, debt, holding, budget line and Your setup follow it |
| Cards that narrow each other | [SpendingPage.tsx](src/features/finance/next/spending/SpendingPage.tsx): pressing a bar or a row narrows every other card, pressing it again lets go. A card is never narrowed by its own pick, so the other choices stay in reach. What is picked is named in the line under the figure, with "Show all" to let go of it. No pill floats over the page for it. Why, in the owner's words (December 2026): "when I click one of the categories why does another pill show up" |
| Pages inside a section | Spending has no row of sub tabs. Each page inside it opens from the part it belongs to and has a back link over its title |
| Bar charts | Bars in the colour of what they count (`ink` on `MonthBars`; quiet brown where it has none), with the current or chosen one in ink; a month that has not happened yet is paler. Two or more series keep the `chart-*` colours. Guide lines and the budget line are solid hairlines, never dashed or dotted, and every month has a name that can be read at 440px. Money by month is `MonthBars` in [pieces.tsx](src/features/finance/next/links/pieces.tsx), on every page. Why, in the owner's words (December 2026): "I don't like this graph and the months not visible, the dotted line for the y axis doesn't look to nice" |
| Amber | `chart-4`. There is no `warning` colour; `bg-warning` draws nothing |

The chart rules below, the 4px grid, the 12px floor, the 4.5:1 text contrast and
the 44px touch target all still apply.

## The design vocabulary

### Layers

What is above what, as the owner asked on 27 December 2026, and as they chose on 1 January 2027 after seeing both on real pages: "Let's do the glass everywhere", meaning every menu and dialog.

| Layer | What | Surface |
|---|---|---|
| Ground | The page, a map, a picture | `bg-background` with the grain |
| Content | Cards, lists, forms, figures | Solid `bg-card`, `shadow-card` |
| Resting | The header, side menu, toolbars | Solid `bg-popover` or `bg-card` |
| Floating | Menu, dialog, sheet, message, tip, the card over a map, a chart's readout | `glass`; under a dialog or sheet the page is dimmed too |

The rules for glass, all kept in one class, `.glass` in [surfaces.css](src/theme/surfaces.css):

- **Never on a card, a list or a form on the page.** Glass says "this will go away".
- **Words come first.** Small text keeps 4.5:1 over any page, even pure black by day or pure white by night. That is what
  sets how clear the glass is, 68% paper, and why its greys and reds are a step stronger.
  [glass.test.ts](src/theme/glass.test.ts) does the sum for the text inks and fails if either moves. Words in
  `text-chart-1`, or any ink thinned with `/60`, are not covered: do not put them on glass. It also keeps the blur in that one file.
- **No glass on glass.** A menu or tip over a dialog or another menu is 94% paper. Boxes inside a dialog are solid.
- **No solid patches in it.** To clear room over words, fade them with a mask, as `DetailSynopsis` does. A bar that stays
  put while the dialog scrolls under it is `bg-popover` with round corners.
- It turns to plain paper when someone asks their device for less transparency or more contrast, and in a browser
  without blur. Every dialog dims the page by the same amount.

### Full-bleed hero

The owner's idea of 27 December 2026. Built on a trip's page only (`TripHero`). Show the owner that one before a second.

A picture, map or colour field that runs to both edges of the screen, under the navigation, with the page's one answer on it.

- **Only where the picture is the point**: a trip, a book, a film, a dish, one photo, or the front page. Not Finance, Dev,
  a list or a form, where the answer is a figure and a hero pushes it down.
- **At most half the height of a phone screen**, so what comes next can be seen without scrolling. One to a page.
- On it: a title, one line and one action. Text keeps 4.5:1 over the brightest part of the picture, because the words
  sit on a strip of solid paper under the picture's edge, never on a shadow or a fade.
- The picture keeps its space while loading, comes in a phone size and a large size, and a missing one leaves an ordinary
  title, not an empty band.
- It keeps clear of the notch and the home bar, and does not move with scrolling when reduced motion is on.

### Bento layouts

Bento describes the composition: differently sized cards grouped into a clear,
aligned grid. A large card answers the main question; smaller cards support it.

- Give each dashboard one dominant card or visual.
- Use wider cards for charts and prose, compact cards for a single metric.
- Align edges and use consistent gaps; avoid making every tile equally loud.
- Let content set the required height. Do not clip text to force symmetry.
- Keep collection grids uniform where comparing covers or objects is the task.
  A library does not need an irregular magazine layout to share this design.
- On narrow screens, stack in reading order: summary, supporting information,
  then actions or detailed records.

About uses a fixed-height workspace with card-contained scrolling. At widths
of at least 1280px and heights of at least 700px, portrait and introduction sit
above the combined experience/education timeline; projects span both rows on
the right. Below either threshold, an About / Experience / Projects button
group selects one card, with the portrait inside the introduction. At heights
of 600px or less, the whole selected card scrolls so headings and controls
cannot consume the available content space. Scroll regions are keyboard
focusable; narrow timeline admin actions sit below their text. The experience
card is an inline-size query container: entries use two equal columns at a card
content width of 34rem or more, otherwise one. Newest-first order runs across
each row, with scrolling contained in the existing card.

### Soft minimalism

Soft minimalism provides the restraint: warm foundations, comfortable spacing,
simple controls, fine borders and a clear reading order.

- Keep the existing content and personality; simplify its presentation.
- Use whitespace to group related information before adding another divider.
- Prefer one obvious primary action per card or dialog.
- Make selected states visible through a fill and text treatment, with an
  appropriate programmatic state such as `aria-current` or `aria-pressed`.
- Give every page visible colour: [Colour on every page](#colour-on-every-page).
- Avoid decorative empty panels, excessive all-caps labels and icon-only
  actions whose purpose is unclear.
- No floating corner FABs over the shell frame: the pinned footer and command
  bar own the bottom edge, and navigation/search already live in the rail and
  header.

### Plain fills

Every page, card, tile, menu and dialog has one solid colour. A gradient is
allowed only where it is a picture of something: the shade that keeps words
readable on artwork, the spine of a book, the map looks' colour chips.

- A tile with one large figure (`.gradient-metric-tile`, an old name) is pale
  paper that fades into a dot grid. One figure, a label, at most one line under
  it. Two in a view at most.
- Dialogs and menus are glass: [Layers](#layers).
- Colour never carries status alone; a word says it too.

### Spatial UI

Spatial UI places controls around a visual that helps explain the content.
Travel's map is the clearest application: the map remains the focal point,
while selection, counts and details sit nearby.

Use this selectively. A realistic bedroom, anatomy model or 3D object would add
little to a book list or transaction table. Future depth should support an
existing task, remain usable with a keyboard and work without 3D effects.

### Instrument panels

The instrument register is for pages where the subject is *measured* — a
portfolio, a sync, a route, a map. It treats a panel as a readout: a frame with
corners, a rail of labelled figures, a dominant object the figures describe.

- **One instrument surface per page.** It is the dominant card in the bento,
  not a new default for every tile. A book list is not an instrument.
- **The frame is drawn, not filled.** A hairline rule, a tick
  rail — `1px` marks at low opacity over the existing dark card fill. No new
  heavy chrome, no nested boxes three deep.
- **Figures are tabular and fixed.** `font-variant-numeric: tabular-nums`,
  consistent decimals, unit suffixed and never omitted. A column of figures must
  align on the decimal point; that alignment is the whole effect.
- **Every readout maps to a computed value.** This is the hard rule. The
  references are full of decorative telemetry that means nothing — spark bars,
  packet counts, orbit numbers. Here a number that looks like data *is* data,
  computed from rows per `AGENTS.md`. If a panel needs a filler figure to look
  right, the panel is the wrong size. Delete the slot, do not invent a metric.
- **Decorative marks are `aria-hidden`.** Brackets, ticks, grid lines and the
  rails between panels carry no meaning and must not reach a screen reader.
- **Dark is a mode, not a section.** The instrument look lives on the existing
  dark tokens. Do not hard-code a dark panel into the light theme; a panel that
  only works on one theme has not been designed, it has been screenshotted.
- **Wireframe only where it explains.** Travel's globe already earns a mesh.
  A wireframe added to a page that has no spatial subject is costume.

What is explicitly **not** borrowed: 8–10px uppercase labels, text below 4.5:1,
low-contrast grey-on-grey panel copy, multi-column figure walls that no one
reads, and any readout that exists to fill space. The references fail contrast
throughout — they are stills, not interfaces that anyone has to use.

## Palette

**Voyager's Chart.** The HSL variables in [src/index.css](src/index.css) are
authoritative; this table says what each is for.

| Token | Day | Night | Use |
|---|---|---|---|
| `background` | `42 54% 87%` | `28 38% 8%` | The sheet, with `paper-grain.svg` over it |
| `card` / `popover` | `45 70% 93%` / `45 76% 95%` | `30 36% 12%` / lighter | Plates, menus |
| `foreground` | `27 48% 12%` | cream | Ink |
| `seal` | `3 69% 32%` | `4 56% 38%` | The one action that matters (default `Button`), the active mark |
| `ribbon` | ink | cream | The selected tab, filter or page. Selected is never red |
| `brass` | `37 69% 34%` | gold | Rules and marks. Words use `text-brass`, a darker ink |
| `well` | `42 48% 85%` | `30 33% 16%` | A box inside a card |
| `track` | palest paper | near black | The empty part of a meter |
| `chart-1` | teal `174 35% 27%` | `176 38% 44%` | Money in, good |
| `chart-5` | claret `3 69% 32%` | `7 62% 60%` | Money out |
| `chart-4` | gold `37 69% 34%` | `43 62% 60%` | Drawn from savings, warning |
| `chart-2` | map blue `216 34% 46%` | `212 38% 60%` | A second series beside those |

The chart inks were run through a palette validator on 21 December 2026. By day
and night every neighbouring pair can be told apart, with and without colour
blindness, and all clear 3:1 on a card. They fall short of its saturation and
lightness bands on purpose: matte ink is the look, so a series is always named
in words as well.

`sage`, `sky`, `lavender`, `peach` and `rose` are kept as names for section
pigments (sea green, ink blue, sepia, ochre, wax red).

**Selected is ink, action is red.** Whatever is chosen in a row (a tab, a
filter, a view, a page) is `bg-ribbon text-ribbon-foreground`. The button that
does something is `bg-seal text-seal-foreground`. A second row of tabs directly
under the first uses a plain card pill, so two ink pills never stack.
`SEG_ON`, `PillSwitch`, `SegmentedControl` and `Button` already follow this.

Keep `positive`, `destructive`, and `chart-1` through `chart-5` separate from
decorative accents. A rose photo card is not an error; a sage account card is
not proof of a healthy balance. Labels, signs and explanations convey meaning.
Charts must preserve series identity when their data is filtered or reordered.

### Colour on every page

The owner, on 2 January 2027, of an Income page drawn in brown on cream: "this is
lacking some colour in general. I dont like any ypage without muchg colour".

- **A page's headline tiles are filled.** `Tile`, and Watchlist's `MetricTile`,
  take `ink`: `bg-positive`, `bg-chart-1`, `bg-chart-2`, `bg-chart-4` or
  `bg-chart-5`. The words turn to `card`, which clears 4.5:1 on all five (day
  9.84, 6.75, 4.74, 4.64, 8.30; night 6.44, 4.91, 5.29, 8.19, 4.68). One flat ink to a tile; still no gradient, glow or pastel.
- **A colour keeps its meaning down the page.** On Income, take-home is green, tax
  claret and pension blue in the tiles and again in the split under them.
  Take-home's month bars are teal, the other money-in ink, because the chosen
  month's ink does not show beside green.
- **Claret fills a tile only for money out.** It is also the colour of the main
  button, which is told apart by being a pill.
- **A small box inside a card may be tinted** `bg-positive/10`, with its figure in
  `text-positive`.
- **Each app has a colour**, and wears it where there is nothing else to show: an
  empty picture (`.missing-art`), its menu icon, its card on Today and its part of
  Home's Lately row. They are in [the theme's README](src/theme/README.md). Gold
  reads as brown on a large panel, so no app with a wall of cards has it. At night
  an empty picture is a deeper mix, because a wall of the pale night inks is pink.
- **Spending is gold and money put away is teal**, in Today's month strip, Cash
  flow and Spending's bars. A budget category takes its colour from its place in
  the owner's list (`categoryInk`), never claret, which means over budget.
- **The large cards stay paper**, so the filled tiles and the charts stand out.
- **Chosen is still ink**, and each colour is still named in words.

### Text contrast floor

`muted-foreground` is the quietest text colour there is. The text tokens
(`foreground`, `muted-foreground`, `primary`, `positive`, `destructive`) clear
4.5:1 at full strength on every neutral surface (`background`, `card`,
`popover`, `secondary`, `muted`, `accent` and their tints) in both themes; an
opacity modifier is what takes them below: `text-muted-foreground/70` on a
`bg-muted/20` row measured 3.2:1, `opacity-60` on an unreleased calendar card
4.4:1, and chart ticks at `fill: currentColor; opacity: 0.5` 3.3:1.

- Never dilute text with opacity: no `text-<token>/<n>`, no `opacity-*` on an
  element that holds text, no `opacity` on a chart tick or label. To make text
  quieter, change its token to `muted-foreground`; to dim an item, dim its
  artwork (`[&_img]:opacity-60`), mute its title, and say its state in words.
- Text on a filled token uses that token's `-foreground` (`bg-positive
  text-positive-foreground`), never `text-white`: white on dark `positive`
  is 2.50:1. A filled `Tile` is the exception: its words are `card`.
- `text-foreground/70` and above is the one dilution that passes (5.35:1 worst
  case, light). Use `muted-foreground` instead of going lower.
- Exempt: decorative icons (empty-state glyphs), disabled controls
  (`disabled:opacity-50`, unreleased episodes that cannot be marked), and
  hover-only brightening of text that already passes.
- Chart axis ticks and reference labels use
  `fill: 'hsl(var(--muted-foreground))'`.

Measured from the tokens (WCAG ratio, day / night):

| Surface | `muted-foreground` | `primary` | `destructive` | `positive` |
|---|---|---|---|---|
| `background` | 7.49 / 7.93 | 6.66 / 10.19 | 6.12 / 6.91 | 7.89 / 7.24 |
| `card` | 8.71 / 7.05 | 7.74 / 9.06 | 7.12 / 6.15 | 9.18 / 6.44 |
| `popover` | 9.33 / 6.34 | 8.29 / 8.15 | 7.63 / 5.53 | 9.83 / 5.79 |
| `well`, `muted` | 6.96 / 6.15 | 6.19 / 7.90 | 5.69 / 5.36 | 7.34 / 5.62 |
| `accent` (hover, focused menu item) | 6.39 / 5.20 | 5.68 / 6.68 | 5.23 / 4.53 | 6.74 / 4.75 |

Words on `seal` are 7.89 / 6.43 and on `ribbon` 13.35 / 12.37. Chart inks clear
3:1 on a card, which is enough for a mark and not for words: `text-chart-2`,
`text-chart-4` and `text-brass` resolve to darker inks for that reason.

A tinted chip that carries its own colour as text keeps its fill at `/10`, and
is never stacked on a row tinted the same way.

## Typography

| Role | Typeface | Treatment |
|---|---|---|
| Signature headings, navigation, dot-matrix labels | Doto | Existing `DotMatrixText` sizes and weights |
| Body, card descriptions, form text | Space Mono | Existing body stack; comfortable line spacing |
| Figures and aligned data | Existing monospace stack | Tabular numerals, consistent decimals and units |

Use the Tailwind `text-*` ladder documented in [src/theme/README.md](src/theme/README.md). Secondary
copy is generally 14px, fine print 12px, body copy 16px. Preserve existing
display scaling instead of inventing tiny captions to make a card fit.

**The type scale.** The owner asked for a solid one on 27 December 2026. Each size has one job:

| Size | Class | Job |
|---|---|---|
| 12px | `text-xs` | Labels, dates, fine print. The smallest there is: `src/theme/type-floor.test.ts` fails anything under it |
| 14px | `text-sm` | Rows, second lines, buttons |
| 16px | `text-base` | Reading, form boxes, a card's heading |
| 18px | `text-lg` | A section's heading |
| 24px | `text-2xl` | A figure in a card, a dialog's title |
| 36px | `text-4xl` | The answer: one to a view |
| 48px and up | `text-5xl` and up | A hero or the front page only |

- No more than four sizes in one view. If a fifth seems needed, change weight, colour or space instead.
- `text-xl` (20px) and `text-3xl` (30px) sit too close to their neighbours to read as a level. Existing ones may stay; new
  work does not use them. No size in square brackets, such as `text-[11px]`.
- Two weights in one card: regular and bold. Line height is the one that comes with the class.
- Page titles in Doto keep the sizes `DotMatrixText` gives them.

When a label is too long, wrap it or change the layout. Do not solve density by
shrinking the whole interface or silently cutting off important information.

**Explanations go behind an ⓘ, not under the heading.** The owner does not
read paragraphs on a page, so a page shows headings, labels and figures, and
the explanation is one tap away (`InfoTip`):

- No description paragraph under a section or card heading. A heading that
  needs explaining gets an `InfoTip` beside it, never inside the `<h*>` (its
  label would join the heading's name).
- How a figure is worked out, where data comes from, ordering rules and what
  each button does: `InfoTip`, two or three short sentences or a list.
- A note beside a figure is a fragment of 8 words or fewer
  ("£1,922 taxed via your tax code"); the reason goes in the `InfoTip`.
- Empty, loading and error states: one short sentence. Say what happened, not
  why or how to work around it, unless the fix is the user's to make.
- A dialog description is one line. A confirm that destroys data keeps its
  "This can't be undone."
- Never hover-only: `InfoTip` opens on click, tap and Enter, as a drawer on a
  phone.

**No uppercase labels.** Labels, tabs, dates and headings are sentence case,
without added letter spacing. The owner's name on Home and the city codes on a
boarding pass are the exceptions. Section headings are Doto; a record's own
title stays in Space Mono.

## Surface and component recipes

| Component | Treatment | Implementation |
|---|---|---|
| App canvas | Coffee paper with a soft stain, the same for every route | `AppShell`, `paper-grain.svg` |
| Middle card | Quiet tint, fine border, 24px corners around each route's content; frameless below 768px | `AppShell`, `app-frame` |
| Ordinary panel | Plain paper, soft shadow, no border | `Card` / `surface-card` |
| Focal panel | The palest paper, otherwise an ordinary panel | `ambient-card` or `Card` with `data-palette` |
| Collection card | Consistent image ratio, tinted text area, modest hover lift | `item-card`, `card-body` |
| Cleaned card image | Product shots and logos sit on the theme, never on a white square: a cut-out copy on a softly lit muted stage with a drop shadow; a shot that cannot be cut safely (white on white, a large opening) on a plate of its own backdrop colour, dimmed with the picture in the dark theme; a one-colour logo inverted on the theme it would vanish into | `media-stage`, `media-cutout`, `media-plate`, `logo-tone-*`; `lib/images/image-cache.ts` |
| Finance mark | One rounded-square tile for every payment, bank, bill and employer, never a circle: brand icons are full squares and a circle clips their corners. Only logos carry colour; initials and signs are grey. Money moved between the owner's own accounts wears the bank's logo, not an arrow | `MerchantAvatar`, `MARK_SHAPE`; `lib/finance/payee-mark.ts` |
| Navigation | Ink block on the current page with a wax-red mark | `WorkspaceRail`, `NavMenu` |
| Filters | Compact toolbar: primary facet select, search with a clear button, Filters popover whose trigger counts facets moved off their default, sort select | `FilterBar`, `CollectionPage` (sort) |
| Explanation | An ⓘ beside a heading or figure that opens its explanation: popover on a pointer, drawer on a phone; 16px icon with a 44px touch target | `InfoTip` (Discover parts, Take-home by income slice) |
| Toolbar panel | A small panel opened from a toolbar button: a bottom drawer on a phone, a popover anchored to the button elsewhere, scrolling inside itself. Use it rather than writing the Drawer/Popover switch again | `ResponsivePopover` (Filters, Links' failing-links panel) |
| Finance summary | Large actual figure, explanation, optional secondary figure. Used on Debts and Student loan; Today has none | `SurfaceHero`, `finance-hero` |
| Dialog | Glass over a dimmed page; `glass-dialog` sets its size and insets | `DialogContent`, `glass` |
| Choice menu | Every pick from a fixed list opens the site's own menu, never the browser's: the system popup ignores the theme and the owner rejected it (November 2026). No `<select>` is left in `src`. 44px trigger on a coarse pointer; an empty choice ("None", "All") is a sentinel value mapped back to `''`, since a menu item cannot be valued `''` | `Select` |
| Name picker | A field that offers names already used and takes a new one: a searchable popover list with an Add “name” row, never a `<datalist>`, whose popup is the browser's | `FranchisePicker` |
| Travel | Map framed as the main visual, separate readable list | `travel-map-col`, `travel-sidebar` |
| Travel map marks | Outline visited countries along their borders and coastlines. Reserve marked hexes for cities so country interiors retain their terrain in every appearance. | `DotMatrixGlobe` |
| Map pins | The map is the picture, so a pin stays small: 28px with a photo, 12px as a dot without one, 20px when the dot holds a count. Never a large blank disc (the owner turned down 40px ones, January 2027: "too large"). The tap area stays 44px | `plannerOverlay.ts` |
| Travel map appearance | Keep the star field behind the globe. Classic pairs parchment by day with bronze and teal at night. Keep the appearance menu short with labelled hex swatches. On the Satellite globe, give live daylight its own switch so the same imagery works with or without sun tracking. | `DotMatrixGlobe`, `DropdownMenuRadioGroup` |
| Figure tile | Pale paper with a dot-grid fade and one large `NumberFlow` figure | `.gradient-metric-tile` in `src/theme/motion.css`, used by `SurfaceHero` and `FactCards` |
| Instrument panel *(planned)* | Dark card, hairline rule, tabular readout rail | Not built — extend `ambient-card`, do not fork `Card` |
| Readout rail *(planned)* | Label above figure, tabular numerals, unit always shown | Not built — compose from `MetricProgress` and existing figure styles |

### Spacing and containers

One set of steps for the whole site. Why, in the owner's words (December 2026): "And
these seem very close. I think we should also create a standard spacing and containers
etc style guide for this", then "And this is not just for finance but throughout the
website right?"

| Step | Class | Where |
|---|---|---|
| 4px | `gap-1` | Things packed as one: the cells of a heatmap, the rows of one list |
| 8px | `gap-2` | Things that belong together: an icon and its word, pills in a row, a figure and its label |
| 16px | `gap-4` | Between cards, and between the parts inside one, on a phone |
| 24px | `lg:gap-6` | Between cards once there is room |
| 32px | `space-y-8` | Between whole sections of a page that each have a heading of their own |

12px (`gap-3`) is for the parts of one row, such as a mark, a name and an amount. Never
between things stacked on each other: that is 16px, or 8px in a list. After a hairline it
is 16px (`border-t pt-4`), or 8px above a total or a row of a list. A row with
a hairline and its own padding both ways (`border-t py-3`) keeps 12px. There is no 20px step.
A row that can wrap says `gap-x-3 gap-y-2`: once it wraps on a phone its parts are stacked, so
they take 8px. A step of 24px always starts at 16px: `gap-4 lg:gap-6`, never `gap-6` alone.
An icon chip under 44px tall, such as a score or a runtime, packs its icon and word 4px apart.
Poster grids set their gap in CSS: 16px, 24px from 640px outside the Watchlist, and 12px for Discover on a
phone and for the Watchlist in a short window, where the height is what runs out.

| Container | Padding |
|---|---|
| Card | `p-4 sm:p-6`: 16px on a phone, 24px from 640px |
| Card that is a list of rows | `px-4 sm:px-6`, the rows bring their own height |
| Small tile, or a box inside a card (`bg-well`) | `p-3` or `p-4` at every width. A card as wide as the page is not a tile |
| Card over the page (`PillCardContent`), dialog or sheet | `p-4 sm:p-6`. A `DialogContent` that pads its own parts says `p-0 sm:p-0`; `p-0` alone keeps the 24px |
| Page | 16px at the sides on a phone, from the app shell. A page adds none of its own, or its cards start further in than the row above them. A list that scrolls inside a page takes `-mx-4 px-4 md:mx-0 md:px-0`, so its shadows are not cut off |

- A Finance page is `STACK` in [ui.tsx](src/features/finance/next/ui.tsx). `Card`, `CardHeader`, `CardContent` and `CardFooter` in [card.tsx](src/components/ui/card.tsx) have the padding built in.
- Under a page's title the order is the same everywhere: title and the round buttons on the first row, then the page's own buttons, 8px below. The round buttons never move from page to page.
- This holds for every app, page, sub page, sheet and form, those not written yet included. Two checks see to it, since the owner asked that "all future changes" meet them (23 December 2026):
  - `src/theme/card-spacing.test.ts` reads every component and fails a `bg-card` card with other padding, or 24px of it on a phone; 12px between stacked things, in a row that wraps, or passed into a card that stacks its contents; 24px between things on a phone; 32px in a grid; 16px between cards on a wide screen; anything but 16px or 8px after a hairline; any 20px step up or down; a `Button` whose icon has a margin on top of the button's own 8px; and a grid with no `grid-cols-1`. In the CSS files it looks only for a 20px step, a 12px stack and other padding under a top border. It runs before each deploy, so those cannot go live. A small tile that keeps 16px or less on a wide screen is counted in its `TILES` list.
  - It does not see: cards that sit in a plain wrapper of their own, so their list still needs `lg:gap-6` by hand; 20px at the sides (`px-5`); a CSS `gap` set apart from the rule that makes the stack; or a dialog's own parts when it says `p-0 sm:p-0` and pads them itself.
  - `npm run check:layout` opens every page 402px, 320px, 820px, 1024px and 1512px wide (touch, except the last two), and at 402px presses the page's buttons and cards, closes what opens and names what it could not press. It fails when two buttons cover each other, a button is cut off at the side, or anything is wider than the screen. It does not see clipped text. It finds the pages itself and uses invented rows. It is run by hand, before shipping a change to `src/`, once as it is and once with `-- --larger`; add `-- /travel` for one app.
- A grid that gets its columns from `sm:` up still says `grid-cols-1` below it. Without it the one column is as wide as its longest word or button, and pushes the row off a phone.
- Hide a table from sight inside a `<div className="sr-only">`, never with `sr-only` on the table itself: a table ignores the 1px width and makes the page wider than a phone.
- A box that is meant to scroll sideways says so with `overflow-x-auto`, or `data-scroll-x` where the class is in CSS. Any other sideways scroll fails the check.
- A row of tabs stays on one row on a phone, at the standard display size. Under 640px the Watchlist's tabs share the width and drop their icons (`flex-auto px-1 sm:flex-none sm:px-4`); the last one alone on a second row costs 48px of every page.
- Write `min-[...]` and `max-[...]` in px. Tailwind makes them in one unit only, so a single one in rem took every `max-[699px]:` rule off the top bar. The same test checks it.

**Packed grids.** For a grid of many small cells you can press, such as the episode
ratings in [RatingHeatmap.tsx](src/features/watchlist/components/RatingHeatmap.tsx):

- 4px between cells, both ways. 16px and a hairline (`border-t pt-4`) between the grid
  and whatever comes next.
- Rows grow, never a fixed height: `minmax(1.85rem, auto)`. The touch rule makes every
  button 44px tall, so in a fixed shorter row each cell covers the one below.
- Cells are `!min-w-0`, so a column can be narrower than 44px, and columns are
  `minmax(1.5rem, 1fr)`. This is the one place a target may be under 44px wide: it is
  still 44px tall and never under 24px wide.
- The same goes for a row of bars you can press, one a month or one a decade: without
  `!min-w-0` twelve of them need 528px, and the last months leave the screen.
- When the columns no longer fit at 24px, the grid scrolls sideways inside itself. The
  page never does.
- Fill the width. When one or two columns would leave most of a phone empty, wrap the
  cells as tiles, up to five across, each with its own label.
- Check at 320px and 402px with touch on, with 1, 6 and 15 columns, and in the larger
  display. A mouse never shows the overlap. The owner's words on it, 23 December 2026:
  "this doesn't look good".

Corners: `rounded-2xl` (22px) for a card, `rounded-xl` (16px) for a box inside one,
pills for buttons and pickers.

**Layout sits on an 8-point grid.** The owner, 27 December 2026. The space between things and inside boxes is 8, 16, 24, 32,
48 or 64px, and the steps in the table above are it. More space means less related, so the gap round a group is always larger
than any gap inside it. 4px is the half step, for the insides of small parts only: an icon and its word in a chip, the cells of a
heatmap. 12px stays for the parts of one row and nothing else.

**Nothing sits off the 4px half step.** Padding, margin, gap, `space-*` and offsets are
multiples of 4px; a 1px hairline offsetting a border is the only exception.
`src/theme/spacing-grid.test.ts` fails any new off-grid value and ratchets the
legacy ones down (`src/theme/spacing-grid-baseline.json`).

- No Tailwind half steps (`*-0.5`, `*-1.5`, `*-2.5`, `*-3.5`) and no odd rem
  lengths (`0.85rem`, `0.6rem`) in spacing.
- A chip, kbd or compact control gets its height from a height, not from odd
  vertical padding: `items-center`, horizontal padding, and `h-5`/`h-8` where
  the text is fixed (a kbd, a nav link). Where a caller's text can wrap -- a
  `Badge`, a menu or select item -- use `min-h-*` instead (`min-h-5` on a chip,
  `min-h-8 py-1` on a row), so a second line grows the box instead of
  overflowing it. `py-0.5` on bordered `text-xs` used to make 22px; `min-h-5`
  makes 20px. A bordered chip that must stay 22px to match its neighbours
  (a badge that also needs `block truncate`) takes `text-xs leading-5` and no
  vertical padding -- size first: inside `cn()`, tailwind-merge drops a
  `leading-*` written before a `text-*` size. A line height sizes only a box: give
  an inline `<span>` chip `inline-block` (or `inline-flex`), or it paints 4px
  shorter than the line it sits on.
- A border counts toward a `min-h-*`: `Button` `sm` is `min-h-9 py-1` so its
  outline variant is 36px like the rest; `py-2` plus the 1px border made 38px.
- A menu or select row is 44px on a coarse pointer
  (`[@media(pointer:coarse)]:min-h-11`), like every other touch target. It needs
  the class because Radix portals it outside `.app-shell`; a button inside the
  shell or a dialog already gets 44px from the coarse-pointer rule in
  `src/theme/responsive.css`, so do not repeat the class there. Reuse
  `PillSwitch` for a segmented control rather than copying its markup.
- Fluid spacing snaps: `clamp(1rem, round(2vw, 4px), 2rem)`, with a plain
  fallback for browsers before `round()`. The one bare `vw` is
  `.record-inspector`'s `right`, which tracks the centred page edge and stays
  in the baseline on purpose.
- Icon-to-label gap is 8px (`gap-2`) in navigation and toolbars.
- Sizes (`h-3.5` icons), line heights and chart-library margins are outside
  the rule.

Example using the existing primitives:

```tsx
<Card data-palette="lavender">
  <CardHeader>
    <CardTitle>Net worth</CardTitle>
  </CardHeader>
  <CardContent>{/* Render the existing calculated value here. */}</CardContent>
</Card>

<section className="ambient-card rounded-3xl p-6" data-palette="sky">
  {/* A focal panel with its existing content and interactions. */}
</section>
```

Supported palettes are `sage`, `sky`, `lavender`, `peach` and `rose`. Ordinary
panels inherit the route accent. Choose explicit accents by subject, not by
an item's position in a list, so colours do not change whenever it is sorted.

### Charts

- **One look, set in one place.** `src/theme/charts.css` styles every Recharts
  chart: flat ink, solid hairline grid, one axis format (`axisGBP`, or `axisMoney` where a label has to be short). No dashed
  grid, gradient fill or glow.
- **Amounts are drawn in cells, shares in ticks.** A column of an amount is a
  stack of small squares with pin-pricks above it up to the top of the scale
  (`CellColumn` in `src/components/ui/cells.tsx`). The pin-pricks stand in for
  gridlines. A share, a budget or progress is a row of ticks (`.ticks` or
  `.bar-track` in `charts.css`), drawn against the whole, so 53% is never a full
  bar; a length set against the longest row has no track. A Recharts bar takes `<CellBar />` and one line's ground takes
  `cellGround()`, both in `chart-cells.tsx`. Two grounds never cross: the second
  line has none. Where a month is chosen (`MonthBars`), its column alone is in ink. Cells print from the left
  once, each column in 160ms, and not at all with reduced motion.
- **A tick is never cut.** A bar in ticks has square ends, and one made of
  several parts gives each part its own `.ticks`, with `gap-1` between and no
  track behind: parts that share one row of ticks split a tick at every join.
  A part with nothing in it is left out of the bar and its key.
- **Figures lead the chart they choose.** A page with a few totals and a chart
  of them is one card: `FigureStrip` on top, split by hairlines, and the chart
  below drawing the pressed one. Separate tiles are for figures no chart on the
  page draws. Example: Cash flow.
- **No pies.** Shares are a ledger (`BarList`): name, percent, amount and a bar.
  The gauge on Today is the one ring, because it shows a limit.
- **A label touches the mark it names.** A step's value sits on or just above
  that step, centred on it; a line's name sits at its end; a band's value sits
  inside it. Never place a label in open plot space, in a corner, or at an
  offset that leaves it between two marks. Example: each column of
  `src/features/finance/next/income/KeptChart.tsx` has its amount inside its
  fill and its salary under it. Why, in the owner's words (December 2026):
  "the labels are not super clear where they belong".
- **A chart of a figure that changes shows why it changes.** A step, drop or
  rise with no visible cause is not finished. Say it where the mark is
  pressed: `KeptChart` lists where the rest of that £10k goes and what changes
  on the way. Why: "it is not clear why the values step down".
- **One picture, one question.** Prefer a few columns that can be pressed to a
  plot that shows every split at once. The £10k card was first a stacked step
  chart of six colours with two tables under it. The owner's words on it, 23
  December 2026: "Not a nice ui or ux graph need to redesign".
- **A drawing earns its height.** On a phone a card that is a picture must not
  be taller than the rows it would take to say the same. The month's money was
  a ribbon drawing with most of its card empty ("too large and not nice looking
  at least on phone so much wasted space"); it is one bar with a row to a part.
  The same holds for width. One season's episode ratings were a single narrow
  column with about three quarters of the phone sheet empty (owner, 23 December
  2026: "quite a lot of wasted space"), so they are tiles, up to five
  across, now.
- **A picture names its parts beside it.** The title says what is measured,
  the middle gives the one figure, and a key gives every coloured part its
  name and its amount. Nothing is written on or across the marks. Example: the
  ring on Today (`src/features/finance/next/today/Dial.tsx`) is titled "Safe
  to spend until Thursday" and lists bills, cards and what is left under it;
  the days-off calendar (`next/income/LeaveYear.tsx`) keys only the colours in
  the open month. Why, in the owner's words (December 2026): "Weird clipping
  here and unsure what this widget actually shows?"

- **A label sits beside the mark it names.** Put it at that mark's own edge, never in a legend or a corner.
- **Charts take their colours from the theme tokens.** Use `positive`, `destructive`, `muted-foreground` and `chart-N` as classes or variables, never a hex value, so both themes follow.

## Responsive layout contract

Implemented in `src/theme/responsive.css`, `src/index.css`, `CardGrid` and
`AppShell`. Layout responds to available CSS width and input capability across
brands, in portrait and landscape.

- Standard root type is `100%`, preserving the browser's preferred base size.
  Shared content is capped at `100rem`, with `clamp(1rem, 2vw, 2rem)` gutters.
- `CardGrid` uses width-driven, auto-fill columns: a `12.5rem` minimum and
  `1.5rem` gap from 640px. Cards never shrink to fit a target number of rows
  into the viewport height. Watchlist overrides the minimum to `11rem`, `8rem` below
  640px so two posters fit from 320px,
  `9.5rem` in short tablet/desktop windows, and `12.5rem` on large tall screens.
  Narrow card bodies adapt through a container query.
- Keep Discover suggestions in one continuous grid per tab. A month with
  one release should share its row with other ready titles. Show dates on
  the cards. Below 640px, Discover uses a `9.5rem` minimum and a `.75rem` gap
  so two posters fit on a 390px phone at standard text size.
- The slim header and footer stay pinned. Each route's content sits in one
  middle card (`main#main`, `app-frame`) that is its only vertical scroller:
  framed from 768px, with a `clamp(1rem, 1.5vw, 1.5rem)` inset; frameless
  below, with the page gutter as its inset. Nested vertical scrollers are
  limited to deliberate sibling panes (Travel's list, the Transactions
  inspector, Updates from 1280px, the holiday tracker from 1024px) and
  temporary overlays. A capped list inside a scrolling page is not one, and
  none remains. The Transactions inspector is a sibling pane from 1024px wide
  at any height, and a bottom sheet below 1024px wide.
- The shell's right inspector column, from 1280×600, is
  `clamp(19.5rem, 20vw, 32rem)`. At Standard size that is fixed below 1560px,
  a fifth of the window after, and capped from 2560px; at Larger (125% root)
  the rem bounds scale, so `20vw` takes over from 1950px and caps at 3200px.
  A fixed width left it narrower than a single News column on wide screens.
- Section toolbars open the card and never scroll on their own. From 768px
  they pin as a solid band while they take at most a quarter of the card's
  height; otherwise they scroll with the content. `AppShell` measures this
  and publishes `data-toolbar-pin`, `--toolbar-h` and `--frame-h` for sticky
  panes and scroll padding, so no section subtracts a guessed chrome height
  from `100vh`. Library keeps category, search and filter/sync popovers in a
  compact toolbar; only the sync history list scrolls inside its popover.
- Card actions appear on touch/coarse pointers; fine-pointer hover and keyboard
  focus reveal them. Shared touch controls use a `2.75rem` minimum target.
  A control drawn smaller than that (Checkbox, Switch) carries `ui-hit-area`:
  it keeps its drawn size and an invisible `::after` takes the target, so the
  grow rules never stretch it into a large empty box; a table cell holding one
  grows to `2.75rem` so adjacent rows' targets do not overlap. Give any new
  small button-based control the same class. The minimum is a floor: a button
  drawn taller with a plain step (`min-h-12` and up) keeps its height, and a
  test holds that. A height in brackets does not.
- Text inputs are covered by the shared `Input`, which is at least 44px high on coarse pointers (`[@media(pointer:coarse)]:min-h-11`). Safari on iPhone and iPad draws a date or time box its own way, shorter, centred and past the edge of its card, so `responsive.css` turns that off for all of them. An icon inside one is centred with `top-1/2 -translate-y-1/2`, not pinned to a fixed offset, so it stays centred whatever the input's height. A section menu with too many entries for a phone is a `Select` that names the open section, not a scrolling row.
- A row of Buttons wraps (`flex-wrap`). A Button is `min-w-0`, so in a row
  that cannot wrap it shrinks below its label instead of overflowing, and on
  touch the grow rules stop it at `2.75rem` with the label spilling out. A
  text column beside a button group takes a starting width (`grow basis-60`,
  not `flex-1`, whose zero basis means the buttons never wrap) so the
  buttons drop below it on a narrow card rather than squeezing it. Decide by
  the card's width, not the screen's: a two-thirds column at 1024px is
  narrower than a tablet.
- Dialogs retain outer gutters and a bounded scrolling body, with the close
  control outside that body. The
  body's scrollbar is the thin `app-scroll` bar;
  on the default `p-4 sm:p-6` frame it sits in the dialog's right padding, never over
  content.
- No control sits on top of text. The dialog close button is `2.75rem`, `0.5rem`
  in from the corner, and `.glass-dialog` reserves a `3.75rem` top inset for it
  outside the body's scroller, so headers need no right padding for it and
  scrolled fields never pass under it.
  `SheetHeader` keeps `pr-10`, since a sheet has no inset. The dialog body's
  single column is `minmax(0, 1fr)`, so no child can widen it. Row actions sit
  in the row's flow (a menu, a trailing button, a clear button with matching
  input padding), not absolutely positioned over a title; card admin actions
  sit below the card text rather than over the artwork.
- Travel is a workspace (`AppShell layout="workspace"`): from 1024px wide and
  720px tall the map and country list fill the card, and the list
  scrolls on its own. Narrower or shorter, it stacks in the card's scroll with
  the map in a `clamp(28rem, 115vw, 36rem)` slot. `TravelPage.css` and `responsive.css` share
  that query. Wide data tables retain local horizontal scroll.
- Standard/Larger display is an explicit persisted menu preference. Larger uses
  `125%` root type and a `12rem` card minimum, with visible card actions and
  stronger focus-visible outlines. It retains native browser keyboard behavior.
- Library uses `PosterCard`: fixed poster ratio, a `2.9em` title row
  clamped to two lines, a `1.4em` minimum subtitle row, and aligned metadata rows
  of `1.5rem` and `1.25rem` with `gap-1`. The separate schedule footer uses a
  44px minimum height and `py-2`. Full titles remain in the tooltip, accessible
  label and details.
  Your Week embeds compact plans in News and opens a week/month calendar dialog.
  Month view uses seven `minmax(0,1fr)` columns from `md`, with compact buttons
  whose accessible names include the full title, plan/suggestion, episode and
  date; below `md` it uses an agenda. The dialog keeps its header and navigation
  outside the vertically scrolling body, bounded to `85dvh`.
  News is one page scroller at every size, with no independently scrolling
  columns. A pill switch picks Following or Discover; the same switch picks
  All / Films / Series and, on Following, This week / This month. Following
  leads with one featured card (poster, title, one line of time, date and
  platform, then a quiet button), then Your week in a disclosure, then Out
  Now, Updates and Upcoming under dot-matrix headings. Out Now and Upcoming use
  56px poster-and-text cards with separate schedule actions and missing-art
  fallbacks. Discover uses small poster tiles (three across on a phone, six on
  desktop) with their actions under the text, never over the artwork, and no
  per-tile blur. Compact calendar days place dates above content, weekday and
  date read together with Today at the end; explanatory text lives in a
  details disclosure. Each calendar event is one segment, split from the next
  by a hairline: its card (planned filled, suggested dashed, both with a
  poster thumbnail), then its own captions, then its actions. An unreleased
  event dims only its poster and mutes its title (see *Text contrast floor*);
  captions and actions keep full contrast. A
  suggestion states "Out today" or "Not out yet" in words instead of repeating
  its day's date, and its button's accessible name carries title, kind, label
  and status. Below a `12.5rem` card width the title takes its own line under
  the poster (`schedule-card` container query). The compact day header wraps.

Validate both orientations, short landscape windows, large monitors and both
reading sizes. Browser viewport checks do not replace physical device tests.

### Detail views hold their size from the first frame

Owner correction: detail views resized after opening, and the synopsis changed size as it loaded. A detail view keeps one size from its first frame, so nothing under the reader moves when data arrives.

- The synopsis sits in a fixed box (`min-h-[6.5em]` with a four-line `line-clamp-4`). `Read more` sits over the end of the last line; `Show less` sits under the opened text.
- Columns still loading show skeleton placeholders in place.
- A docked detail passed `stableSize` opens top-anchored on desktop (`top-[6dvh] origin-top`) and as a fixed `h-[86dvh]` sheet on phones.
- Focus returned after a dialog closes uses `focus({ preventScroll: true })` (`src/components/layout/useReturnFocus.ts`), so the reader keeps their place.

## Interaction, accessibility and performance

- Text should meet at least 4.5:1 contrast for normal sizes, 3:1 for large text.
  Check the actual blended background, including the brightest gradient region.
- Meaningful controls and focus indicators need visible contrast. Decorative
  borders do not replace focus rings.
- Colour must never be the only way to communicate a status or selection.
- Preserve keyboard navigation, dialog focus containment, Escape dismissal,
  focus restoration and the skip-to-content link.
- Prefer 44px touch targets for new controls. Audit existing compact controls
  separately; the colour pass does not establish full accessibility compliance.
- Use brief, local transitions. Existing card hover movement is disabled under
  reduced motion. Future animations must respect that preference too.
- A field that fills other fields (`fillFrom`, handled in `EntityFormDialog`) carries one status line under it. Its hint and status share one grid cell, so the line keeps its height while a read runs and the fields below do not move. Only the status is `role="status"`; the hint is linked by `aria-describedby` while no fill is running.
- A sheet or dialog that asks for figures to be checked or typed offers its own
  **Show figures** toggle while Finance hides figures, built from the shared
  `ShowFiguresButton` (`src/features/finance/components/ShowFiguresButton.tsx`)
  rather than a copy (`data-reveal-figures` on its body; kept when it switches
  record, reset when it closes). The page's toggle sits behind the modal, and a
  form of blurred values cannot be checked. Dialogs take the button's small size,
  which the coarse-pointer rule lifts to 44px for `.glass-dialog` buttons; a sheet
  passes `className="min-h-11"` because no shell rule covers it.
- No continuous gradient animation, scroll hijacking or parallax dependency.
- No idling telemetry. A figure that ticks, sweeps or scrolls on a timer with no
  underlying change is animation pretending to be data, and it never stops
  costing battery. Update a readout when its value updates.
- A wireframe, mesh or lattice is decoration over a working layout. Remove it
  entirely under reduced motion or a missing WebGL context and the page must
  still read; the figures beside it are the content.
- Blur belongs to `.glass` alone. Collection grids should not create a
  backdrop filter for every item.
- Keep the header/footer and main scroll ownership in `AppShell`. A visual
  change must not break touch scrolling, short viewports or the map's sizing.

## Implementation status

The two lists below record the September 2026 rollout. Where they mention
ambient backgrounds, *Plain fills* above replaced it; for glass, see *Layers*.

### Implemented in this refresh

- Light and dark palettes with separate decorative and status colours.
- Ambient route backgrounds and accents across the shared application shell.
- Original Doto and Space Mono font families preserved.
- Multicolour About bento, with the desktop composition available from 1280px.
- Shared collection card treatments, the compact filter toolbar and menu
  styling.
- Frosted shared dialogs and rounded primary/secondary controls.
- Finance summary cards, standard cards and custom finance panel surfaces. The Finance hero has since left Today; Debts and Student loan keep theirs.
- Travel map framing and list surface styling.
- Reduced-motion handling for decorative card movement and opaque fallbacks
  for the new glass surfaces under reduced transparency.

This is a presentation change. It adds no financial calculations, model
dependencies, data storage or authentication behaviour.

### Applied system rollout — 9 September 2026

The roadmap has now been applied through shared components and the existing
page flows. Doto and Space Mono are unchanged. The Apple Design Skill remains a
supplementary review reference, with no new runtime dependency or installation.

| Area | Implemented treatment |
|---|---|
| Finance overview | Today (`/finance`) has no hero. Safe to spend and Needs you lead, then four figures in `Tile`s (`next/ui.tsx`), then Coming up, What changed, Recent payments and Net worth. Safe to spend shows loading separately and explains its basis. |
| Accounts and debts | Responsive summary cards open focused inspectors. Accounts show linked bills and recent transactions; debts show repayment terms, verified balances and borrowing history. Existing edit, deletion confirmation, reconciliation and projection handlers are retained. |
| Transactions | Quiet date groups, wrapping merchant names, explicit review labels, aligned amounts, named checkboxes and directly focusable rows complement the existing review shortcuts. |
| Goals and debts | `MetricProgress` supplies a labelled value and semantic state. No target, not started, in progress and completed states are distinct. Debt meters describe outstanding/repaid balances instead of borrowing goal terminology. |
| Travel | The country list is keyboard reachable, selected places use the existing shared map/list state, the location heading receives focus and Back restores it to the country. The globe has stronger base-dot contrast in both themes. |
| Books, Watchlist, Inventory | Covers retain their proportions; unavailable artwork has a titled fallback. Watchlist detail cards support Enter/Space and restore focus after closing; episode names always show, with “Title unavailable” as fallback. Card actions remain visible when keyboard focus enters the group. |
| Photos and Inspiration | Larger gallery columns and contained images give media more room. Image controls keep an opaque backing; photo details preserve the complete image on mobile. |
| Articles, Thoughts, Beliefs | Quiet reading surfaces and comfortable detail line spacing. Beliefs show complete passages without truncation or an overlapping decorative quote. |
| Forms and dialogs | Persistent labels, linked validation errors, required-field focus, an accessible file picker, disabled pending forms and a retained-input save-error state. Dialog bodies scroll within the viewport. Dismissal does not wait for exit animations before restoring focus. |
| Shared controls | Primary/icon buttons use 44px defaults, compact controls gain touch minimums, keyboard focus is visible, and collection/travel actions have accessible names. Light-theme destructive red is darker for text contrast. |

New implementation entry points:

- `src/components/ui/metric-progress.tsx`
- `src/features/finance/components/AccountInspector.tsx`
- `src/features/finance/components/DebtInspector.tsx`
- `src/theme/surfaces.css`

The inspectors read existing rows and reuse current handlers. No schema, ownership,
authentication, financial projection or model-provider behaviour is changed by
this design rollout. The generic collection form now awaits its existing save
promise before closing; failure preserves the entered values.

### Verification and release boundary

Automated checks rerun on 10 September 2026.

- Inspected actual public collection pages and the travel flow at desktop and
  phone sizes, with light/dark checks.
- Tested the actual inspector and form components in a temporary local harness
  with explicitly labelled illustrative data. The harness performed no financial
  writes and was removed after review.
- Confirmed required-field focus, disabled saving state, retained entries after
  a rejected save, responsive inspector scrolling and dialog focus restoration.
- All 61 targeted tests passed, including five new accessible-meter state tests
  and the existing deterministic debt, review and watchlist tests.
- Lint passed with zero errors/warnings, both typechecks and the production build
  passed, and the graphify code graph was refreshed.
- Authenticated finance flows still require a signed-in review with real data
  before release. Component fixtures and typechecks do not replace that review.
- The latest working-tree launch scan is **98/100, Beta only**. It flags the
  existing potential N+1 queries in finance data loading and a circular
  dependency, alongside size/logging findings. These require separate review
  before public release.

## External review reference — Apple Design Skill

Reviewed on 9 September 2026:
[dickwu/apple-design-skill](https://github.com/dickwu/apple-design-skill).

**Decision: use it as supplementary design-review guidance.** It fits the
direction here, particularly material layering, dark-mode consistency,
accessibility and interaction feedback. It is a third-party collection of
instructions and HIG-derived references, rather than a React component library
or an official Apple skill. Consulting it adds no dependency to the shipped
website. This document records the recommendation; the skill has not been
installed or copied into this project.
[Repository overview](https://github.com/dickwu/apple-design-skill#readme).

### What to use

| Guidance | Application to this website |
|---|---|
| Structured reviews with specific problems, reasons and fixes | Review a representative page and its states before spreading a new pattern across the site |
| Separation of floating controls from content | Keep stronger glass on navigation and contextual overlays; use quiet materials for reading, lists and finance cards |
| Consistent colour meaning | Preserve distinct decorative, action, chart and status tokens in both themes |
| Legibility and accessible interaction | Check zoom, text size, focus, keyboard operation and controls over changing backgrounds |

The review method starts with context, selects relevant references and orders
findings by severity. Use its [review process](https://github.com/dickwu/apple-design-skill/blob/main/SKILL.md)
and [topic lookup](https://github.com/dickwu/apple-design-skill/blob/main/references/hig-lookup.md)
to keep each review focused. Its [colour guidance](https://github.com/dickwu/apple-design-skill/blob/main/references/hig/color.md)
supports semantic consistency and checking how translucency affects adjacent colours.

### Adaptations for this project

- **Preserve Doto and Space Mono on pages in the old look.** Assess readability through size, weight,
  contrast and layout. The reference explicitly discusses accessible custom
  fonts; adopting its principles does not require adopting San Francisco.
  [Typography reference](https://github.com/dickwu/apple-design-skill/blob/main/references/hig/typography.md).
- **Treat this as a responsive website.** Browser navigation, semantic HTML,
  keyboard focus and CSS sizing govern implementation. Native-app preferences
  for bottom tabs or sidebars are prompts for evaluation, not reasons to
  automatically replace the existing menu. Native point sizes are not CSS
  pixel requirements. [Cross-platform methodology](https://github.com/dickwu/apple-design-skill/blob/main/SKILL.md).
- **Distinguish ordinary glassmorphism from Liquid Glass.** Our gradient cards
  use standard surfaces. They are not implementations of Apple's adaptive
  material. The repository's Liquid Glass guide reserves that stronger
  treatment for the functional layer. Keep our higher-opacity reading surfaces;
  its blur and opacity examples are starting points for experiments, not
  required values. [Liquid Glass reference](https://github.com/dickwu/apple-design-skill/blob/main/references/hig/liquid-glass.md).
- **Verify accessibility claims against web standards.** The adapted reference
  contains native units and simplified rules, including a blanket double
  confirmation recommendation. Do not introduce extra confirmation steps or
  relax contrast requirements automatically. Preserve the project's existing
  behaviour and verify each proposed change in context.
  [Accessibility reference](https://github.com/dickwu/apple-design-skill/blob/main/references/hig/accessibility.md).
- **Keep the chosen composition and palette.** This skill can help assess
  clarity and usability; the supplied visual references and this document
  remain the source of the bento, gradients and personal visual identity.

### How to use it in future reviews

1. Identify the page, task and relevant states. Start with the finance overview,
   a collection/detail flow or travel's map/list flow.
2. Consult the skill's accessibility, colour, layout and typography references;
   add materials, Liquid Glass or input guidance where relevant.
3. Record each finding with its source, observed evidence, user impact and a
   concrete React/CSS fix. Distinguish measured problems from aesthetic choices.
4. Prioritise functional and accessibility issues before visual refinements,
   then verify changes in both themes and at different viewport sizes.

Suggested review brief:

> Review this responsive React website using Apple Design Skill's relevant
> guidance. Follow DESIGN_SYSTEM.md and preserve Doto, Space Mono and the chosen
> palette. Adapt native recommendations to the web. Inspect accessibility,
> glass layering, hierarchy, responsive layout and interaction states. Report
> specific evidence and prioritised fixes; flag tradeoffs before proposing a
> different navigation or visual identity.

Dhyan's instructions and the project's architectural/security requirements
take precedence over this external reference. When an adapted rule is unclear,
consult its linked Apple HIG source and the applicable web standard rather than
treating the repository as an exhaustive or authoritative compliance checklist.

## Other design skills — surveyed 11 September 2026

Searched the installed skills, the claude.ai skill catalogue and the plugin
catalogue for anything that generates this look. **Nothing in either catalogue
matches "HUD", "sci-fi interface", "instrument panel" or "telemetry dashboard",
and no skill produces a whole website in a house style.** The aesthetic comes
from the tokens in this repository; a skill can only review or assist.

What is already installed and worth using, in order of usefulness here:

| Skill | Use it for | Caveat |
|---|---|---|
| `interfaces:better-ui` | Concentric radii, optical alignment, surface depth, hit areas — exactly the details a bracketed panel gets wrong | Operates on this repo directly, unlike the Apple reference below |
| `interfaces:better-colors` | Checking contrast of the map inks on paper and by candlelight | Semantic tokens only; will not invent the palette |
| `interfaces:better-typography` | The no-uppercase rule, tabular numerals, the figure scale | Doto and Space Mono are fixed |
| `dataviz` | Every readout rail, sparkline, meter and stat tile. Read it *before* writing chart code | Ships its own palette — swap for the tokens in `src/index.css`, do not adopt it wholesale |
| `interfaces:better-layout` | Bento composition, reading order, progressive disclosure | — |
| `interfaces:better-accessibility` | The 4.5:1 and `aria-hidden` obligations above | — |
| `interfaces:better-interface` | A single combined pass across all of the above | Broad; use once per page, not per change |
| `design` | Drafting an instrument panel as a canvas mockup before committing React | Produces a published Artifact, not site code |

`artifact-design` and `artifact-diagramming` govern published Artifacts only and
have no bearing on the site's own presentation.

Suggested brief for a combined pass, once a first panel exists:

> Run `interfaces:better-interface` over the finance overview and the travel
> map. Follow `DESIGN_SYSTEM.md`, especially *Instrument panels*. Doto, Space
> Mono and the palette are fixed. Judge the panel against the 12px text
> floor, 4.5:1 on the blended background, tabular figure alignment, and whether
> every readout maps to a computed value. Report evidence and prioritised fixes.

## Ten references from the owner — 1 January 2027

Ten short films and stills of dashboards, given as "learn from this" and "I want
this dashboard look and feel". Their colours were not wanted: the map keeps its own.

| Taken | Where it is used |
|---|---|
| Columns of small squares, pin-pricks in place of gridlines | Every month chart in Finance, Dev's traffic |
| Split bars and meters as ticks | `.ticks`, `.bar-track` |
| A row of totals joined to the chart, the chosen one marked along its top edge | Cash flow |
| One item in full ink, the rest quieter | Month charts |
| Short black label on the one column that stands out | Cash flow, month charts |
| Even columns with no holes between cards | Today, Cash flow |
| Light ground, cards lighter still | `--background`, `--card` |

Left out: blue and grey palettes, a white panel inside a tinted card (*no double
frame*), pence in a paler ink (the Hide figures switch covers an amount as one
piece of text), dashed lines, "ask AI" boxes, and figures made up to fill a tile.

## Review checklist

0. Name the one thing this view should show first, then look: is it? See *Every view has one thing seen first*.
1. Check light and dark mode at phone, tablet and desktop widths, plus a short
   landscape viewport. Confirm the header, toolbar and footer stay visible while
   the main content scrolls.
2. Inspect real long titles, missing images, empty/loading states and error states.
3. Exercise navigation, filters, search and dialogs by keyboard and touch.
   At phone width, confirm nothing — close button, clear button, card
   action — covers text, including long titles and headers with a right-hand
   date or badge. Then ask of each part: is it needed now, or only sometimes? See
   *Show what is needed now* under [Direction](#direction). Which words could the interface say instead? And does
   everything that stands for something open it?
4. Check text over artwork, selected controls and chart legends.
5. Check reduced motion.
6. For finance, review a signed-in session with existing data before release.
   The local visual checks used actual shared components with clearly
   labelled illustrative figures; authenticated finance flows were not tested.
7. For an instrument panel: confirm every figure traces to a computed value,
   decorative marks are `aria-hidden`, figures align on the decimal, the panel
   works in the light theme, and nothing animates without a value changing.
8. Run the project's lint, application and function typechecks, build and
   launch-readiness scan. Refresh graphify after code changes.

## Sources of truth

- [Colour tokens](src/index.css)
- [Surface composition and route accents](src/theme/surfaces.css)
- [Theme implementation guide](src/theme/README.md)
- [Font contract](src/theme/fonts.ts)
- [Motion tokens](src/theme/motion.css)
- [App frame](src/components/layout/AppShell.tsx)
- [Decisions that bind the whole site](docs/site/PLAN.md#decisions-that-bind)
- [Decisions that bind Finance](docs/finance/PLAN.md#decisions-that-bind)

This document guides presentation. The architectural and security rules in
`AGENTS.md` and each app's `PLAN.md` continue to govern behaviour and data handling.
