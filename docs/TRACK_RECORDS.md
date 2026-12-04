# Track Records

The animated circuit module — section 04 of the page, and the reason the site
exists.

## What it does

Pick a region (Europe / America / Asia-Pacific), pick a circuit from the list, and
the panel leads with that circuit's **personal best**, the largest number in
the section. A car marker then drives the lap around the circuit outline. As it
goes:

- the outline fills in cyan behind it, with a short bright trail pinned to the
  marker;
- a small cyan replay clock beside the personal best counts up and lands
  **exactly** on it as the marker crosses the start/finish line;
- three sector bars fill in sequence, each across one of the circuit's real
  timing sectors, whose boundaries are ticked on the map;
- a driver plate follows the marker, flipping to its other side before it would
  run off the panel edge.

## Why it is the centre of the site

Everything else on the page is a claim: a bio paragraph, a timeline, a grid of
results. This section is the only one that _demonstrates_ something. A lap time
in a table is a number; a lap time counting up while a marker traces the actual
circuit is a performance. It is the piece a sponsor or a team manager will
remember, and it is the piece that justifies the site being a bespoke build
rather than a template.

It is also, by a wide margin, the most complex thing here — hence its own
module boundary and its own document.

## Public API

The rest of the app may import **only** from
`src/features/track-records/index.ts`:

```ts
export { TrackRecords } from './components/TrackRecords';
export type { TrackRecordsProps } from './components/TrackRecords';
export type { Track, TrackId, TrackRegion } from './data/types';
```

`sections/TrackRecords/TrackRecords.tsx` renders the section chrome (anchor,
`SectionHeading`, spacing) and drops `<TrackRecords />` inside. It knows
nothing else about the module.

It imports it **lazily** — `lazy(() => import('@/features/track-records'))` —
so the whole module ships as its own chunk, off the critical path. That makes
the section file the only importer, and it has to stay that way: a static
import of any _value_ from the index anywhere else folds the module back into
the main bundle without an error or a warning. Type-only imports are erased
and cost nothing. While the chunk loads, `TrackRecordsPlaceholder` holds the
module's footprint, from heights measured at 390×844 and 1440×900. If the
layout here changes, re-measure them: on the dev server, block requests
matching `features/track-records` so the placeholder stays up, and compare
its height with the loaded module's at both sizes. They should be equal to
the hundredth of a pixel — last measured 887.14px and 743.64px. (Before plan
05 they were 39px and 47px apart: the OpenStreetMap credit line had been added
under the map and never to the placeholder.)

## The `Track` type

