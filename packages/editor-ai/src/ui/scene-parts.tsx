'use client';

import { cn } from '@photo/ui/lib/utils';
import { DotOrb, type OrbState } from '@photo/ui-scene';
import type { ReactNode } from 'react';

/*
 * What the AI's screens share, so the orb stays put as one screen gives way
 * to the next: Home, Start with AI and its steps all draw it in the same
 * place (its middle at a third of the window's height), with their words
 * below it or over the water along the bottom.
 */

/**
 * Where the large orb's box starts: its middle at 32% of the height, its box
 * `DotOrb`'s (`min(320px, 40vmin)`).
 */
const ORB_TOP = 'calc(32vh - min(160px, 20vmin))';

/** Where the words under the orb start: 4.5% of the height below it. */
export const BELOW_ORB = 'calc(32vh + min(160px, 20vmin) + 4.5vh)';

/** The large orb, fixed where every AI screen has it. */
export function OrbStage({
  state,
  className,
}: {
  state: OrbState;
  className?: string;
}) {
  return (
    <div
      aria-hidden
      className={cn(
        'pointer-events-none fixed left-1/2 -translate-x-1/2',
        className,
      )}
      style={{ top: ORB_TOP }}
    >
      <DotOrb state={state} />
    </div>
  );
}

const SHADOW =
  '[text-shadow:0_0_8px_color-mix(in_oklab,var(--deep)_85%,transparent)]';

/** Words over the water, just above the window's bottom row. */
export function WaterWords({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'absolute inset-x-0 bottom-[70px] flex flex-col items-center gap-3 px-4',
        SHADOW,
        // Buttons among the words keep crisp labels.
        '[&_button]:[text-shadow:none] [&_a]:[text-shadow:none]',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** The large line the AI's screens speak in. */
export function BigLine({
  children,
  tone,
}: {
  children: ReactNode;
  /** A warm line for what is missing. */
  tone?: 'warm';
}) {
  return (
    <p
      className={cn(
        'm-0 max-w-[640px] text-center text-(length:--text-headline) leading-[1.35] font-light tracking-[-0.012em] [overflow-wrap:anywhere]',
        tone === 'warm' && 'text-warning',
      )}
    >
      {children}
    </p>
  );
}

/** "✓ This computer can run it": a step already behind. */
export function DoneLine({ children }: { children: ReactNode }) {
  return (
    <span className="flex items-center gap-2.5 whitespace-nowrap text-muted-foreground opacity-60">
      <span aria-hidden className="text-success">
        ✓
      </span>
      {children}
    </span>
  );
}

/** A small spinner, as the steps have. */
export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'size-3 shrink-0 animate-spin rounded-full border-[1.5px] border-foreground/15 border-t-brand motion-reduce:animate-none',
        className,
      )}
    />
  );
}

/** A coloured dot before a status: connected, closed, or quiet. */
export function StatusDot({ tone }: { tone: 'on' | 'warn' | 'off' }) {
  return (
    <span
      aria-hidden
      className={cn(
        'size-2 shrink-0 rounded-full',
        tone === 'on' &&
          'bg-success shadow-[0_0_0_3px_color-mix(in_oklab,var(--success)_18%,transparent)]',
        tone === 'warn' && 'bg-warning',
        tone === 'off' && 'bg-faint',
      )}
    />
  );
}
