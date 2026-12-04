/**
 * The hero's helmet reveal: a soft-edged circle that follows the cursor — or a
 * finger — and opens as it nears Yavuz's head, showing the helmeted photograph
 * through the bare-headed one underneath.
 *
 * One layer, one moving mask. The two photos are the same crop, so nothing has
 * to be fitted or aligned per frame — the entire effect is a radial-gradient
 * mask whose centre, radius and softness this hook rewrites. It goes on the
 * wrapper around the helmeted photo; the photo inside carries a second, fixed
 * mask that stops the reveal at the neck line (`helmetRegion.ts`), so however
 * large this circle grows, it can only ever uncover the helmet.
 *
 * The circle chases the pointer and its radius grows from `radius.min` to
 * `radius.max` as the pointer closes on the head. Past `far` the layer is gone
 * entirely. With no pointer on the portrait it is shut, and what shows is the
 * bare-headed photo: a visitor who only glances at the page sees his face.
 *
 * Two pointers feed it:
 * - **The mouse**, from `pointermove` on the window.
 * - **A finger**, from touch events on the bare-headed portrait (`touchRef`).
 *   The page has to keep scrolling when a swipe starts there, so each touch is
 *   decided on its first real movement: mostly vertical, and it is a scroll
 *   this hook stays out of; mostly sideways, or held still for `holdMs`, and
 *   it is a reveal, which holds the page still until the finger lifts. Pointer
 *   events cannot do this — a pan the browser has started cancels them, and
 *   nothing they do can stop one — which is why this half uses touch events.
 *   The circle sits `lift` above the fingertip, so the finger does not cover
 *   what it uncovers. See docs/plans/09-phone-hero-touch-reveal.md.
 *
 * Scrolling never moves the helmet. It used to, on phones, and a reader who
 * scrolled down and back saw it come off, go back on and come off again.
 *
 * Like the lap animation, this hook owns no loop of its own. It returns an
 * `update(delta, amount)` that the host calls from the rAF loop it already runs,
 * so nothing here ever touches React state — re-rendering the hero sixty times a
 * second to move a gradient is not an option.
 *
 * Cost control: once the circle has closed, the update writes the resting state
 * once and then returns early. A visitor whose cursor never goes near the head
 * pays for a distance check per frame and nothing else — and with no pointer on
 * the page and the circle shut, not even that: the update returns before it
 * reads any layout, which is why `amount` is a function rather than a number.
 * Reading a rect after motion has written styles in the same frame forces a
 * style recalculation, so a read nobody needs is not free.
 */

import { useEffect, useRef, type RefObject } from 'react';

import { HELMET_REVEAL } from './helmetReveal';

/** Below this the circle is close enough to shut to skip the write entirely. */
const OPEN_EPSILON = 0.002;

/**
 * The soft edge, as (position, alpha) pairs across the falloff — 0 is where the
 * opaque core ends, 1 is the outer rim. Hand-shaped rather than linear: a
 * straight ramp reads as a visible cone, these read as an out-of-focus edge.
 */
const FALLOFF: readonly (readonly [number, number])[] = [
  [0, 1],
  [0.28, 0.92],
  [0.52, 0.66],
  [0.72, 0.36],
  [0.88, 0.13],
  [1, 0],
];

interface PointerState {
  x: number;
  y: number;
  /** False until the first move, and again once the pointer leaves the page. */
  inside: boolean;
  /** A finger rather than the mouse: the circle sits above it. */
  touch: boolean;
}

interface RevealState {
  x: number;
  y: number;
  open: number;
  /** False until the first frame has seeded x/y, which must not lerp from 0,0. */
  seeded: boolean;
  /** Where the head was on the last frame that measured it, in box pixels. */
  headX: number;
  headY: number;
}

/**
 * Where a touch on the portrait stands. `pending` is a finger down that has
 * neither moved far enough nor been held long enough to say what it is.
 */
