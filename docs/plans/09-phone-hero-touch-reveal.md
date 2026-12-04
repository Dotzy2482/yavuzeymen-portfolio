# 09 — A phone hero you can touch

## Goal

On a phone the hero showed Yavuz in his helmet, waited a beat, and then took
the helmet off by itself; scrolling drove the same reveal. The owner, on an
iPhone (Chrome, so WebKit), found all three halves of that wrong:

1. **The wait.** Refresh, wait, then the helmet "opens". It read as the page
   doing something to the visitor rather than for them.
2. **Scroll drove the helmet.** Scrolling down took it off and scrolling back
   up put it back on, so a reader who scrolled a little and returned saw the
   helmet go, come back and go again — it looked like a bug.
3. **A glance must be enough.** Someone who opens the link and leaves after
   two seconds has to have seen his face, and the helmet hid it for exactly
   those two seconds.

What they asked for instead is the desktop's idea on a phone: the bare-headed
portrait by default, and the helmet shown through a soft circle under the
visitor's finger, the way the desktop shows it under the cursor.

## Reasoning

### The interaction, as chosen

The owner was offered the choices below on 4 December 2026 and picked the
first of each:

- **Helmet under the finger** (chosen) — the cursor reveal, driven by touch.
  Alternative: a tap toggling the helmet fully on and off.
- **Sideways drag or press-and-hold opens it; vertical swipes scroll**
  (chosen). Alternative: press-and-hold only.
- **No hint** (chosen), like the desktop. Alternative: a small "touch to
  reveal" label that went away after the first touch.

So the default phone state is the bare-headed portrait, at first paint, with
nothing scheduled. Scroll has no say in the helmet at all, and the push-in
scale that rode on the old scrub went with it: a portrait that zooms while you
scroll is the same "scroll does something to his face" problem in a smaller
size.

### Why touch events, not pointer events

The page has to keep scrolling when a swipe starts on the portrait, which is
most of the first screen. Pointer events cannot share a gesture with the
browser: once it starts panning it fires `pointercancel` and stops reporting
the finger, and nothing a pointer listener does can stop a pan it has decided
to start. `touch-action: pan-y` alone would give the sideways half (the
browser never pans sideways, so the finger keeps reporting) but not
press-and-hold, after which a vertical move would still scroll.

Touch events can. A non-passive `touchmove` listener on the portrait decides
each gesture on its first real movement:

- the finger moves more than `slop` px, mostly vertically, before the hold
  timer fires → the gesture is a **scroll**: the listener stands aside for the
  rest of it and never calls `preventDefault`, so the browser scrolls as
  before;
- it moves mostly sideways first, or stays put for `holdMs` → the gesture is a
  **reveal**: every `touchmove` until the finger lifts is `preventDefault`ed,
  so the page holds still while the helmet follows the finger in any
  direction.

A first `touchmove` that has not been claimed by scrolling is cancelable in
both Chrome and WebKit, which is the whole trick. `touch-action: pan-y
pinch-zoom` on the portrait tells Chrome up front that it never pans sideways
there, so a sideways drag never even starts the compositor's gesture. A second
finger ends the reveal and leaves the gesture to the browser (pinch-zoom).

The listener is on the bare-headed `<img>` — "the portrait" — so the team
card, the bar and its buttons, which sit above it, keep their own taps. The
image is `select-none` and `-webkit-touch-callout: none`, and `contextmenu` is
cancelled during a reveal: otherwise a held finger on an image is iOS's "Save
image" sheet and Android's context menu.

### The circle on a finger

The circle is the desktop's own, with two differences:

- **It sits above the fingertip** (`touch.lift`, a share of the rendered
  portrait height), because a circle centred under a finger is a circle the
  finger covers. The opening still ramps with the distance from the head
  (`near` / `far`), measured from the lifted point.
- **It closes when the finger lifts**, on the same `openTau` the cursor uses
  to close when it leaves the page.

The desktop reveal is unchanged — same listener, same filter on
`pointerType === 'mouse'`, same numbers. Touch now works at every width,
which also gives an iPad in portrait (the `md` layout) the reveal it never
had.

### Reduced motion

CLAUDE.md names the helmet reveal as content that follows the visitor's own
pointer and so keeps running under `prefers-reduced-motion`. A finger is the
visitor's own pointer too, so the touch reveal runs under it as well. What the
preference used to switch off on a phone — the timed reveal — is gone, so
there is nothing left for it to stop.

### What was removed

`HELMET_REVEAL.scrubRadius`, `scrubEnd`, `autoDelay`, `autoDuration`; the
hook's `scrub` mode; `HeroPortrait`'s `progress` prop, its on-screen clock and
its scale; `Hero`'s `MobileHero` and its `useScroll`. The phone hero is the
same plain `h-svh` section as the desktop one, and `Hero` no longer imports
anything from motion.

## Steps

1. Ask the owner which interaction (done — see above).
2. `helmetReveal.ts`: drop the scrub tunables, add `touch: { holdMs, slop,
lift }`.
3. `useHelmetReveal.ts`: one mode; touch-gesture listeners on a second ref,
   the portrait image.
4. `HeroPortrait.tsx`: no clock, no scale, loop on whenever the stage is on
   screen; touch props on the face image.
5. `Hero.tsx`: drop `MobileHero` and the scroll progress.
6. Docs: CLAUDE.md's reduced-motion note, ARCHITECTURE, ROADMAP, CONTENT.
7. Verify in headless Chrome and Playwright WebKit (iPhone 13) at 320, 360,
   390 and 430 wide; desktop unchanged at 1440×900.

## Done when

- At 390×844 (and 320, 360, 430) the face is on screen at first paint and
  stays bare with no input, for as long as the page is left alone.
- A sideways drag or a held finger on the portrait opens the helmet under it
  and the page does not scroll meanwhile; lifting the finger closes it.
- A vertical swipe that starts on the portrait scrolls the page, and never
  shows the helmet.
- Scrolling down and back up never changes the helmet layer.
- The touch reveal runs under `prefers-reduced-motion: reduce`.
- At 1440×900 the cursor reveal behaves as before.
- `pnpm build && pnpm lint && pnpm test` are green.

## Results

Measured on the production build, 4 December 2026:

- **Headless Chrome, real touch over CDP** (`Input.dispatchTouchEvent`), at
  320×568, 360×780, 390×844 and 430×932, and 390×844 under reduced motion:
  58/58. The face is loaded and on screen at load and the helmet layer's
  opacity stays 0 for 3 s with no input and through 400px of scroll down and
  back; a vertical swipe starting on the portrait scrolls ~210px and never
  opens it; a sideways drag (then wandering vertically) and a 400 ms hold
  followed by a vertical drag open it fully with `scrollY` still 0; lifting
  closes it; a quick tap shows nothing. At 1440×900 the cursor reveal opens
  on the head and closes off it, as before.
- **Playwright WebKit, iPhone 13 descriptor**, the same widths: 55/55. Real
  touch drags are not available there, so gestures are dispatched to the
  portrait's listeners: vertical moves are left alone, sideways and held ones
  are `preventDefault`ed and render the helmet through both masks; the image
  computes `touch-action: pan-y pinch-zoom` and `user-select: none`.
- Not verifiable here: WebKit's own scrolling under a real finger, and iOS's
  long-press callout. Both need the owner's iPhone after deploy.

## Progress

- [x] 1 — Interaction chosen by the owner
- [x] 2 — Tunables
- [x] 3 — Hook
- [x] 4 — Portrait
- [x] 5 — Hero
- [x] 6 — Docs
- [x] 7 — Verified in Chrome and WebKit
