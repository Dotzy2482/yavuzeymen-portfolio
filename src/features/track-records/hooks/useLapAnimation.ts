/**
 * The lap animation itself: one rAF loop that advances the lap fraction and
 * writes every derived value straight to the DOM.
 *
 * Nothing here passes through React state. A lap touches the progress line,
 * the trail, the car dot, the chronometer, three sector bars and the driver
 * plate — re-rendering that tree sixty times a second is not an option.
 *
 * The loop finds its targets by `data-lap` attribute under a single container
 * ref, resolved once and cached. Threading a bag of refs down through the
 * component tree instead would put mutable values in the render path, which
 * both React's lint rules and the compiler rightly object to.
 *
 * Timing rule (the critical one): the dot always completes a circuit in
 * LAP_DURATION_MS / speed, while the chronometer shows `fraction × lapMs`, so
 * it lands exactly on the personal best as the dot crosses the line. Screen
 * duration and real lap time are independent.
 *
 * `fraction` is how far through the lap the *clock* is, and it runs evenly.
 * Where the dot is at that moment comes from the circuit's speed profile
 * (lib/speedProfile.ts): it brakes into corners and accelerates out, so it
 * spends longer in a hairpin than on the straight before it. The two ends
 * still meet — no time is no distance, a whole lap is the whole circuit — so
 * the rule above holds unchanged.
 */

import { useRef, type RefObject } from 'react';

import { useRafLoop } from '@/hooks';

import { formatLapTime, parseLapTime } from '../lib/formatLapTime';
import { distanceAtTime, speedProfileFor } from '../lib/speedProfile';
import { getSectorFill, polylineFor, slicePolyline } from '../lib/svgPath';
import { usePathPoint } from './usePathPoint';
import {
  LAP_DURATION_MS,
  TRACK_VIEW_HEIGHT,
  TRACK_VIEW_WIDTH,
  TRAIL_LENGTH,
  type SectorIndex,
  type Track,
} from '../data/types';
import type { PlaybackSpeed } from './usePlayback';

/**
 * Fraction of the map's width past which the driver plate prefers the left of
 * the dot. `startLine.ts` mirrors it to put the S/F label on the other side.
 */
const LABEL_FLIP_AT = 0.66;
const LABEL_OFFSET_X = 12;
const LABEL_OFFSET_Y = 13;
/** Clear space the plate keeps from the panel's border, in pixels. */
const LABEL_GUTTER = 4;

/**
 * `data-lap` values the loop looks for. Components tag their nodes with these
 * instead of receiving refs.
 */
export const LAP_NODE = {
  base: 'base',
  progress: 'progress',
  trail: 'trail',
  dot: 'dot',
  startFinish: 'start-finish',
  chrono: 'chrono',
  label: 'label',
  map: 'map',
} as const;

interface LapNodes {
  basePath: SVGPathElement;
  progressPath: SVGPathElement | null;
  trailPath: SVGPathElement | null;
  dot: SVGGElement | null;
  startFinish: SVGGElement | null;
  chrono: HTMLElement | null;
  label: HTMLElement | null;
  mapWrap: HTMLElement | null;
  sectors: (HTMLElement | null)[];
}

function setPath(path: SVGPathElement | null, d: string): void {
  if (path && path.getAttribute('d') !== d) path.setAttribute('d', d);
}

function resolveNodes(root: HTMLElement): LapNodes | null {
  const basePath = root.querySelector<SVGPathElement>(`[data-lap="${LAP_NODE.base}"]`);
  if (!basePath) return null;
  return {
    basePath,
    progressPath: root.querySelector<SVGPathElement>(`[data-lap="${LAP_NODE.progress}"]`),
    trailPath: root.querySelector<SVGPathElement>(`[data-lap="${LAP_NODE.trail}"]`),
    dot: root.querySelector<SVGGElement>(`[data-lap="${LAP_NODE.dot}"]`),
    startFinish: root.querySelector<SVGGElement>(`[data-lap="${LAP_NODE.startFinish}"]`),
    chrono: root.querySelector<HTMLElement>(`[data-lap="${LAP_NODE.chrono}"]`),
    label: root.querySelector<HTMLElement>(`[data-lap="${LAP_NODE.label}"]`),
    mapWrap: root.querySelector<HTMLElement>(`[data-lap="${LAP_NODE.map}"]`),
    sectors: [0, 1, 2].map((i) => root.querySelector<HTMLElement>(`[data-lap-sector="${i}"]`)),
  };
}

export interface UseLapAnimationOptions {
  track: Track | null;
  isPlaying: boolean;
  speed: PlaybackSpeed;
  /** Wrapper the loop searches for its target nodes. */
  containerRef: RefObject<HTMLElement | null>;
  /** Stop burning frames while the section is off-screen. */
  active?: boolean;
}

