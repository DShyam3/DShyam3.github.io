/**
 * A clock with a return arrow, and only the arrow turns while a sync runs.
 *
 * Spinning the whole icon turns the clock hands too, which reads as a broken
 * clock rather than work in progress. Square-cut to
 * sit beside the pixel icons.
 */

import { cn } from '@/lib/utils';

export function SyncHistoryIcon({ spinning = false, className }: { spinning?: boolean; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="square"
      strokeLinejoin="miter"
      className={cn('shrink-0', className)}
      aria-hidden
    >
      {/* Rotates about the clock face's centre, not the group's own box. */}
      <g
        className={cn(spinning && 'animate-spin')}
        style={{ transformBox: 'view-box', transformOrigin: '12px 12px' }}
      >
        <path d="M3 12v4h2v3h3v2h8v-2h3v-3h2V8h-2V5h-3V3H8v2H5v3H3" />
        <path d="M3 3v5h5" />
      </g>
      <path d="M12 7v6h4" />
    </svg>
  );
}
