/**
 * SVG path geometry helpers for the circuit outline.
 *
 * All of these wrap the browser's SVGGeometryElement API
 * (`getTotalLength()` / `getPointAtLength()`), which is what lets the car
 * marker follow an arbitrary circuit shape without hand-authored keyframes.
 *
 * jsdom implements none of it, so every call is feature-detected and degrades
 * to a zero value rather than throwing in tests. The progress and the trail
 * are string maths on the outline instead (`slicePolyline`).
 */

import type { PathPoint, SectorIndex, SectorSplits } from '../data/types';
import { parsePolyline } from './sectorLines';

const ORIGIN: PathPoint = { x: 0, y: 0, angle: 0 };

function supportsGeometry(path: SVGPathElement | null): path is SVGPathElement {
  return (
    path !== null &&
    typeof path.getTotalLength === 'function' &&
    typeof path.getPointAtLength === 'function'
  );
}

/** Total path length in user units. Returns 0 when unavailable. */
export function getPathLength(path: SVGPathElement | null): number {
  if (!supportsGeometry(path)) return 0;
  try {
    return path.getTotalLength();
  } catch {
    return 0;
  }
}

/** Point at an absolute distance along the path, with the tangent heading. */
export function getPointAtDistance(path: SVGPathElement | null, distance: number): PathPoint {
  if (!supportsGeometry(path)) return ORIGIN;
  try {
    const total = path.getTotalLength();
    if (total <= 0) return ORIGIN;
    const d = wrapDistance(distance, total);
    const point = path.getPointAtLength(d);
    // Sample slightly ahead for the tangent; wrap so the seam stays smooth.
    const ahead = path.getPointAtLength(wrapDistance(d + 1, total));
    const angle = (Math.atan2(ahead.y - point.y, ahead.x - point.x) * 180) / Math.PI;
    return { x: point.x, y: point.y, angle };
  } catch {
    return ORIGIN;
  }
}

/**
 * A circuit outline as a closed polyline, with the distance along it at every
 * vertex: what `slicePolyline` cuts the progress and the trail out of.
 */
export interface Polyline {
  xs: Float64Array<ArrayBuffer>;
  ys: Float64Array<ArrayBuffer>;
  /** Distance from the start at each vertex; the last vertex is the first again. */
  at: Float64Array<ArrayBuffer>;
  total: number;
  /**
   * Every vertex after the first as `Lx y`, run together, and where each one's
   * text ends: the corners a slice passes are one `slice` of it, not a string
   * built point by point on every frame of the lap.
   */
  corners: string;
  cornerEnds: Int32Array<ArrayBuffer>;
}

const polylines = new Map<string, Polyline | null>();

/**
 * The outline `d` as a closed polyline, memoised per path. `null` for anything
 * that is not a polyline of at least two points — every generated circuit is.
 */
export function polylineFor(d: string): Polyline | null {
  const cached = polylines.get(d);
  if (cached !== undefined) return cached;
  const points = parsePolyline(d);
  let line: Polyline | null = null;
  if (points.length >= 2) {
    const count = points.length + 1;
    const xs = new Float64Array(count);
    const ys = new Float64Array(count);
    const at = new Float64Array(count);
    points.forEach(([x, y], i) => {
      xs[i] = x;
      ys[i] = y;
    });
    // `Z` closes the outline: walk back to the first vertex.
    xs[count - 1] = xs[0];
    ys[count - 1] = ys[0];
    for (let i = 1; i < count; i++) {
      at[i] = at[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]);
    }
    let corners = '';
    const cornerEnds = new Int32Array(count);
    for (let i = 1; i < count; i++) {
      corners += `L${xs[i]} ${ys[i]}`;
      cornerEnds[i] = corners.length;
    }
    if (at[count - 1] > 0) line = { xs, ys, at, total: at[count - 1], corners, cornerEnds };
  }
  polylines.set(d, line);
  return line;
}

/** Index of the segment `distance` falls on: the last vertex at or before it. */
function segmentAt(line: Polyline, distance: number): number {
  let lo = 0;
  let hi = line.at.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (line.at[mid] <= distance) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

const coord = (value: number) => Math.round(value * 100) / 100;

/**
 * The stretch of the outline from `from` to `to` (distances along it, clamped
 * to the lap) as its own path `d`; empty when there is nothing to draw.
 *
 * This is how the lap traced so far and the bright trail are drawn. They used
 * to be one full-length copy of the outline each, revealed by
 * `stroke-dasharray`, and on an iPhone (Chrome there too: every iOS browser
 * draws with WebKit) the Nordschleife came out wrong — three copies of the
 * progress and its trail, one starting from each sector line, instead of one
 * from the start. It is the longest outline on the site by far, and the only
 * one it happened to; desktop WebKit and Chrome drew it right. So the
 * dash is no longer the browser's to get wrong: the path holds only what is to
 * be seen, and every engine strokes a plain polyline the same way.
 */
export function slicePolyline(line: Polyline, from: number, to: number): string {
  const start = Math.max(0, from);
  const end = Math.min(line.total, to);
  if (!(end > start)) return '';
  const first = segmentAt(line, start);
  const last = segmentAt(line, end);
  const pointOn = (i: number, distance: number) => {
    const length = line.at[i + 1] - line.at[i];
    const t = length > 0 ? (distance - line.at[i]) / length : 0;
    return `${coord(line.xs[i] + (line.xs[i + 1] - line.xs[i]) * t)} ${coord(line.ys[i] + (line.ys[i + 1] - line.ys[i]) * t)}`;
  };
  // Vertices first + 1 … last, the corners between the two ends.
  const corners = line.corners.slice(line.cornerEnds[first], line.cornerEnds[last]);
  return `M${pointOn(first, start)}${corners}L${pointOn(last, end)}`;
}

/** Even thirds — what a circuit with no published timing split falls back to. */
export const EVEN_SECTORS: SectorSplits = [1 / 3, 2 / 3];

/**
 * Fill ratio (0–1) of one sector bar at a fraction of the lap's distance.
 * `splits` are where S2 and S3 begin (the circuit's real timing lines), so a
 * long sector fills more slowly than a short one, as it would on a real lap.
 */
export function getSectorFill(
  progress: number,
  sector: SectorIndex,
  splits: SectorSplits = EVEN_SECTORS,
): number {
  const bounds = [0, splits[0], splits[1], 1];
  const start = bounds[sector];
  const length = bounds[sector + 1] - start;
  if (!(length > 0)) return progress >= start ? 1 : 0;
  return Math.min(1, Math.max(0, (progress - start) / length));
}

/** Wraps a progress value into the 0–1 range (2.25 → 0.25, -0.1 → 0.9). */
export function wrapProgress(progress: number): number {
  if (!Number.isFinite(progress)) return 0;
  return ((progress % 1) + 1) % 1;
}

/** Wraps an absolute distance into [0, totalLength). */
export function wrapDistance(distance: number, totalLength: number): number {
  if (totalLength <= 0) return 0;
  return ((distance % totalLength) + totalLength) % totalLength;
}