Defined in `features/track-records/data/types.ts`. Data lives in
`features/track-records/data/tracks.ts` — 14 circuits: 5 Europe, 6 America,
3 Asia-Pacific (`APAC`: Mount Panorama, Fuji and Okayama). They are the
circuits Yavuz has a lap at in iRacing, each with his fastest lap there in any
car and any session; see [Real lap times](#real-lap-times) below.

| Field     | Type          | Unit / format                                                     | Example                          |
| --------- | ------------- | ----------------------------------------------------------------- | -------------------------------- |
| `id`      | `string`      | 3-letter code, unique                                             | `'NOS'`                          |
| `region`  | `TrackRegion` | `'EUROPE' \| 'AMERICA' \| 'APAC'`                                 | `'EUROPE'`                       |
| `name`    | `string`      | Display name                                                      | `'Nordschleife'`                 |
| `lap`     | `string`      | **`M:SS.mmm`** — a string, not a number                           | `'6:26.143'`                     |
| `car`     | `string`      | The car the lap was set in, as iRacing names it                   | `'Ford Mustang GT3'`             |
| `length`  | `string`      | Unit baked into the string                                        | `'20.832 KM'`                    |
| `corners` | `number`      | Count                                                             | `73`                             |
| `country` | `CountryCode` | Key into `COUNTRIES` in `flags.ts`                                | `'DE'`                           |
| `path`    | `string`      | SVG `d` in the 1000×620 viewBox, from `trackPaths.ts` (generated) | `'M578.6 189.4L533.7 235.3 … Z'` |

Two of these are worth explaining:

**`lap` is a string on purpose.** It is authored in display form and it _is_
the display form; `parseLapTime()` converts it to milliseconds when the
chronometer needs a number. Storing milliseconds instead would mean formatting
on every read and would let the list and the panel drift apart. A test asserts
all 14 values round-trip through `parseLapTime` → `formatLapTime` unchanged,
which is exactly the guarantee that keeps the panel and the list agreeing.

**The flag is a CSS gradient, not an image.** `country` resolves through
`COUNTRIES` in `flags.ts` to a gradient and a country name. A flag PNG per
circuit, at 20×13, would be fourteen requests for a few hundred pixels; the
gradients render sharp at any size and cost nothing. They are applied as a
`style` background — data, not a hardcoded design value — and the name is what
makes the chip accessible to anyone who cannot see or does not recognise it.

**`path` is the one field nobody types.** `tracks.ts` reads it from
`trackPaths.ts`, which is generated from OpenStreetMap — see
[Real geometry](#real-geometry-the-openstreetmap-pipeline) below. Everything
else in `tracks.ts` is hand-maintained, so changing a lap time never means
running a script.

### Real lap times

The lap times are Yavuz's own iRacing personal bests, read off his profile in
November 2026 (they replaced the handoff's placeholder times, and with them
the circuits he had never driven: Nürburgring GP, Zandvoort, Imola,
Silverstone, Red Bull Ring, COTA, Watkins Glen, Interlagos and Suzuka). The
profile lists a best per car, per layout and per session; the site shows one
number per circuit, so the rule is:

- **The fastest lap at the circuit, in any car and any session.** Practice,
  qualifying and race all count; `car` names the car it was set in, and the
  panel shows it (`… · FORD MUSTANG GT3 · IRACING`).
- **One layout per circuit, the one the time is for.** Spa is the Grand Prix
  layout (iRacing's "Grand Prix Pits"), Fuji the Grand Prix circuit with the
  chicane, not the faster no-chicane variant, and the Nürburgring is the
  Nordschleife on its own (iRacing's "Industriefahrten", 6:26.143) rather than
  one of the three combined 24h/VLN/Long layouts. Barcelona's "Historic"
  layout is left out for the same reason.
- **A circuit with no lap is not listed.** Nothing is invented to fill a tab.

To add a circuit he has since driven: pin it in `circuits.json`, run
`node docs/assets/generate-track-paths.mjs --fetch --changed`, then add the row
to `tracks.ts` with its published length and corner count.

Module-level constants, also in `types.ts`:

| Constant                       | Value            | Meaning                                     |
| ------------------------------ | ---------------- | ------------------------------------------- |
| `TRACK_VIEW_WIDTH` / `_HEIGHT` | 1000×620         | The coordinate space every path is drawn in |
| `TRACK_VIEWBOX`                | `'0 0 1000 620'` | Applied to the `<svg>`                      |
| `LAP_DURATION_MS`              | 12000            | On-screen lap duration at 1× (see below)    |
| `TRAIL_LENGTH`                 | 70               | Bright trail length, in path units          |

## The critical rule: real lap time ≠ on-screen duration

**These are two independent concepts and must never be conflated.**

- **Real lap time** is the driver's personal best — `track.lap`, e.g.
  `'1:54.318'`. The panel leads with it, and it is what the chronometer — the
  replay clock beside it — counts out.
- **On-screen duration** is how long the marker takes to travel the circuit —
  `LAP_DURATION_MS / speed`, i.e. 12 seconds at 1× and 6 seconds at 2×. It is
  the same for every circuit.

The two are related by exactly one line, in `useLapAnimation`:

```ts
// The lap clock advances on screen time… (wrapping one frame late — see below)
const lapSoFar = fraction.current >= 1 ? fraction.current - 1 : fraction.current;
fraction.current = lapSoFar + (delta * speed) / LAP_DURATION_MS;
const progress = Math.min(1, fraction.current);

// …the marker goes where the circuit's speed profile puts it at that time…
const lapDistance = distanceAtTime(speedProfileFor(track.path, track.length), progress);

// …and the chronometer scales the real lap time by the clock.
chrono.textContent = formatLapTime(progress * parseLapTime(track.lap));
```

So the displayed time is `progress × lapMs`. At `progress = 1` the profile puts
the marker back on the line and the chronometer reads the personal best, to the
millisecond — no matter how long the real lap actually is.

**The wrap is one frame late on purpose.** It used to be a plain `% 1`, which
never drew a frame at 1: the reading jumped from just under the personal best
to just over zero, and the one number the section exists to show was never on
screen. Now the frame that reaches the line is drawn at exactly 1 — marker on
the line, lap fully traced, sectors full, chronometer on `track.lap` — and the
next frame starts the new lap from whatever that frame overshot by, so the
average lap still takes `LAP_DURATION_MS / speed`.

**Why it has to work this way:** lap times across the fourteen circuits range
from 1:17 at Road Atlanta to 6:26 on the Nordschleife, and an endurance layout
can run to eight minutes. Nobody watches a dot crawl for eight minutes. If
the marker moved in real time the section would be unwatchable; if the
chronometer ran at screen speed it would show a number that is simply false.
Decoupling them keeps the animation watchable **and** the number true.

### The marker brakes for corners

The clock runs evenly, but the car does not. `lib/speedProfile.ts` gives each
circuit a speed profile built from its own outline:

1. It resamples the polyline every 4 m, scaled by the published length.
2. It measures how hard the outline turns over a short window.
3. It caps each corner at the speed its radius allows.
4. It runs a forward pass for acceleration and a backward pass for braking,
   twice round the closed lap so the start line is no seam.

Integrating length over speed gives a time-to-distance map, and
`distanceAtTime` reads it every frame.

So the marker brakes into a hairpin, rolls through it and accelerates out.
Because braking and traction limit how fast speed can change, it never jumps.
Both ends of the map are pinned: no time means no distance, and a whole lap
covers the whole circuit. So the critical rule above is untouched, and the
chronometer still lands on `track.lap` at the line. In between, the clock and
the marker now agree roughly as they would on a real lap, which they never did
at an even pace.

The constants are a loose GT3: about 1.7 g of cornering, 1.4 g of braking,
power-limited acceleration, 275 km/h. They were tuned against the handoff's
placeholder lap times, and still bring Yavuz's real ones — five different cars,
a Porsche Cup among them — inside the 15% that `speedProfile.test.ts` holds
every lap to. That catches a typo in a constant without pretending to be a
simulation of any one car.

The sector bars follow the marker, not the clock. Each spans one of the
circuit's real timing sectors (see [Real sectors](#real-sectors) below), so a
sector full of slow corners fills slowly, and a short one is over quickly.

**If you change this**, keep the invariant: _the chronometer must read exactly
`track.lap` at the moment the marker crosses the line._ The round-trip test in
`lib/formatLapTime.test.ts` protects the formatting half. The other half is
`components/TrackRecords.test.tsx`, which drives the real component through a
full lap of every circuit on a hand-cranked frame clock, in uneven frames, and
asserts the chronometer shows exactly `track.lap` at the line — the same string
as the personal best the panel leads with — and never passes it.

A future improvement is a per-track `displayDurationMs`, so a short technical
circuit and a long endurance circuit can differ on screen. The scaffold's
original type had that field, and it is a good idea — the design's prototype
simply hardcoded one global value, so that is what shipped.

## Animation architecture

```
 track.path (SVG d string)
        │
        ▼
 <path data-lap="base">                     rendered once per selection
        │
        │ getTotalLength()                  measured once per path, cached
        │ distanceAtTime(profile, fraction) speed profile, built once per path
        │ getPointAtLength(distance)        called once per frame
        ▼
 useRafLoop  ──►  direct DOM writes         never React state
        │
        ├─ progress path   d = slicePolyline(outline, 0, distance)
        ├─ trail path      d = slicePolyline(outline, distance − 70, distance)
        ├─ car marker      transform="translate(x,y)"
        ├─ replay clock    textContent = formatLapTime(fraction × lapMs)
        ├─ sector bars ×3  style.width = fill% of distance, not time
        └─ driver plate    transform, in panel pixels, with edge flip
```

**Why `getPointAtLength` and not keyframes.** The marker has to follow an
arbitrary circuit shape. Hand-authoring keyframes per circuit would be twelve
sets of hand-tuned data that drift the moment a path changes. The browser's own
path geometry gives an exact point for any distance along the curve, for free
— and it kept working, untouched, when the handoff's sketches were replaced
with real circuit geometry.

**Why the progress and trail are cut, not dashed.** They used to be the whole
outline each, revealed by `stroke-dasharray`. On an iPhone — Chrome too, since
every iOS browser draws with WebKit — the Nordschleife, by far the longest
outline, came out as three copies of the progress and its trail, each starting
at a sector line (December 2026). No desktop engine reproduced it, desktop
WebKit included. The outlines are plain polylines, so the loop now writes each
path just the stretch it covers, and nothing is left to a dash.

**Why direct DOM writes.** One frame touches the progress line, the trail, the
marker transform, the chronometer text, three sector widths and the plate
transform. Routing that through React state would re-render the subtree sixty
times a second to change values React does not need to know about. The loop
mutates the nodes and React never re-renders.

**How the loop finds its nodes.** Components tag their elements with
`data-lap="base|progress|trail|dot|start-finish|chrono|label|map"` and
`data-lap-sector="0|1|2"`. `useLapAnimation` receives one container ref,
resolves all of them once with `querySelector`, and caches the result until
`basePath.isConnected` goes false (i.e. React swapped the subtree).

This is deliberate, not a shortcut. The obvious alternative — building a bag of
ref objects and threading it down through props — puts mutable values in the
render path, which React's compiler lint rules reject outright ("cannot access
refs during render"). Callback refs stored in a `useMemo` hit the same wall
once the compiler taints them. The `data-*` approach keeps refs out of the
component API entirely: `CarMarker` takes no props, `SectorBar` only a
`className`, and `LapTimer` only the personal-best string it renders and a
`className` — the loop finds the replay clock beside it on its own.

**Visibility gating.** The loop only runs while the section is on screen, via
`useInView({ once: false })`. There is no reason to burn frames on a panel
three screens away.

## Path requirements

Every `path` is a **polyline**: `M x y`, then `L x y` for each vertex, then
`Z`, with coordinates rounded to 0.1 units. It **must** be:

1. **A single continuous subpath.** Exactly one `M`. The marker is positioned
   by `getPointAtLength()`, which walks one subpath; a path split into pieces
   makes the marker teleport between them, and the progress dash fills in the
   wrong order.
2. **Closed, without repeating its first point.** It ends in `Z`, which draws
   the closing segment itself; repeating the first vertex before `Z` would add
   a zero-length segment at the start line.
3. **Started on the start/finish line, running in the direction of travel.**
   The first vertex _is_ the line, so `getPointAtLength(0)` is where the S/F
   tick goes and where the chronometer reads `0:00.000`, and the path runs the
   way the cars do. Nothing downstream applies an offset, so nothing
   downstream can get one wrong.
4. **In the 1000×620 viewBox, aspect preserved,** inside a 48-unit margin so
   the S/F tick and its label are never clipped at an edge. North up, unless a
   quarter turn draws the circuit at least 1.25× larger — then it is turned so
   it lies landscape. A circuit is never stretched.

**Relative commands (`m`, `l`, `c`) are never emitted** — the single-`M` test
greps for move commands, and relative authoring invites accidental subpath
splits. Polylines rather than curves: at 87–152 vertices a lap with
`stroke-linejoin="round"` they read smooth, and they keep `getPointAtLength()`
exact and cheap.

The generator refuses to write a path that breaks any of this, and the
data-integrity test in `lib/svgPath.test.ts` re-checks (1) and (2) for all
fourteen circuits.

> **Do not hand-edit these strings, and do not inline them in `tracks.ts`.**
> They are generated into `trackPaths.ts` from committed inputs, so a patch is
> overwritten by the next regeneration — and fails `--check`, in CI, until it
> is. Change `docs/assets/circuits.json` and regenerate instead.

## Hooks

| Hook                | Responsibility                                                                                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `useTrackSelection` | Which region is filtered and which circuit is selected. Switching region always lands on that region's first circuit, so the panel is never empty.                 |
| `usePlayback`       | _Intent_ only: playing or paused, 1× or 2×. Starts paused under `prefers-reduced-motion` — the design auto-plays, but "reduce motion" means nothing moves unasked. |
| `useLapAnimation`   | The frame loop. Owns the lap fraction, resolves the DOM nodes, and performs every per-frame write.                                                                 |
| `usePathPoint`      | Path geometry access with the total length memoised per `d` string — `getTotalLength()` is not free and only changes when the circuit changes.                     |

`usePlayback` and `useLapAnimation` are separate on purpose: intent versus
execution. The controls can be tested without a running `requestAnimationFrame`,
and the loop has no opinion about what the buttons do.

## Components

| Component          | Notes                                                                                                    |
| ------------------ | -------------------------------------------------------------------------------------------------------- |
| `TrackRecords`     | Orchestrator. Region tabs, the container ref, and the responsive grid.                                   |
| `TrackList`        | Desktop rows and the mobile chip scroller — same data, media-query choice.                               |
| `TrackListItem`    | One desktop row: index, flag chip, name, best lap.                                                       |
| `TrackPanel`       | The right-hand panel. Its header is a column: name then timing on desktop, timing first on mobile.       |
| `TrackMap`         | The SVG: base outline, progress, trail, sector ticks, S/F tick across the straight, marker, plate.       |
| `CarMarker`        | Bright core inside a cyan halo. No props — moved by attribute.                                           |
| `DriverLabel`      | HTML overlay plus leader line. Never rotates; flips side past 66% of panel width.                        |
| `LapTimer`         | The timing block: the personal best, rendered by React, and the replay clock (`0:00.000`, loop-written). |
| `SectorBar`        | S1/S2/S3 bars.                                                                                           |
| `PlaybackControls` | PAUSE/PLAY and 1X/2X.                                                                                    |

### The panel leads with the personal best

The personal best is what the section is named for, so it is the largest
number in it: 56px on desktop, 40px on a phone, in plain white, rendered by
React from `track.lap` — the string the list shows — and never moved by the
loop. The chronometer is the secondary readout, labelled **Lap replay**: 20px
and 16px, in the working cyan of the marker and the line it traces, with a
car-dot glyph that says which moving thing it belongs to. It counts up to the
personal best and lands on it at the line.

It used to be the other way round. The running clock was the biggest figure
in the section, labelled "Lap time", and the personal best only appeared at
list size, so a visitor read `0:08.044`, caught at a random moment of the
on-screen lap, as the record.

The two sit in a `<dl>` — two labelled values, each label before its value — so
a screen reader hears "Personal best, 1:54.318". The replay keeps
`role="timer"` and `aria-live="off"`, and is named by its visible label through
`aria-labelledby`, like every UI label here in English.

The block is a wrapping flex row aligned on _last_ baselines. Where the panel
is wide enough (1440px) the replay sits beside the personal best, on the same
baseline as its digits; on a phone it drops beneath; at the very narrowest (a
768px viewport, where the panel is narrower than on a phone) its label and
value wrap apart rather than overflow. There is no breakpoint in it, because
the panel's width does not track the viewport's.

The desktop header used to be a wrapping row, the name beside the clock.
Whenever a name was too long to share the row — Nürburgring GP at 1440, for
one — the clock dropped onto a line of its own, so the panel's height depended
on which circuit was picked. As a column it is one height for all twelve,
which is also what lets the placeholder match it.

Every label in the panel that carries meaning — the two timing labels,
`S1`–`S3`, the length · corners line, the transport buttons — is at least 11px
at both design widths. The OpenStreetMap credit is 10px: small print, but it
must stay legible. The driver plate stays at 9–10px on purpose: it is
decorative and `aria-hidden`. It used to flip at a fixed fraction of the
map's width alone, and on a phone it ran off the panel's right edge on its way
to the Nordschleife's S3 (December 2026): there the plate is a third of the
map's width. The loop now measures it and flips whenever its side would leave
the panel, and on a 320px phone, where it fits neither side, slides it back
inside — so its size can change without retuning `LABEL_FLIP_AT`.

## Real geometry: the OpenStreetMap pipeline

The outlines are the real circuits, in the full configuration each lap is set
on — Suzuka's figure-eight with its crossover, Mount Panorama's run up the
mountain and down Conrod Straight, Watkins Glen's Boot, the Nürburgring's
Mercedes-Arena. They come from OpenStreetMap, through
`docs/assets/generate-track-paths.mjs`, and every one runs in its real
direction of travel. The module around them did not change: the type, the loop
and the components only ever depended on "one continuous closed path in this
viewBox".

### Two stages, and no network at build time

```
generate-track-paths.mjs --fetch  → docs/assets/circuit-rings.json   network; by hand, rarely
generate-track-paths.mjs          → data/trackPaths.ts               offline; deterministic
generate-track-paths.mjs --check  → asserts the two are in sync      offline; milliseconds; in CI
```

Overpass answers 429 and 504 under ordinary load, and returns different data on
different days, so `pnpm build` never touches it. `--fetch` freezes the pinned
OSM ways into `circuit-rings.json` — tags, node ids and coordinates, exactly as
returned — and everything after that is a pure function of two committed files.
That cache is also what gives `--check` something stable to check against, and
CI runs it after the tests, so a hand-patched `trackPaths.ts` fails the build.

The generator writes **geometry and nothing else**, into its own file.
`tracks.ts` stays hand-maintained and imports `trackPaths`; the export is typed
`as const satisfies Record<string, TrackGeometry>`, so naming a circuit the
generator did not emit is a compile error rather than `d="undefined"`.

### What is authored, and what is derived

`docs/assets/circuits.json` holds what the algorithm cannot infer, per circuit:

- **`osm`** — the pinned ids. Ten circuits pin the OSM relation that gathers
  their racing line. Road Atlanta has none, and Mount Panorama is a public
  road, so both pin their ways one by one.
- **`startLine`** — the timing line's coordinate, the compass heading of travel
  across it, and a `source` saying where it came from. Nine are OSM nodes
  tagged as the start/finish or finish line (the finish, where both are mapped:
  it is the line a lap is timed across). Watkins Glen, Road Atlanta and Suzuka
  have none mapped and are authored on the pit straight.
- **`sectorLines`** — the two intermediate timing lines, where S2 and S3
  begin, each a coordinate with a `source`. Or `null`, with a `sectorsNote`
  saying why the circuit has none. See [Real sectors](#real-sectors).
- **`excludeWays`** — ways the walk must never take, each with its reason. Only
  the Red Bull Ring needs any.
- **`simplify`** — per-circuit overrides of the tolerance, point limits and
  margin. None are overridden today.

Everything else — which ways form the lap, their order and direction, the
rotation, the point count — is derived, and logged when the generator runs.

### How a ring is built

1. **Collect ways.** Relation members with role `""` or `outer`, filtered by
   tag (`service=*`, `area=yes`, `raceway=pitlane`, `access=no`,
   `highway=service` are dropped), plus any ways pinned by id, which are taken
   as authored. Then `excludeWays` is subtracted.
2. **Walk a node graph** from the edge nearest the start line, setting off in
   the direction of the pinned heading. A `oneway` way only offers its
   direction of travel, so a heading that disagrees with the tagging fails
   loudly rather than drawing the circuit backwards. At a junction the smallest
   bearing change wins — a race track goes straight on, a pit lane peels off —
   and the decision is logged with its way ids.
3. **Close, or fail.** The walk must come back to the node it left. A dead end
   or an early revisit stops the generator with the dangling way ids and
   coordinates; a closure is never fudged. Suzuka's crossover is a bridge — the
   two carriageways share no node — so the walk never faces a choice there, and
   the figure-eight comes out as one self-intersecting ring.
4. **Rotate** so the first vertex is the start line itself, projected onto the
   track.
5. **Simplify** with Ramer–Douglas–Peucker in true metres (1 m tolerance, so a
   3.6 km and a 6.2 km circuit get the same fidelity), after rotating, so the
   algorithm's fixed anchor sits on a straight rather than flattening a corner.
6. **Orient.** North up, unless a quarter turn lets the circuit fill the
   landscape box at least 1.25× larger. North up, Watkins Glen drew 66 px wide
   on a 390 px phone; turned, it is 278 px. Of the two quarter turns the
   generator takes the one that puts the start line nearer the foot of the box,
   where broadcast maps tend to keep the pit straight. Six circuits turn
   (Nürburgring, Silverstone, Watkins Glen, Road Atlanta, Interlagos, Mount
   Panorama); the table in `trackPaths.ts` records which way. `view.turn` in
   `circuits.json` overrides the choice for one circuit.
7. **Fit** into the viewBox — Web Mercator, aspect preserved, a 48-unit
   margin — and emit the polyline.
8. **Check.** The generator refuses to write a path with more than one `M`, no
   closing `Z`, a relative command, a vertex outside the viewBox or a clipped
   S/F label, and refuses a lap whose `raceway:corner_number` tags run
   backwards (Suzuka's run 1 → 18, Interlagos's 1 → 15). It also measures every
   ring against the `length` in `tracks.ts` and warns past 3%; all fourteen agree
   within 2.6% (Sebring is the furthest out), so a warning means the walk took
   a wrong branch.

### Fixing or adding a circuit

1. Pin ids in `circuits.json`: the circuit's OSM relation if it has a good one,
   its ways otherwise. Ids, never names — `Suzuka Circuit` against
   `Suzuka International Racing Course`, with karting tracks of near-identical
   names inside the same complex.
2. Author `startLine`: a tagged node on the pit straight if OSM has one, the pit
   straight between the last corner and Turn 1 otherwise, and say which in
   `source`.
3. `node docs/assets/generate-track-paths.mjs --fetch --changed` if the cache
   does not hold the ids yet — it fetches only new or re-pinned circuits and
   leaves the rest of the cache byte for byte; plain
   `node docs/assets/generate-track-paths.mjs` otherwise. Add `--api` to read
   the main OpenStreetMap API instead of Overpass: in November 2026 every
   Overpass instance was timing out, and the eleven circuits added then came
   through the API. The cache is the same shape either way.
4. Read the output: the branch decisions, the corner order, measured against
   authored length. Then **look at it** against satellite imagery, direction
   included — the self-checks catch broken paths, not wrong ones. Add
   `excludeWays` until the walk takes the right line.

Re-run `--fetch` only to pick up OSM edits on purpose, and review the diff of
`circuit-rings.json` when you do: the data changes from day to day.

### Why the start line is not a field

The obvious design is a `startFinishOffset` (0–1 along the path) applied in the
loop. It did not survive contact with the progress fill, then a
`stroke-dasharray`, which fills from the path's own origin: no offset makes a
dash start elsewhere. It would have taken two dashes for the wrapping case,
rewritten unit tests, and the same offset threaded through the trail, the dot,
the S/F tick and all three sector fills — a refactor of the module's most
delicate code. (The fill is a sliced polyline now, but the offset would still
have to reach everything else.)

So the generator **rotates the ring** until its first vertex is the start line.
The runtime offset is then always zero, and `useLapAnimation`, `usePathPoint`
and `lib/svgPath.ts` did not change at all. (The scaffold's `getPointAt`, whose
`offset` parameter was the other design, had no caller and is gone.)

### The S/F tick crosses the straight it is on

The design drew every start on a level straight heading right, so an upright
tick and a label 16 units ahead and 22 above were always right. Real straights
point anywhere — Zandvoort's and Watkins Glen's run up the map, and an upright
tick lies _along_ them. `lib/startLine.ts` reads the direction of travel off
the path's first segment (which runs down the straight, by construction) and
`TrackMap` turns the tick across it. The label keeps the design's offset,
turned with the straight, on the side of the track facing away from the
driver plate — at rest the dot sits on the line and the plate beside it would
otherwise cover the label — and grows away from the track so it never lands on
the line it names. On a level straight heading right it reproduces the design
exactly.

It is pure string maths on `d`, so it renders on the first frame and in jsdom;
the loop still only translates the S/F group, and did not change. The generator
mirrors the same placement when it checks that no label is clipped, and a unit
test checks every circuit from the component's side.

### Real sectors

S1, S2 and S3 are the circuit's real timing sectors, not thirds of the lap.
Each circuit pins its two intermediate timing lines as `sectorLines` in
`circuits.json`, beside `startLine`:

```json
"sectorLines": [
  { "lat": 50.432596, "lon": 5.9770816, "source": "FIA WEC Al Kamel timekeeping circuit map, … i1 at 2243.5 m …" },
  { "lat": 50.4297114, "lon": 5.9597741, "source": "… i2 at 5112.7 m …" }
]
```

The generator projects each onto the raw ring — it must lie within 30 m of it,
like the start line — then onto the emitted polyline near that position, and
writes the fraction of the path's length into `trackPaths.ts` as
`sectors: [s2, s3]`, beside `path`. Sectors must run in order and none may be
under 5% of the lap. `getSectorFill(progress, sector, track.sectors)` fills
each bar between its own two lines, and `TrackMap` ticks both lines across the
track, labelled with the sector each begins (`S2`, `S3`; S1 begins at `S/F`).

**Where the numbers come from.** iRacing does not publish its split points,
and its own splits are many short sections rather than three, so the lines
are the circuits' official three-sector timing lines, from the timing service
of a series that races the layout drawn:

| Circuits                                                            | Source                                                                                                                                        |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Sebring, Road America, VIR, Indianapolis, Road Atlanta, Laguna Seca | IMSA's 2025 timing 3-sector maps (Al Kamel): each sector's length                                                                             |
| Spa, Monza, Barcelona, Le Mans, Fuji                                | FIA WEC timekeeping circuit maps (Al Kamel, 2025–26): i1 and i2 from the finish line                                                          |
| Okayama                                                             | GT World Challenge Asia track map (TSL Timing, 2022): I1 and I2                                                                               |
| Mount Panorama                                                      | Motorsport Australia circuit diagram 2023.1: sector loops from the control line, cross-checked against the 2025 Bathurst 12 Hour sector times |
| Nordschleife                                                        | None: NLS and the 24h time the combined lap in many short sectors, and the Industriefahrten layout is not raced. It keeps even thirds.        |

Every source gives distances along the lap, measured from its finish line.
Each point is placed that far round the OSM ring — scaled from the published
length to the measured one — and then checked against where the source's map
draws the line, by its neighbouring corners. Where the source's finish line is
not where this ring starts, the distance is counted from the finish line
instead, and `source` says by how much: Monza's is 500 m before (just past the
Parabolica, while the ring starts in front of the pits), Barcelona's 100 m,
Fuji's and Sebring's about 80 m, and Okayama's 185 m after (at the pit exit).
The full citation, URL included, is in each `source`.

Changing a sector line is offline, like the start line: edit `circuits.json`
and run `node docs/assets/generate-track-paths.mjs`.

### Licence

OpenStreetMap data is © OpenStreetMap contributors, under the
[Open Database License](https://www.openstreetmap.org/copyright). A map drawn
from it is a Produced Work and must credit it, so the credit is in three
places: the header of `trackPaths.ts`, this document, and — the one that
matters — **visibly on the page**, as a line under the map in `TrackPanel`
linking to the OSM copyright page. Removing that line is a licence breach, not
a design tweak.

## Also worth knowing

- **The sector timing lines are approximate to a few tens of metres.** They are
  placed by published distance and checked against each source's map, not
  surveyed. On screen, at 1000 units for a 4–20 km lap, that is a pixel or two.
- **The trail is 70 path units on every circuit.** Real outlines run from about
  1,840 units (Fuji) to 3,170 (Road America), so the trail covers 2.2–3.8% of a
  lap — but it is the same
  length on screen everywhere and reads as a short comet on every circuit, so it
  was left alone.
- **Not every map is north up.** Nine of the fourteen are turned a quarter so they lie
  landscape instead of letterboxing to a sliver on a phone. Turning is rigid —
  shape, aspect and direction of travel are exactly OSM's — but a visitor who
  knows a circuit from a north-up satellite view will see it on its side.
  Laguna Seca stays north up: a quarter turn would draw it just under 1.25×
  larger.
- **The third region is `APAC`, not `ASIA`.** The design filed Mount Panorama
  under Asia, and Australia is not in Asia. Giving it an Oceania tab of its own
  would have left Asia with Suzuka alone (Fuji and Okayama have since joined
  it), so the tab was renamed to something every circuit in it honestly fits. It reads `APAC` because `ASIA-PACIFIC` wraps onto
  two lines in the tab row at 390px wide.