type TouchPhase = 'idle' | 'pending' | 'reveal' | 'scroll';

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/** The spotlight as a mask gradient: opaque to `core`, then the soft falloff. */
function softCircle(x: number, y: number, radius: number, core: number): string {
  const stops = FALLOFF.map(([t, alpha]) => {
    const position = (core + (1 - core) * t) * 100;
    return `rgba(0,0,0,${alpha}) ${position.toFixed(2)}%`;
  });
  return `radial-gradient(circle ${radius.toFixed(1)}px at ${x.toFixed(1)}px ${y.toFixed(1)}px, rgba(0,0,0,1) 0%, ${stops.join(', ')})`;
}

function setMask(el: HTMLElement, value: string): void {
  // setProperty for both spellings: the prefixed one is not in the typed
  // CSSStyleDeclaration, and going through the same call for both keeps them
  // impossible to set out of step.
  el.style.setProperty('mask-image', value);
  el.style.setProperty('-webkit-mask-image', value);
}

export interface UseHelmetRevealOptions {
  /** The masked layer — the wrapper around the helmeted photo, in its box. */
  targetRef: RefObject<HTMLElement | null>;
  /** The element a finger drives the reveal from: the bare-headed portrait. */
  touchRef: RefObject<HTMLElement | null>;
}

/**
 * @returns `update(delta, amount)` — call once per frame.
 *   `delta` is milliseconds since the previous frame, for the smoothing.
 *   `amount` returns a number from 1 (full) to 0 (off), and is only called
 *   when it is needed: it damps the reveal so it can fade out as the hero
 *   scrolls away.
 */
