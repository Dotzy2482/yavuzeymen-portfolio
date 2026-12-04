/**
 * The hero's portrait layer: two photographs of the same frame stacked exactly,
 * with the helmeted one masked down to a soft circle — and never below the neck.
 *
 * There is no fitting maths here any more. Both photos are the same 1323×1189
 * crop of the same pose — bare-headed and helmeted — so giving them identical
 * boxes is the whole alignment story, and the top layer only needs masks. The
 * old build composited a separate helmet cut-out onto the head every frame and
 * paid for it in trigonometry that broke whenever the portrait moved.
 *
 * The heads line up; the bodies under them nearly do, which is not enough —
 * a circle edge crossing the collar showed it as a seam. So the helmet layer
 * is also held to a fixed region that stops at the neck line (helmetRegion.ts).
 *
 * At rest, on every screen, what shows is the bare-headed photo: a visitor who
 * glances at the page and leaves has seen his face. The helmet opens under the
 * cursor, or under a finger dragged sideways or held on the portrait
 * (useHelmetReveal), and nothing else moves it — not a timer, not the scroll.
 * The phone used to start helmeted, take it off by itself a beat later, and
 * tie it to the scroll, so a reader who scrolled down and back watched it go,
 * come back and go again. See docs/plans/09-phone-hero-touch-reveal.md.
 *
 * `mode` is layout only: where the portrait stands and how tall it is.
 *
 * The reveal follows the visitor's own pointer, so it runs under reduced motion
 * too: nothing moves that the visitor did not move. (Windows' "Animation
 * effects" switch sets the preference on plenty of machines, and there the
 * helmet once simply never appeared.)
 *
 * It damps to nothing by how far the stage has left the viewport.
 *
 * IMPORTANT: horizontal centring lives entirely in the inline `transform`.
 * Tailwind's `-translate-x-1/2` compiles to the standalone `translate` CSS
 * property, which *composes with* `transform` rather than being overridden by
 * it — using both shifts the element a full width instead of half.
 *
 * All writes are per-frame DOM mutations via useRafLoop — never React state.
 */

import { useRef, type CSSProperties } from 'react';

import { cn } from '@/lib/cn';
import { Picture } from '@/components/ui';
import { useRafLoop } from '@/hooks';

import { FACE_PHOTO, HELMET_PHOTO, HELMET_REVEAL, PORTRAIT_H, PORTRAIT_W } from './helmetReveal';
import { HELMET_REGION_MASK } from './helmetRegion';
import { useHelmetReveal } from './useHelmetReveal';

/** Base transform for both layers — see the centring note above. */
const CENTRED = 'translateX(-50%)';

/**
 * The static half of the helmet's mask: everything above the neck line. It is
 * drawn in the photo's own pixel space, so it is stretched to the image's box.
 */
const REGION_MASK: CSSProperties = {
  maskImage: HELMET_REGION_MASK,
  WebkitMaskImage: HELMET_REGION_MASK,
  maskSize: '100% 100%',
  WebkitMaskSize: '100% 100%',
  maskRepeat: 'no-repeat',
  WebkitMaskRepeat: 'no-repeat',
};

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export interface HeroPortraitProps {
  /** Where the portrait stands: centred under the headline, or on the foot. */
  mode: 'desktop' | 'phone';
  /** The stage element, for coordinate space. */
  stageRef: React.RefObject<HTMLDivElement | null>;
  /** Whether the stage is on screen; the loop stops while it is not. */
  visible: boolean;
}

