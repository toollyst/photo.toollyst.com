'use client';

import { cn } from '@photo/ui/lib/utils';
import { type CSSProperties, useEffect, useRef } from 'react';

import { drawOrb, drawSmallOrb } from '../draw/orb';
import { type Frame, useCanvasFrames } from '../frames';
import { advance, holdBusy, motion } from '../motion';
import { GLOW } from '../palette';
import { scenePalette } from '../theme';
import { SceneStyles } from './scene-styles';

/**
 * What the AI is doing, as the orb shows it: connected (full colour,
 * still), working (it turns and its glow breathes), not connected or its
 * app closed (the small orb grey and faded). The large orb is the AI's
 * welcome on Home and while connecting, in full colour before anything is
 * connected, as the design draws it; it greys only when the AI's app is
 * closed. Its colours follow the theme (`--orb-*`).
 */
export type OrbState = 'on' | 'working' | 'off' | 'closed';

const awake = (state: OrbState) => state === 'on' || state === 'working';

/** Radians a second the small orb turns while working. */
const SMALL_SPIN = 0.04 / 0.033;

function LargeOrb({
  state,
  size,
  still,
  className,
}: {
  state: OrbState;
  size: number | string;
  still: boolean;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const working = state === 'working';
  useEffect(() => (working ? holdBusy() : undefined), [working]);
  useCanvasFrames(
    canvas,
    ({ context, now, width, px }: Frame) => {
      advance(now);
      // The canvas is twice the orb's box, for its aura.
      const R = (width / 4) * px;
      drawOrb(context, (width / 2) * px, (width / 2) * px, R, {
        asleep: state === 'closed',
        level: motion.voice.level,
        px,
        palette: scenePalette(),
      });
    },
    { animate: !still },
  );
  return (
    <span
      aria-hidden
      data-orb={state}
      className={cn('pointer-events-none relative block', className)}
      style={{ width: size, height: size }}
    >
      <canvas ref={canvas} className="absolute -inset-1/2 size-[200%]" />
    </span>
  );
}

function SmallOrb({
  state,
  size,
  className,
}: {
  state: OrbState;
  size: number;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const spin = useRef({ angle: 0, last: -1 });
  const working = state === 'working';
  useCanvasFrames(
    canvas,
    ({ context, now, px }: Frame) => {
      const turn = spin.current;
      if (working && turn.last >= 0) {
        turn.angle += (Math.min(100, now - turn.last) / 1000) * SMALL_SPIN;
      }
      turn.last = working ? now : -1;
      drawSmallOrb(context, scenePalette(), size, px, turn.angle, awake(state));
    },
    { animate: working, maxPx: 3 },
  );
  const style: CSSProperties = { width: size, height: size };
  return (
    <span
      aria-hidden
      data-orb={state}
      className={cn('pointer-events-none relative block', className)}
      style={style}
    >
      <SceneStyles />
      {awake(state) ? (
        <span
          className={cn(
            'absolute -inset-[12%] rounded-full opacity-60',
            working && 'ui-scene-glow-working',
          )}
          style={{ background: GLOW }}
        />
      ) : null}
      <canvas ref={canvas} className="absolute inset-0 size-full" />
    </span>
  );
}

/**
 * The AI, as a sphere of dots. `large` is the orb of Home and the connect
 * screens (`size`: its box, any CSS length; its aura spills past it), drawn
 * from the frozen Dots look and moving with the AI's shared motion. `small`
 * is the dock's (`size` in px). Either animates only while it can be seen,
 * and not at all under reduced motion.
 */
export function DotOrb({
  state,
  variant = 'large',
  size,
  still = false,
  className,
}: {
  state: OrbState;
  variant?: 'large' | 'small';
  /**
   * Large: the orb's box, 40% of the window's height as designed (default
   * `min(320px, 40vmin)`). Small: px (default 32).
   */
  size?: number | string;
  /** Large: a picture of it, not moving. */
  still?: boolean;
  className?: string;
}) {
  return variant === 'small' ? (
    <SmallOrb
      state={state}
      size={typeof size === 'number' ? size : 32}
      className={className}
    />
  ) : (
    <LargeOrb
      state={state}
      size={size ?? 'min(320px, 40vmin)'}
      still={still}
      className={className}
    />
  );
}