export function useLapAnimation({
  track,
  isPlaying,
  speed,
  containerRef,
  active = true,
}: UseLapAnimationOptions): void {
  const fraction = useRef(0);
  const lastPath = useRef<string | null>(null);
  const nodes = useRef<LapNodes | null>(null);
  const { measure, pointAt } = usePathPoint();

  useRafLoop((delta) => {
    if (!track) return;
    const root = containerRef.current;
    if (!root) return;

    // Resolve once, then re-resolve only if React swapped the subtree out.
    let n = nodes.current;
    if (!n || !n.basePath.isConnected) {
      n = resolveNodes(root);
      nodes.current = n;
    }
    if (!n) return;

    // The panel's size, read before this frame writes anything. Read after
    // the chronometer's text and the sector widths had changed, as it used to
    // be, it forced the browser to lay the page out again in the middle of
    // every frame of the lap.
    const panelWidth = n.mapWrap?.clientWidth ?? 0;
    const panelHeight = n.mapWrap?.clientHeight ?? 0;
    // How far past the map the plate may reach: the panel's padding, which is
    // inside its clip. And the plate's own width, which never changes.
    const spill = n.mapWrap?.parentElement
      ? Math.max(0, (n.mapWrap.parentElement.clientWidth - panelWidth) / 2 - LABEL_GUTTER)
      : 0;
    const labelWidth = n.label?.offsetWidth ?? 0;

    // A new circuit: reset to the start line and re-measure.
    if (lastPath.current !== track.path) {
      lastPath.current = track.path;
      fraction.current = 0;
      const startPoint = pointAt(n.basePath, 0);
      n.startFinish?.setAttribute('transform', `translate(${startPoint.x},${startPoint.y})`);
    }

    const totalLength = measure(n.basePath, track.path);
    if (totalLength <= 0) return;

    if (isPlaying) {
      // The lap wraps one frame late, on purpose. The frame that reaches the
      // line is drawn at exactly 1 — marker on the line, lap fully traced,
      // chronometer on the personal best — and the frame after it starts the
      // next lap from whatever that frame overshot by. A plain `% 1` skips the
      // line instead: the reading jumps from just under the best lap to just
      // over zero, and the one number this section exists to show is never on
      // screen.
      const lapSoFar = fraction.current >= 1 ? fraction.current - 1 : fraction.current;
      fraction.current = lapSoFar + (delta * speed) / LAP_DURATION_MS;
    }
    // How far through the lap the clock is, and so how far round the car is.
    // Without a profile (an outline too small to drive) the car keeps an even
    // pace, as it used to.
    const progress = Math.min(1, fraction.current);
    const profile = speedProfileFor(track.path, track.length);
    const lapDistance = profile ? distanceAtTime(profile, progress) : progress;
    const distance = lapDistance * totalLength;

    // Lap traced so far, and the bright trail whose leading edge sits on the
    // dot: each the stretch of outline it covers, cut out of the polyline (see
    // slicePolyline for why not a dash). Written only when it changes, so a
    // paused lap repaints nothing.
    const line = polylineFor(track.path);
    if (line) {
      const along = lapDistance * line.total;
      setPath(n.progressPath, slicePolyline(line, 0, along));
      setPath(n.trailPath, slicePolyline(line, along - TRAIL_LENGTH, along));
    }

    const point = pointAt(n.basePath, distance);
    n.dot?.setAttribute('transform', `translate(${point.x},${point.y})`);

    // The chronometer counts the real lap time, scaled to the dot's position.
    if (n.chrono) {
      const lapMs = parseLapTime(track.lap) ?? 0;
      n.chrono.textContent = formatLapTime(progress * lapMs);
    }

    // Sectors end where the circuit's timing lines are, and fill with the car's
    // position, not the clock: a sector of slow corners fills slowly.
    n.sectors.forEach((sector, i) => {
      if (sector) {
        sector.style.width = `${getSectorFill(lapDistance, i as SectorIndex, track.sectors) * 100}%`;
      }
    });

    // Driver plate tracks the dot in panel pixels. It never rotates and never
    // leaves the panel. Past LABEL_FLIP_AT it prefers the dot's left; on either
    // side, if it would run out of the panel there and fits on the other, it
    // flips. A fixed fraction alone let it run off the right edge of a phone,
    // where the plate is a third of the map's width — at 1440 it is a fifth.
    // On the narrowest phones, where it fits neither side, it slides back in.
    if (n.label && n.mapWrap) {
      const width = panelWidth;
      const height = panelHeight;
      const scale = Math.min(width / TRACK_VIEW_WIDTH, height / TRACK_VIEW_HEIGHT);
      const originX = (width - TRACK_VIEW_WIDTH * scale) / 2;
      const originY = (height - TRACK_VIEW_HEIGHT * scale) / 2;
      const x = originX + point.x * scale;
      const y = originY + point.y * scale;
      const reach = LABEL_OFFSET_X + labelWidth;
      const fitsRight = x + reach <= width + spill;
      const fitsLeft = x - reach >= -spill;
      const flip = x > width * LABEL_FLIP_AT ? fitsLeft || !fitsRight : fitsLeft && !fitsRight;
      const left = flip ? x - reach : x + LABEL_OFFSET_X;
      const inside = Math.min(Math.max(left, -spill), width + spill - labelWidth);

      n.label.style.flexDirection = flip ? 'row-reverse' : 'row';
      n.label.style.transform = `translate(${inside}px, ${y - LABEL_OFFSET_Y}px)`;
    }
  }, active);
}