export function useHelmetReveal({
  targetRef,
  touchRef,
}: UseHelmetRevealOptions): (delta: number, amount: () => number) => void {
  const pointer = useRef<PointerState>({ x: 0, y: 0, inside: false, touch: false });
  const state = useRef<RevealState>({
    x: 0,
    y: 0,
    open: 0,
    seeded: false,
    headX: 0,
    headY: 0,
  });
  const resting = useRef(false);

  // The layer's untransformed box, read when it resizes rather than every
  // frame: an offsetWidth read straight after a style write is a forced style
  // recalculation, sixty times a second, for a number that only changes when
  // the window does. Zero until the first observation, which the update
  // treats as "not laid out yet".
  const box = useRef({ w: 0, h: 0 });
  useEffect(() => {
    const el = targetRef.current;
    if (!el) return;
    const read = () => {
      box.current = { w: el.offsetWidth, h: el.offsetHeight };
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, [targetRef]);

  // The mouse.
  useEffect(() => {
    const move = (event: PointerEvent) => {
      // Touch and pen fire pointermove too; a finger has its own listeners
      // below, which can tell a reveal from a scroll.
      if (event.pointerType !== 'mouse') return;
      pointer.current = { x: event.clientX, y: event.clientY, inside: true, touch: false };
    };
    const leave = () => {
      // A lifted finger fires pointerleave as well; the touch listeners own
      // that pointer's state.
      if (!pointer.current.touch) pointer.current.inside = false;
    };
    const blur = () => {
      pointer.current.inside = false;
    };

    window.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerleave', leave);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('pointermove', move);
      document.removeEventListener('pointerleave', leave);
      window.removeEventListener('blur', blur);
    };
  }, []);

  // A finger on the portrait.
  useEffect(() => {
    const el = touchRef.current;
    if (!el) return;

    const { holdMs, slop } = HELMET_REVEAL.touch;
    let phase: TouchPhase = 'idle';
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let holdTimer = 0;

    const reveal = (x: number, y: number) => {
      phase = 'reveal';
      pointer.current = { x, y, inside: true, touch: true };
    };
    // The gesture is the browser's from here to the last finger lifting.
    const standAside = () => {
      window.clearTimeout(holdTimer);
      if (phase === 'reveal') pointer.current.inside = false;
      phase = 'scroll';
    };

    const start = (event: TouchEvent) => {
      const touch = event.touches[0];
      // A second finger is a pinch, and pinch-zoom is the browser's.
      if (event.touches.length !== 1 || !touch) {
        standAside();
        return;
      }
      phase = 'pending';
      startX = lastX = touch.clientX;
      startY = lastY = touch.clientY;
      holdTimer = window.setTimeout(() => {
        if (phase === 'pending') reveal(lastX, lastY);
      }, holdMs);
    };

    const move = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch || phase === 'idle' || phase === 'scroll') return;

      if (phase === 'pending') {
        lastX = touch.clientX;
        lastY = touch.clientY;
        const dx = lastX - startX;
        const dy = lastY - startY;
        if (Math.hypot(dx, dy) < slop) return;
        window.clearTimeout(holdTimer);
        if (Math.abs(dy) >= Math.abs(dx)) {
          phase = 'scroll';
          return;
        }
      }

      // Not cancelable means the browser is already scrolling: the helmet must
      // not ride along on a scroll, so let it have the gesture.
      if (!event.cancelable) {
        standAside();
        return;
      }
      event.preventDefault();
      reveal(touch.clientX, touch.clientY);
    };

    const end = (event: TouchEvent) => {
      if (event.touches.length > 0) return;
      window.clearTimeout(holdTimer);
      phase = 'idle';
      pointer.current.inside = false;
    };

    // A finger held on an image is Android's context menu; iOS's callout is
    // switched off in CSS on the image itself.
    const menu = (event: Event) => {
      if (phase === 'pending' || phase === 'reveal') event.preventDefault();
    };

    el.addEventListener('touchstart', start, { passive: true });
    // Not passive: preventDefault on it is what holds the page still while
    // the finger drives the reveal.
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end, { passive: true });
    el.addEventListener('touchcancel', end, { passive: true });
    el.addEventListener('contextmenu', menu);
    return () => {
      window.clearTimeout(holdTimer);
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
      el.removeEventListener('contextmenu', menu);
    };
  }, [touchRef]);

  return (delta: number, amount: () => number) => {
    const el = targetRef.current;
    if (!el) return;

    // Shut, and no pointer on the page: nothing can open it this frame. The
    // circle's centre still drifts home to the head, as it would with the full
    // update, from where the head was when it was last measured.
    if (resting.current && !pointer.current.inside) {
      const s = state.current;
      const kFollow = 1 - Math.exp(-delta / HELMET_REVEAL.followTau);
      s.x += (s.headX - s.x) * kFollow;
      s.y += (s.headY - s.y) * kFollow;
      return;
    }

    // The mask lives in the layer's own untransformed box, so measure that and
    // not the rect.
    const { w: boxW, h: boxH } = box.current;
    if (!boxW || !boxH) return;

    const { head, radius, core, near, far, followTau, openTau, touch } = HELMET_REVEAL;
    const headX = head.x * boxW;
    const headY = head.y * boxH;

    let targetX = headX;
    let targetY = headY;
    let targetOpen = 0;

    const p = pointer.current;
    if (p.inside) {
      const rect = el.getBoundingClientRect();
      const scale = rect.width / boxW || 1;
      targetX = (p.x - rect.left) / scale;
      targetY = (p.y - rect.top) / scale - (p.touch ? touch.lift * boxH : 0);
      const distance = Math.hypot(targetX - headX, targetY - headY) / boxH;
      targetOpen = clamp01((far - distance) / (far - near)) * amount();
    }

    const s = state.current;
    s.headX = headX;
    s.headY = headY;
    if (!s.seeded) {
      s.seeded = true;
      s.x = targetX;
      s.y = targetY;
    }

    // Exponential smoothing on the frame's own delta, so the feel of the trail
    // does not change with the refresh rate.
    const kFollow = 1 - Math.exp(-delta / followTau);
    const kOpen = 1 - Math.exp(-delta / openTau);
    s.x += (targetX - s.x) * kFollow;
    s.y += (targetY - s.y) * kFollow;
    s.open += (targetOpen - s.open) * kOpen;

    if (s.open <= OPEN_EPSILON) {
      // Shut: drop the mask so the layer is not compositing a gradient nobody
      // can see, then stop writing until it opens again.
      if (!resting.current) {
        resting.current = true;
        s.open = 0;
        el.style.opacity = '0';
        setMask(el, 'none');
      }
      return;
    }
    resting.current = false;

    const r = boxH * (radius.min + (radius.max - radius.min) * s.open);
    setMask(el, softCircle(s.x, s.y, r, core));
    // The circle bottoms out at `radius.min` rather than at nothing, so without
    // the opacity ramp a helmet the size of a coin would pop on at the edge of
    // range.
    el.style.opacity = String(Math.min(1, s.open * 1.35));
  };
}
