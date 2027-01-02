# Travel history

Closed decisions and the reasons for them, oldest first. Append only. Nothing here is an instruction.

---

### Travel globe renders with WebGL2, not Canvas2D — 2026-11-20

Canvas 2D rebuilt a `Path2D` of about 45,000 points (roughly 7,500 front-facing hexes) every frame. In the dev preview those native path calls cost about 40 ms per frame, against about 1 ms for the rotation maths. The 3D loop also never stopped, so the page ran at 9-18 fps whenever Travel was open, and moving into and out of Travel was laggy.

The globe now uploads its geometry once and the shader does the rotation and the morph. A drag frame costs 0.4 ms median and 1.1 ms max. Those figures come from calling the draw loop directly in the preview, because the preview throttled requestAnimationFrame; they are not a real-time fps measurement. The loop now stops when nothing is moving and while the map is off screen. Canvas 2D stays as the fallback for browsers without WebGL2 and for a dropped GPU context. It is the slow path, and it does not idle-spin.

Not measured: the lag entering and leaving Travel, before or after the change, and frame rate on a real phone.

Closure: `src/components/dot-matrix/hexGlRenderer.ts`, `src/components/dot-matrix/DotMatrixGlobe.tsx`.

### Hex levels are cut into patches built in a worker; the finest built level per patch cross-fades — 2026-11-20

The zoomed-in Travel map shows finer hexes (about 45 km, then about 17 km) in place of the 120 km ones. The level is picked by how large a cell is on screen, not by the zoom number. Each level is cut into patches of one resolution-1 cell. A patch on screen shows the finest level it has built, and a finer patch is built in a Web Worker and cross-fades in when it lands.

The reason is size. The whole world at level 5 is about 570,000 cells: roughly 220 MB of GPU buffers, and over 1 GB as JavaScript objects, which a phone cannot hold. So only patches on screen are built, off the main thread, and built geometry is kept on the GPU only, capped at 200 patches for level 4 and 60 for level 5. The caps and the patch size are first-pass numbers. They have not been measured on a phone, and GPU memory there is unverified.

Closure: `src/components/dot-matrix/hexLevels.ts`, `src/components/dot-matrix/hexPatchWorker.ts`, `src/components/dot-matrix/hexDetail.ts`, `scripts/generate-hex-map.mjs`. Uncommitted at the time of writing.

### City-view hex names are baked per hex at generation time, not looked up at runtime — 2026-11-21

Hovering a hex in the city view names its largest town and that town's state, or else the state and country. The names are computed once by `scripts/generate-hex-map.mjs` from Natural Earth 1:10m admin-1 areas and, for towns, GeoNames' places of 1,000 people or more, and written per hex level to `public/data/hex-regions-v2-r{3,4,5}.json`. The browser only reads them, apart from walking a ring or two of neighbours for a "near" town where a hex has none of its own.

The reasons are in the code. A hex takes the state of its own country that covers most of it, so a cell on a border never names a region across it. Each town takes the state under its point, sampled on the same grid as the admin-1 layer, because Natural Earth's own state-name field spells some states differently and garbles others. Only a town of the hex's own country is used, so a border hex never names a town across the border. Names are a fixed table rather than model output or a runtime geocoder, so the same rows always give the same label, and no outside service is asked at hover time. The files are fetched only in the city view, at the size showing, because level 5 is about 3.3 MB.

Towns first came from Natural Earth's populated places, about 7,300 worldwide: at 17 km hexes only about 1 hex in 85 had a town, so whole states read as their state name. GeoNames' cities1000 (about 172,000 places, CC BY 4.0, so the map credits it) names about ten times as many hexes; the level-5 file is about 5.6 MB raw, 1.1 MB gzipped, still fetched only in the city view. Each town's state is stored as an index into the file's region list, since the names would otherwise repeat about 100,000 times.

Closure: `src/components/dot-matrix/hexRegions.ts`, `src/components/dot-matrix/hexRegions.test.ts`, `scripts/generate-hex-map.mjs`, `src/components/dot-matrix/DotMatrixGlobe.tsx`. Shipped in `3220ab6b`; GeoNames towns and the "near" fallback in the commit after `39dd268a`.

### Travel map: visited countries as border outlines and visited cities as marked hexes across all appearances — 2026-11-27

Why: Filling every hex of a visited country hid nearly all NASA/GEBCO elevation and Blue Marble satellite terrain inside large visited countries (such as the US) and split the map into two competing modes.

Decisions:

1. **One map mode across all three looks.** Visited countries are traced along their international borders and coastlines (carrying both sides' country codes on base and detail border segments so shared borders and coasts highlight wherever either side is visited), while interior hexes keep their surface or unvisited land fill.
2. **Marked hexes are reserved for visited cities (and the active selection).** In Classic, visited city hexes are amber/brass; in Topographic and Satellite mosaic, they are solid orange at world scale and switch to an orange keylined ring at close zoom so the city's own terrain still shows through. Country browsing and drill-down stay in the sidebar.
3. **Cross-fading detail patches keep destination-over land opaque.** When fading between hex resolutions, the incoming patch draws first at `alpha` and the outgoing patch second at `1.0` in the destination-over (`u_base` / `surface`) and `gl.MAX` border passes so ocean never bleeds through land mid-fade.

Closure: uncommitted in local tree on `main` (head `30bde1f4`). Verified in local Chrome across Classic, Topographic and Satellite mosaic in 3D Globe and 2D Map (including 120 → 45 km zoom on NYC) and reviewed by `reviewer` (Opus) with all 8 findings fixed. Production deployment and real-device iPhone/iPad checks remain open.

### Travel map performance and transition polish: pre-baked binary hex maps, single-resolution cross-fades, and compact legend pill — 2026-11-27

Why: Loading large JSON tier files at startup caused H3 WASM decoding overhead, cross-fading two competing hex resolutions simultaneously caused visual clutter (coarse and fine coastlines overlapping), and the bottom-left legend banner occupied too much screen space.

Decisions:

1. **Pre-baked binary hex map files (`public/data/hex-map-v2-r{3,4,5}.bin`)**. `scripts/generate-hex-map.mjs` pre-computes base 120 km cells and border segments in radians (`hex-map-v2-r3.bin`) so startup does zero H3 WASM calls (`decodeHexTierBin`), and compacted cells grouped by patch with pre-computed directed border edges (`hex-map-v2-r{4,5}.bin`) so detail workers skip `gridDisk` and `codeOf` searches (`decodeDetailLevelBin` / `decodeDetailLookupBin`), falling back to JSON automatically.
2. **Coherent single-resolution transitions**. Detail patches no longer cross-fade two hex resolutions simultaneously (which rendered coarse and fine coastlines and protruding cream land pockets together). Instead, the worker builds visible patches in 24 ms batches and the viewport swaps cleanly to the finer resolution once its visible patches are ready.
3. **Compact rounded legend pill**. The bottom-left legend is styled as a compact translucent pill (`Cities (N)`, `Countries`, `GeoNames`) matching floating map controls, with an invisible 44px `::after` touch target on the `GeoNames` link for coarse pointers and Larger mode.

Closure: in the tree on `main`, verified in local Chrome with binary `.bin` loads and Italy 120 → 45 → 17 km zoom, and 12 files / 85 tests passing. Production deployment and real-device checks remain open.

### Travel map 6 km hex tier, fluid synchronized transitions, and top-bar legend placement — 2026-11-27

Why: Zooming in further required a finer resolution tier than 17 km (~3.99M land cells at `res 6`), multi-resolution cross-fades needed synchronization to prevent visual artifacts, and the legend pill needed to sit in the header bar alongside the hover readout.

Decisions:

1. **6 km hex tier (`res 6`, up to `64x` zoom)**. Adds a fourth hex tier (~3.99M land cells cut into 2,441 resolution-2 patches of ~260 km) with zoom up to `64×`. All three appearances (`Classic`, `Topographic`, `Satellite mosaic`) support `6 km`, with sub-texel bilinear sampling within the 900-row surface slice for smooth terrain/imagery interpolation. Hover labels (`hex-regions-v2-r6.json`, 4,247 regions, 122,449 towns) cover 6 km hexes with 3-ring (~20 km) town fallback. Binary files now cover all four levels (`hex-map-v2-r{3,4,5,6}.bin`).
2. **Fluid synchronized resolution transitions**. When target patches are ready, the viewport runs a synchronized 220 ms cubic ease-out transition where the active resolution owns borders and `u_base` land backdrop while hex cells cross-fade and scale (`u_morph`).
3. **Top-bar legend pill placement**. The compact legend pill (`Cities (N)`, `Countries`, `GeoNames`) sits in the top right header bar next to the hover readout rather than inside the bottom-left corner of the map canvas.

Closure: in the tree on `main`, verified in local Chrome with 6 km tier across all three looks, hover labels, fluid transitions, and top-right legend, with 12 files / 86 tests passing. Production deployment and real-device checks remain open.

### Travel map 6 km surface slices and every-frame 3D limb patch visibility — 2026-11-27

Why: Bilinear smoothing of the smaller 1800×900 surface slice blurred the 6 km tier, and a throttled 2D raycast for patch visibility dropped foreshortened patches at the 3D globe limb.

Decisions:

1. **Native `5400 × 2700` (`rows: 2700`) res-6 surface slices**. Topographic (`public/data/surface-topographic.png`) and Satellite mosaic (`public/data/surface-satellite.png`) now include a dedicated high-resolution slice for the `6 km` (`res 6`) tier so fine terrain and Blue Marble imagery render sharply.
2. **Every-frame 3D/2D patch-anchor horizon check**. Detail patches check their anchor position every frame (`g.z >= -0.38` for `res 1`, `g.z >= -0.22` for `res 2`) so spinning the 3D globe never drops continent patches at the limb.
3. **Top-left legend pill and fixed 28px hover header**. The legend pill sits at the top-left of the canvas (opposite the appearance dropdown), and the place hover bar stays a fixed single-line height (`28px`).

Closure: in the tree on `main`, verified in local Chrome with 86 tests passing and 0 lint/typecheck errors. Production deployment and real-device checks remain open.

### Section 26.52 — Idle-Spin Zoom-Out Behavior on `/travel` — 2026-11-28

Why: To return the 3D globe smoothly to the whole-world view and equator when idle, providing a polished reset after inspecting a location.

Decisions:

1. **Idle-spin exponential zoom-out**. When the 3D globe resumes its idle spin after 12 seconds of inactivity and gently springs its latitude tilt (`offsetLat`) back to the equator (`0`), it now also smoothly zooms out exponentially (`Math.exp(Math.log(Math.max(0.98, drag.targetZoom)) * (1 - zoomEase))`) back to `1.0x` whole-world view on the same ramp (`IDLE_SPIN_RAMP_MS`). `releaseTargets` clears `holding` on user drag/wheel/pinch so idle spin and zoom-out resume naturally after inspecting a location.

Closure: in the working tree on `main` (uncommitted), verified with Vitest (`90` tests), 0 lint/typecheck errors, clean build, and graphical audits.

### Section 26.52 — Live Location Hex Refinements and Topographic Elevation Labels — 2026-11-28

Why: To keep the user's current zoom level intact when locating themselves on the map, highlight only the pure H3 hexagon without a redundant center dot, and disambiguate topographic altitude labels from H3 hex sizes.

Decisions:

1. **Zoom-preserving live-location hex highlight**. Removed the circular location dot and forced zoom jump so clicking the `LocateFixed` button keeps the current zoom level and pans/rotates to the user's position, illuminating only the exact H3 hexagon with a sky-blue fill and stroke (softening slightly at street zoom to keep labels readable).
2. **Topographic elevation legend labels**. Updated `Topographic` elevation legend pill labels from `0 m · 250 m · 1 km · 2 km · 4 km+` to `Lowland · Hills · 1,000 m · 2,500 m · Peaks` so altitude metres never look like `1 km` / `2 km` H3 hex size labels.

Closure: in the working tree on `main` (uncommitted), verified with Vitest (`90` tests), 0 lint/typecheck errors, clean build, and graphical audits.

### Section 26.52 — Live Location Hex Highlighting on `/travel` — 2026-11-28

Why: To allow visitors and owners to instantly locate themselves on the global H3 hex map using browser geolocation.

Decisions:

1. **`LocateFixed` live-location button and H3 resolution matching**. Added a live-location button in the bottom-right map toolbar (`DotMatrixGlobe.tsx`) that requests browser geolocation (`navigator.geolocation.getCurrentPosition`), flies the 3D globe or 2D flat map to the user's coordinates, and highlights the user's exact H3 hexagon at whichever resolution tier is currently rendered (`120 km` `res 3` through `1 km` `res 8`) across all 8 map appearances with a glowing sky-blue hex outline, center beacon dot, `"You"` legend swatch, and `"You are here"` hover readout.

Closure: in the working tree on `main` (uncommitted), verified with Vitest (`90` tests), 0 lint/typecheck errors, clean build, and impeccable UI audits.

### Section 26.52 — Theme-Adaptive Classic Appearance and Screen-Grid Removal — 2026-11-28

Why: To consolidate redundant vintage/blueprint appearances into a single theme-adaptive `Classic` mode, and to remove distracting square screen-space grid overlays across the 3D hex globe.

Decisions:

1. **Theme-adaptive `Classic` appearance**. Consolidated `Classic`, `Vintage atlas`, and `Blueprint` into a single `Classic` mode that adapts to the active site theme: rendering 19th-century antique ochre/amber parchment engraving with antique teal-parchment ocean (`#6b8e88`) in light mode, and a Prussian-blue cyanotype blueprint with chalk-white drafting ink in dark mode. Reduced appearance options to 8 distinct styles and migrated stored legacy preferences.
2. **Removal of square screen-space grid overlays**. Removed all square grid overlays (`gratLine`, `draftGrid`, `mgrsLine`, `crossGrid`) from `HEX_FRAGMENT` in `hexGlRenderer.ts` so no flat 2D square lines draw across the 3D hex globe.

Closure: in the working tree on `main` (uncommitted), verified with Vitest (`90` tests), 0 lint/typecheck errors, clean build, and impeccable UI audits.

### Section 26.52 — Rendering, Viewport Coverage, and Appearance Grading Fixes on `/travel` — 2026-11-28

Why: To resolve edge tile cutoffs at mid/high latitudes, ensure deep-zoom satellite clarity, and provide distinct, high-contrast appearance grading for `Tactical recon` and `Vintage atlas`.

Decisions:

1. **Expanded 6x6 tile atlas and latitude correction (`SlippyTileAtlas`)**. Expanded the slippy-tile window from `4x4` (`1024x1024`) to `6x6` (`1536x1536`), divided the viewport's spherical angular span by `Math.max(0.22, Math.cos(center.lat))` to account for Web Mercator longitude foreshortening at mid/high latitudes (e.g., 51°N in the UK/Europe), and centered `[x0, y0]` symmetrically with `Math.round(cx - gridW / 2)` to eliminate right-edge vertical tile cutoffs.
2. **Deep-zoom satellite per-fragment blending (`Satellite mosaic`)**. At `res >= 6`, Satellite mosaic passes per-vertex `v_tileUv` and smoothly blends from flat mosaic color (`v_color`) to crisp per-fragment satellite imagery (`smoothstep(4.5, 11.0, apothem)`) while keeping hex seams.
3. **Distinct appearance grading (`Tactical recon` & `Vintage atlas`)**. `Tactical recon` streams inverted `OpenTopoMap` contours/roads into glowing neon ultraviolet & phosphor-emerald radar vectors (`acme-military.pages.dev` style); `Vintage atlas` uses antique ochre/amber parchment with copperplate burnt-umber ink, graticules, and antique teal-parchment ocean (`#6b8e88`) to avoid mixing with light-mode Classic.

Closure: in the working tree on `main` (uncommitted), verified with Vitest (`90` tests), 0 lint/typecheck errors, clean build, and graphical audits.

### AWS Terrarium DEM Integration and Surface Color-Scale Legends — 2026-11-28

Why: To eliminate dark dot speckles caused by text/symbol labels on Esri Topo tiles at fine zoom, and to provide intuitive colour-scale legends for thematic map modes.

Decisions:

1. **AWS Terrarium DEM for Topographic detail (`res >= 6`)**. Switched fine Topographic tiles from Esri World Topo to AWS Terrarium Digital Elevation Model (`s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png`). Shaders decode elevation in metres (`(R * 256 + G + B / 256) - 32768`) and map it through the exact 8-band hypsometric palette with a 6% feathered window border for seamless continuity with the global NASA/GEBCO base.
2. **Compact surface color-scale legend pill**. Added a dynamic legend pill beneath the appearance dropdown for colour-coded modes (`Topographic`: `0 m` to `4 km+`; `Tabletop realms`: biomes; `Night lights`: unlit to metros; `Tactical recon`: terrain to thermal).

Closure: in the tree on `main`, verified with Vitest, 0 lint/typecheck errors, clean build, and impeccable UI checks.

### Six Shader-Graded and Tile-Backed Map Appearances — 2026-11-28

Why: To replace redundant OSM variants and `map-tile-proxy` with six polished, distinct thematic map appearances (`Night lights`, `Tactical recon`, `Military staff`, `Vintage atlas`, `Blueprint`, `Tabletop realms`) alongside `Classic`, `Topographic`, `Satellite mosaic`, and `Street map` (10 appearances total).

Decisions:

1. **Night lights (`night`)**. Streams NASA GIBS VIIRS Black Marble imagery at regional zooms and transitions to inverted OpenStreetMap glowing sodium-gold road filaments on a midnight-indigo globe with electric-cyan highlights.
2. **Tactical recon (`recon`)**. Grades satellite/terrain imagery into a deep ultraviolet/indigo and phosphor-green command console with CRT scanlines, micro-dot grid, and radial FLIR thermal heat blooms.
3. **Military staff (`military`)**. Streams OpenTopoMap contour and hillshade tiles with heightened contrast, MGRS tactical grid overlay, NATO APP-6 cyan city markers, and crimson country perimeters.
4. **Vintage atlas (`vintage`)**. Copperplate sepia engraving on warm aged parchment with paper grain and vermilion sealing-wax country outlines.
5. **Blueprint (`blueprint`)**. Prussian-blue cyanotype with chalk-white technical-pen linework, drafting grid, and construction-orange callouts.
6. **Tabletop realms (`tabletop`)**. Quantizes satellite and latitude data into painted board-game biome tiles (Glacier, Pine Forest, Meadow, Dunes, Badlands, Mountain Stone) with 3D directional lighting bevels, recessed hex grooves, and golden capital crests.

Closure: in the tree on `main`, verified with Vitest (`globeHelpers.test.ts`), 0 lint/typecheck errors, clean build, and impeccable UI checks.

### Supabase Edge Function `map-tile-proxy` and Keyed OSM Layers — 2026-11-27

Why: To support keyed commercial tile providers (`Cycle Map`, `Transport Map`, `Tracestrack Topo`, `MapTiler OMT`) securely without leaking API keys in frontend bundles, while providing robust fallbacks to key-free OSM and open tile families (`Standard (OSM)`, `CyclOSM`, `Humanitarian`, `Esri World Imagery`, `Esri World Topo`).

Decisions:

1. **`map-tile-proxy` Edge Function (`supabase/functions/map-tile-proxy/`)**. Validates layer names and integer `z/x/y` coordinates against a strict allowlist (zero SSRF surface), reads Thunderforest, Tracestrack, and MapTiler API keys from edge function secrets, enforces rate limits, and caps responses.
2. **Client-side proxy routing with fallback (`SlippyTileAtlas`)**. Routes keyed layers through `<VITE_SUPABASE_URL>/functions/v1/map-tile-proxy` with automatic fallback to direct key-free endpoints if the edge function is not yet deployed on hosted Supabase.
3. **Expanded map appearance menu**. Added `Standard (OSM)`, `CyclOSM`, `Humanitarian`, `Cycle Map`, `Transport Map`, `Tracestrack Topo`, and `MapTiler OMT` to the map appearance selector.

Closure: in the tree on `main` (not yet deployed to hosted Supabase), verified with Deno test suite (126 passed), Vitest travel tests (88 passed), 0 lint/typecheck errors, and clean builds.

### Live Web Mercator Slippy-Tile Streamer and Street Map Surface Mode — 2026-11-27

Why: To provide hyper-detailed street navigation, city neighborhoods, parks, and high-resolution satellite/topographic textures without bundling static raster slices or relying on server-side tile proxies.

Decisions:

1. **Client-side slippy-tile atlas streaming (`SlippyTileAtlas`)**. Streams a 4×4 (1024×1024) tile window around the viewport center up to zoom 14 (~10–30 m/px) using CORS-enabled `Image` loading, with a 256-tile LRU cache and parent-zoom fallback rendering while finer tiles load.
2. **WebGL2 tile atlas integration (`TEXTURE5`)**. High-resolution Esri World Imagery (Satellite mosaic), Esri World Topo (Topographic), and CARTO Voyager / OpenStreetMap (Street map) tiles are uploaded as a unified tile atlas and sampled per-hex or per-pixel in fragment shaders, with hex seams, visited city rings, country borders, and hover highlights overlaid.
3. **Dynamic source attribution and `MAX_ZOOM = 960`**. The map UI includes dynamic tile source attribution and supports zoom levels up to 960×.

Closure: in the tree on `main`, verified in local Chrome with all dot-matrix and travel tests passing, 0 lint/typecheck errors, and impeccable UI checks.

### On-demand `2 km` (`res 7`) and `1 km` (`res 8`) Travel map hex tiers — 2026-11-27

Why: To support high-zoom detail without shipping 80+ MB of static pre-expanded binary files for sub-6 km grids.

Decisions:

1. **Natural Earth `1:10m` country vectors (`hex-vector-10m.bin`)**. Added a ~1.6 MB pre-baked vector binary containing subdivided, Ramer-Douglas-Peucker simplified (~250 m / `0.0025°`), and `Int16`-quantized country polygons.
2. **Worker-side fine-tier synthesis**. Web Workers synthesize `res 7` (`2.4 km`) and `res 8` (`900 m`) on demand: interior compacted cells from `res 6` expand directly via `cellToChildren` and skip border checks when strictly interior, while only the coastal/border fringe (`r === 6`) is tested against local vector chunks in a 36×18 spatial grid.
3. **Six hex tiers and `MAX_ZOOM = 260`**. The map supports zoom up to 260× across six tiers (~120 km, ~45 km, ~17 km, ~6 km, ~2 km, ~1 km) with native res-6+ surface sampling and town/state hover lookup.

Closure: in the tree on `main`, verified in local Chrome with all tests passing and 0 lint/typecheck errors. Production deployment and real-device checks remain open.

### Fix double-coastline bug at 6 km (`res 6`) — 2026-11-27

Why: Because `res 6` uses resolution-2 patches (`patchRes = 2`) while `res 3`, `4`, and `5` use resolution-1 patches (`patchRes = 1`), coastal resolution-1 patches have 7 resolution-2 children where some are land and others are pure sea. The previous `hasLand` check incorrectly treated pure-sea resolution-2 sub-patches of a coastal resolution-1 patch as land, falling back to drawing the entire coarser parent patch with `backdropAlpha = 1` on top of the sibling `res 6` coastal patches and etching a double coastline one ring inside. Additionally, `shownAt(lat, lon)` previously queried the geometric container at `pRes` (`res 1` or `res 2`), which caused ~9% of `res 6` cells (e.g. in the Netherlands) to query an adjacent patch's state due to H3 child cell rotation (~19.1°).

Decisions:

1. **Strict sub-patch land checking (`hasLand`)**. Once `patchKeys[r]` is loaded, a sub-patch outside `patchKeys[r]` is correctly recognized as pure sea at level `r` and never falls back to a coarser parent patch.
2. **Zero backdrop alpha on coarse fallback patches**. Any temporary coarser fallback patch while the worker is still building uses `backdropAlpha = 0` so its borders never draw over finer coastal hexes.
3. **Exact parent-patch querying in `shownAt`**. `shownAt` now computes `const cell = latLngToCell(latDeg, lonDeg, this.displayed); const key = cellToParent(cell, pRes);` so hover hit-testing always queries the exact topological patch that owns and draws the cell.

Closure: in the tree on `main`, verified in local Chrome with clean single-coastline rendering at 6 km and correct hover hit-testing across all map looks, with 12 files / 86 tests passing. Production deployment and real-device checks remain open.

### Travel keeps daylight separate from the map style — 2026-12-12

The owner wanted fewer looks while keeping both full satellite imagery and a view of where the sun is up. Live daylight is a remembered switch on the Satellite globe. Classic follows the site theme independently. Survey combines the two contour styles, so saved Military Staff and Tactical Recon choices both reopen on the same map. Saved Night lights opens Satellite. Ocean floor falls back to Classic.

### A hex level change waits only for what is on screen — 2026-12-19

Decision: the travel map changes hex level as soon as the patches on screen are built. The next level in the direction of the zoom is fetched and built ahead, and a fast zoom shows the nearest level that is ready. On the way out the finer level stays until a coarser one is built or its cells are too small to draw. The 220 ms cross-fade stays, but runs in half that while another level is already waiting, because queued fades had become the limit on a very fast zoom.

Reason: the frame rate was already about 60 fps. The slowness was finer grids arriving late: each level waited for a full file decode and a wide off-screen margin, and a fast zoom threw away every half-built level.

Rejected: building the in-between levels first when the view is several levels behind. In a simulation it made some zooms better and others worse.

Rejected: hiding the coarse patches that show at newly exposed edges during a fast zoom out. The alternative is gaps that look like sea. Coarse patches are left out only in the off-screen margin, where they would cover finer ones.

### Small hexes are named by the street inside them — 2026-12-19

Decision: a 350 m or 130 m hex takes the street with the most length inside it, measured against the lines in OpenStreetMap's zoom 14 tiles, followed by the place it is in. Roads count for more than footpaths, a river or a tunnel counts only when nothing else crosses the hex, and railways never count. No label says "near" any more: a hex with no named place shows its region and country, or the country alone where the region is uncertain.

Reason: place labels are single points, so they could only ever say what was close by, and dozens of neighbouring hexes shared one name. The same tile source, already allowed by the content policy and credited on the map, has the real line of every named street. A tile of about 160 to 320 KB in a city covers about 2 km. It loads only once the pointer has rested for 150 ms, and stays in the worker.

Rejected: Nominatim reverse geocoding. It returns a full address, but its usage policy forbids reverse queries in a grid.

Rejected: naming hexes by shops and landmarks. The points in the tiles are mostly information boards, pitches and vending machines, and a park is one point, so only one of its hexes would get the name.

Rejected: adding the region or the 6 km catalogue's town to small hexes. Its cells are too coarse: Camden has none of its own, so Camden Town read "Westminster". A region is used only when the land all round agrees on it.

Boundary: neighbourhoods have no outline in this source. The second half of the name is the best match by distance, so a hex on the edge of two can show the other one, and beside a border it can show the neighbouring country's. Parks and airports without named paths show only that place. The tiles do not mark tunnels, so one is spotted by its name.

### The finest hex is 50 m, named by the door nearest the pointer — 2026-12-20

Decision: add one level below 130 m, at 50 m, and stop there. Such a hex holds several doors, so the pointer's own position picks between them: the nearest building, business or house number inside the hex, else the nearest street. Every size is now a row in one table (`DETAIL_LEVELS` in `hexDetail.ts`), so another level is another row.

Reason: the tile already loaded for street names also holds house numbers and named places, so the level costs no extra service and almost no extra download. Only hexes on screen are built, so a finer level draws no more of them than a coarser one.

A house number comes without its street. Taking the nearest street was wrong for about one in six of OpenStreetMap's own addresses in London, Paris and Berlin, mostly on corners. Asking that street to be at least 10 m nearer than any other makes the numbers shown right for 97% in London, 96% in Paris, 92% in Phoenix, 91% in Bengaluru (counting "12th Cross" and "12th Cross Road" as one street), 89% in Berlin and 86% in Sydney, and leaves the number off otherwise. A bigger lead, favouring main roads and guessing from neighbouring numbers were tried; none was clearly better. Japan numbers buildings by block, so no house numbers are shown there.

Rejected: a 19 m level. In one sample tile per city, 73% of built-up 19 m hexes had a name in New York, 13% in Tokyo and none in Lagos. Hex corners are stored as plain 32-bit numbers, which drift by up to 0.8 px on a 17 px hex, and phones would need a deeper maximum zoom.

Rejected: Overture's address files (no UK or India, and far too large to host here) and Google's geocoder (paid per lookup, with limits on storing what it returns).

Boundary: coverage is OpenStreetMap's. In the same tiles, half or more of built-up 50 m hexes had a door or a named place in New York, Paris, Phoenix, Berlin, London, Cairo, São Paulo, Bengaluru and Sydney, a third in Tokyo and almost none in Bulawayo or Lagos, where the street shows instead. Venice numbers by district, so a number there can show with the wrong street. Built-up coast that the 1:10m outlines leave in the sea is filled in as the next section describes.

### Small hexes take missing coast from the place name tiles — 2026-12-20

Decision: at 350 m and finer, a hex that Natural Earth's 1:10m outlines put in the sea is land if its centre is dry in OpenStreetMap, and belongs to the country whose outline is nearest, within about 11 km. The water comes from the zoom 10 tiles the page already loads for place names, so it costs no request, no data file and no upkeep. It only ever adds land. Without a tile the outlines stand. Each tile's water is kept for the whole visit, because the page never loads the same tile twice.

Reason: the outlines left built-up coast with no hexes and so no names. Share of doors lost in one zoom 14 tile each, at 130 m, before and after: Copenhagen's old centre 86.5% to 0.5%, South Mumbai 81.1% to 0.8%, Hong Kong Central 29.5% to 1.3%, Brighton 13.9% to 0%, Lower Manhattan 10.0% to 1.1%. Venice, Istanbul, Canary Wharf, Geneva and Southampton stay at 0.2% or less.

Rejected: sharper Natural Earth data. Its full-precision outlines still lose 73% of South Mumbai.

Rejected: a coastline file of our own. The source is a 933 MB download that has to be fetched and cut again by hand, it adds megabytes to the site, and it brings the Open Database Licence into the repository.

Rejected: water from the zoom 14 tile under the pointer. It is no more accurate than zoom 10 here, and could only fill in hexes around the pointer.

Rejected: land where any corner is dry. It saves a few more doors but puts hexes over open water along every coast.

Boundary: OpenStreetMap's `ocean` layer leaves out lagoons and dammed seas such as the IJsselmeer, so `water_polygons` counts as water too. Sea that the outlines call land keeps its hexes: Mumbai's Back Bay is the clearest case. The new hexes appear when the tile arrives, after the zoom has settled. An island split by canals can still lose its 350 m hex: 16% of doors in one Copenhagen harbour tile, down from 27%, and 1.8% at 130 m.

### The idle spin waits while a place is named — 2026-12-20

Decision: the globe's idle spin, and the zoom out that comes with it (Section 26.52), does not start while a country, hex, route or stop is named above the globe or open beside it. The 12 s wait runs from when the name goes. At any zoom, and for a mouse resting on land as well as a tapped hex.

Reason: 12 s after the last touch the globe zoomed out and turned away from the street someone had just tapped, on a phone with no way to hold it but the two-minute padlock. Under a resting mouse it also turned a different country under the pointer while the name stayed the same.

Rejected: holding only when zoomed in. A country tapped on the whole globe still turned out of sight with its name showing.

Rejected: a longer wait. It moves the problem and slows the return to the overview that 26.52 wanted.

Boundary: a zoomed-in globe with nothing named still returns to the overview after 12 s. On a phone a tapped name stays until the sea is tapped, so the globe stays still until then.

### Journeys left out of an import are remembered — 2026-12-20

Decision: when the owner saves an itinerary import, the source keys of new rows they unticked go into `travel_import_declined`, owner-only like the keys themselves. The next import of the same history shows those rows unticked and hidden behind a count, and ticking one saves it and forgets the record. The record is written before the journeys, so a failed save can be retried from the same preview.

Reason: an export repeats the whole history, so a flight the owner chose not to keep (a friend's, a booking never taken) came back as new on every import.

Rejected: the browser's own storage. The record would differ per device and vanish when site data is cleared.

Rejected: a saved itinerary row marked as declined. Every Travel read, count and public query would then have to filter it out.

Boundary: the record is not part of the portable backup, so a restore offers those rows again. A key changes if the CSV column mapping changes, and the row is then new again.

### Travel planning and photo privacy — 2026-12-22

Publishing a trip leaves the owner’s saved places and packing list private. A trip can include ideas the owner never visited and personal equipment they would never put in a public journal. Planned journeys appear in the trip preview and stay out of completed journey totals.

The heatmap reads original GPS data on the device and forgets it when Travel closes. This keeps the existing journal upload rule intact. Uploaded copies lose their metadata before they leave the device.

### Bulk publishing is an allowlist, and a look-alike flight stays unticked — 2026-12-26

Decision: "Publish N flights" publishes only completed flights whose title an import built, with no notes of the owner's own and no private trip. Anything else stays private and is published from its own details. The list is read again just before publishing, so an edit made in another tab is judged on its current text.

Reason: one tap must not publish words the owner wrote.

Decision: a flight that matches one already saved from another source is left unticked, with the reason shown. It is neither merged nor dropped. Ticking it saves it as a new row.

Reason: sources name the same flight differently, so a guess must stay the owner's to overrule.

### The passport counts journeys, not countries — 2027-01-01

Every completed journey gets one sticker, for the place it arrived. Its shape, colour and lean come from a number made from the journey itself, so nothing is stored and it never changes. The pages are an ordinary sideways scroll that comes to rest on a page: the phone does the turning, which stays smooth under the finger, and the tilt is added only where the browser can tie it to the scroll.

The shared picture leaves private journeys out until the owner switches them on, as a picture once sent cannot be taken back.

### A city or booking is one Back step, and a private link looks like a dead one — 2027-01-02

A city or booking opens over a page, so opening one adds one step to the browser's history. Whatever is opened from it uses that step again, and closing it goes back. Otherwise reading through a trip's bookings leaves a pile of steps between the owner and the page they started on. One reached by a link has no page of Travel beneath it, so closing it only tidies the address.

The address is the only record of what is open. Before, the page kept its own copy, and Back could change the address while the page stayed.

A link that finds nothing is tidied without a message, whether the record was deleted, misspelt or is private. A message such as “this trip is private” would confirm that it exists. The address waits until it is known who is reading and the rows are in, so the owner's own link is not thrown away while it loads.

Rejected: remembering the open city or booking between visits, as views and filters are. Travel would open on top of something the owner had finished with.

The owner chose to leave a city's address as its country code and coordinates. A visitor opening a link to a private city sees nothing, though the text of the link still says where it is. Rejected: hiding the place, which needs another kind of ID for cities.
