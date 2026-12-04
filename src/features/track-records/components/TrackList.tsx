/**
 * The track picker, in both its forms:
 * - desktop: a bordered vertical list of rows,
 * - mobile: a horizontally scrollable row of chips, each at least 44px tall.
 *
 * Both render the same data and drive the same selection; which one is
 * visible is purely a media-query decision, and `display: none` keeps the
 * hidden one out of the tab order and out of the accessibility tree.
 *
 * The chip row scrolls the selected chip fully into view whenever the
 * selection changes. Tapping a chip half off the edge used to leave it there,
 * showing a flag and no name (December 2026), and a region switch could leave
 * the row scrolled past its first circuit, which is the one it selects.
 */

import { useEffect, useRef } from 'react';

import { usePrefersReducedMotion } from '@/hooks';
import { cn } from '@/lib/cn';

import { FlagChip } from './FlagChip';
import { TrackListItem } from './TrackListItem';
import type { Track, TrackId } from '../data/types';

export interface TrackListProps {
  tracks: Track[];
  selectedTrackId: TrackId | null;
  onSelect: (id: TrackId) => void;
  className?: string;
}

export function TrackList({ tracks, selectedTrackId, onSelect, className }: TrackListProps) {
  const chipsRef = useRef<HTMLDivElement>(null);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    const row = chipsRef.current;
    // Hidden from md up: nothing to scroll.
    if (!row || row.clientWidth === 0) return;
    const chip = row.querySelector<HTMLElement>('[aria-current="true"]');
    if (!chip) return;
    // Keep the row's gutter beside the chip, as at either end of the row.
    const gutter = parseFloat(getComputedStyle(row).paddingLeft) || 0;
    const start = chip.offsetLeft - row.offsetLeft - gutter;
    const end = chip.offsetLeft - row.offsetLeft + chip.offsetWidth + gutter - row.clientWidth;
    const left = row.scrollLeft > start ? start : row.scrollLeft < end ? end : null;
    if (left !== null) row.scrollTo({ left, behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [selectedTrackId, tracks, reducedMotion]);

  return (
    <>
      {/* Desktop list */}
      <div
        className={cn(
          'border-hairline bg-surface-2 hidden min-w-0 overflow-hidden border md:block',
          className,
        )}
      >
        {tracks.map((track, index) => (
          <TrackListItem
            key={track.id}
            track={track}
            index={index}
            isActive={track.id === selectedTrackId}
            onSelect={onSelect}
          />
        ))}
      </div>

      {/* Mobile chips */}
      <div
        ref={chipsRef}
        className="-mx-[var(--gutter)] flex gap-2.5 overflow-x-auto px-[var(--gutter)] pt-5 pb-2 md:hidden"
      >
        {tracks.map((track) => {
          const isActive = track.id === selectedTrackId;
          return (
            <button
              key={track.id}
              type="button"
              aria-current={isActive ? 'true' : undefined}
              onClick={() => onSelect(track.id)}
              className={cn(
                'duration-base flex min-h-11 shrink-0 cursor-pointer items-center gap-2.5 border px-4 py-3 transition-colors',
                isActive
                  ? 'border-accent-primary bg-accent-primary/10'
                  : 'border-hairline-strong bg-surface',
              )}
            >
              <FlagChip country={track.country} size="sm" />
              <span
                lang="en"
                className="tracking-ui stretch-ui text-[12px] font-extrabold whitespace-nowrap uppercase"
              >
                {track.name}
              </span>
              <span className="num text-text-secondary text-[11px] whitespace-nowrap">
                {track.lap}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}