export function HeroPortrait({ mode, stageRef, visible }: HeroPortraitProps) {
  const faceRef = useRef<HTMLImageElement>(null);
  const helmetRef = useRef<HTMLDivElement>(null);

  const reveal = useHelmetReveal({ targetRef: helmetRef, touchRef: faceRef });

  // Only while the stage is on screen: off it there is nothing to draw, and
  // the loop's layout reads were a forced style recalculation on every frame
  // of every other section.
  useRafLoop((delta) => {
    const stage = stageRef.current;
    if (!stage) return;
    // Read lazily: with no pointer on the hero and the helmet shut, the reveal
    // never asks, and the frame reads no layout at all.
    reveal(delta, () => {
      const rect = stage.getBoundingClientRect();
      return clamp01(1 + rect.top / (rect.height * HELMET_REVEAL.fadeViewport));
    });
  }, visible);

  /**
   * Both layers, so they cannot drift apart.
   *
   * `max-w-none` overrides Tailwind's preflight `img { max-width: 100% }`.
   * Below `md` the portrait is deliberately wider than the viewport — the
   * `118vw` in the height clamp is what makes it so, and the stage crops the
   * overhang. Left to the preflight, the image is clamped to the viewport width
   * while keeping its height, which does not crop it: it squashes it, by 24% at
   * 390px wide.
   *
   * A portrait-orientation tablet is `desktop` too, but 106vh of photo there is
   * wider than the screen and puts his forehead under the headline. There the
   * photo stands on the bottom edge instead, as on a phone, and is as tall as
   * the room under the headline allows: the headline starts at
   * `max(68px, 9vh)` and is one line of at most ~66px (see Hero), so
   * `91vh - 90px` leaves the crown about 24px clear of it.
   */
  const layer = cn(
    'absolute left-1/2 w-auto max-w-none',
    mode === 'phone'
      ? 'bottom-0 h-[min(78svh,118vw)]'
      : 'top-[55px] h-[106vh] portrait:top-auto portrait:bottom-0 portrait:h-[calc(91vh_-_90px)]',
  );

  return (
    <div className="absolute inset-0">
      {/*
        The bare-headed photo, and the surface a finger drives the reveal
        from. `touch-pan-y` tells the browser up front that it never pans
        sideways here, so a sideways drag is the reveal's from its first
        pixel. A held finger on an image is iOS's "Save image" sheet and a
        text-selection handle, hence no callout, no selection and no drag.
      */}
      <Picture
        ref={faceRef}
        src={FACE_PHOTO}
        alt="Yavuz Eymen"
        width={PORTRAIT_W}
        height={PORTRAIT_H}
        draggable={false}
        style={{ transform: CENTRED }}
        className={cn(
          layer,
          'z-[1] touch-pan-y touch-pinch-zoom select-none [-webkit-touch-callout:none]',
        )}
      />

      {/*
        The helmet. Decorative — it is the same person in the same pose, so it
        adds nothing to the accessibility tree — and it renders shut, so what
        is on screen before any script has run is the bare-headed portrait.

        Two masks, one per element, and a pixel shows only where both let it
        through. The wrapper is the layer the loop drives — opacity and the
        pointer circle, rewritten every frame. The photo inside carries the
        helmet region, which stops the reveal at the neck line and never
        changes. Nesting them rather than listing both on one element means the
        per-frame write only ever carries the circle; the region is set once,
        at render. The wrapper takes the photos' aspect ratio, so it is the
        same box as the face layer.

        Loaded at low priority so it never races the layer underneath it, which
        is the one that has to be on screen at first paint.
      */}
      <div
        ref={helmetRef}
        aria-hidden="true"
        style={{
          transform: CENTRED,
          aspectRatio: `${PORTRAIT_W} / ${PORTRAIT_H}`,
          // Gradients default to `repeat`, and a mask that tiles would put a
          // second circle on the frame.
          maskRepeat: 'no-repeat',
          WebkitMaskRepeat: 'no-repeat',
          maskSize: '100% 100%',
          WebkitMaskSize: '100% 100%',
        }}
        className={cn(layer, 'pointer-events-none z-[4] opacity-0 will-change-[opacity]')}
      >
        <Picture
          src={HELMET_PHOTO}
          alt=""
          width={PORTRAIT_W}
          height={PORTRAIT_H}
          fetchPriority="low"
          style={REGION_MASK}
          className="absolute inset-0 size-full max-w-none"
        />
      </div>
    </div>
  );
}
