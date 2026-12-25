'use client';

import { cn, follow } from '@photo/editor';

/**
 * A value set by dragging a ruler under a fixed line, as in Photos: the
 * name and the value above it, the dot where the value changes nothing.
 * Arrows nudge it (Shift for ten), a double click puts it back. The value
 * keeps the room of its widest (`widest`), so the name stays put as it
 * changes.
 */
export function Ruler({
  name,
  valueText,
  widest,
  value,
  min,
  max,
  origin = 0,
  scale,
  ticks,
  step = 1,
  keyStep = 1,
  onChange,
  onHold,
  className,
}: {
  name: string;
  valueText: string;
  /** The widest the value is written (`−100`): the room it keeps. */
  widest: string;
  value: number;
  min: number;
  max: number;
  /** The value that changes nothing: where the dot is. */
  origin?: number;
  /** Screen pixels per unit. */
  scale: number;
  /** Units between the short ticks, and between the long ones. */
  ticks: readonly [number, number];
  /** What the value rounds to. */
  step?: number;
  /** What an arrow key moves it by. */
  keyStep?: number;
  /** It was set: once, as a drag of it ends, or at each press of a key. */
  onChange: (value: number, by: 'hand' | 'keys') => void;
  /** What it is on while it is dragged; null once that ends, or is called off. */
  onHold: (value: number | null) => void;
  className?: string;
}) {
  const within = (next: number) => {
    const rounded = Math.round(next / step) * step;
    return Math.min(max, Math.max(min, Number(rounded.toFixed(4))));
  };
  const set = (next: number, by: 'hand' | 'keys') => {
    const to = within(next);
    if (to !== value) onChange(to, by);
  };
  /** Dragged: nothing is set until it is let go, and Escape, a second finger or a call leaves it as it was. */
  const onPointerDown = (event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.focus({ preventScroll: true });
    const from = event.clientX;
    let to = value;
    follow(event, {
      of: [],
      live: true,
      move: (e) => {
        to = within(value - (e.clientX - from) / scale);
        onHold(to);
      },
      end: (done) => {
        onHold(null);
        if (done && to !== value) onChange(to, 'hand');
      },
    });
  };
  const [short, long] = ticks.map((units) => units * scale);

  return (
    <div
      className={cn(
        'flex flex-col items-center gap-1 pointer-coarse:gap-0',
        className,
      )}
    >
      {/* Over the ruler for a finger, which presses all of it. */}
      <span
        aria-hidden="true"
        className="flex gap-1.5 text-2xs tracking-[0.08em] whitespace-nowrap text-muted-foreground uppercase pointer-coarse:pointer-events-none pointer-coarse:z-10 pointer-coarse:-mb-4"
      >
        {name}
        <span className="grid tracking-normal text-foreground tabular-nums">
          <span className="invisible col-start-1 row-start-1">{widest}</span>
          <span className="col-start-1 row-start-1">{valueText}</span>
        </span>
      </span>
      <div
        role="slider"
        tabIndex={0}
        aria-label={name}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={valueText}
        className="relative h-7 w-full cursor-ew-resize touch-none overflow-hidden rounded-md outline-none select-none [--ruler-long:color-mix(in_oklab,var(--foreground)_55%,transparent)] [--ruler-short:color-mix(in_oklab,var(--foreground)_28%,transparent)] [mask-image:linear-gradient(90deg,transparent,black_18%,black_82%,transparent)] focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
        onPointerDown={onPointerDown}
        onDoubleClick={() => set(origin, 'hand')}
        onKeyDown={(event) => {
          const by = keyStep * (event.shiftKey ? 10 : 1);
          const next =
            event.key === 'ArrowLeft' || event.key === 'ArrowDown'
              ? value - by
              : event.key === 'ArrowRight' || event.key === 'ArrowUp'
                ? value + by
                : event.key === 'Home'
                  ? min
                  : event.key === 'End'
                    ? max
                    : null;
          if (next === null) return;
          event.preventDefault();
          set(next, 'keys');
        }}
      >
        {/* The ruler: it moves, so the line stays on the value. */}
        <span
          aria-hidden="true"
          className="absolute top-1.5 left-1/2 h-4 pointer-coarse:top-5.5"
          style={{
            width: (max - min) * scale + 1,
            transform: `translateX(${-(value - min) * scale}px)`,
            backgroundImage: `repeating-linear-gradient(90deg, var(--ruler-long) 0 1px, transparent 1px ${long}px), repeating-linear-gradient(90deg, var(--ruler-short) 0 1px, transparent 1px ${short}px)`,
            backgroundSize: '100% 16px, 100% 8px',
            backgroundPosition: '0 0, 0 4px',
            backgroundRepeat: 'no-repeat',
          }}
        >
          <span
            className="absolute top-[17px] size-1 rounded-full bg-brand"
            style={{ left: (origin - min) * scale - 1.5 }}
          />
        </span>
        <span
          aria-hidden="true"
          className="absolute top-0.5 left-1/2 h-[22px] w-0.5 -translate-x-1/2 rounded-full bg-foreground pointer-coarse:top-4.5"
        />
      </div>
    </div>
  );
}
