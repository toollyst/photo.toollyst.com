'use client';

import { cn, follow, msg, useT } from '@photo/editor';
import { fieldSpec } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  useLayoutEffect,
  useRef,
} from 'react';

import {
  DISC,
  hueColor,
  RING,
  type Spot,
  spotOf,
  spotOfTint,
  type Tint,
  tintAt,
} from '../../lib/wheel';
import type { LayerValues } from '../../model/layer-values';
import {
  GRADES,
  GRADING_TOOL,
  type GradeRange,
  useColorView,
} from '../../model/stage/color-view';

/** The hues, red on the right and on round against the clock. Hex, so they are mixed as bytes, as the engine does. */
const HUES = `conic-gradient(from 90deg, ${[360, 300, 240, 180, 120, 60, 0].map(hueColor).join(', ')})`;
/** The same going gray toward the middle, as the photo's gray does. */
const DISC_PAINT = `radial-gradient(closest-side, #808080, #80808000), ${HUES}`;

/** What each range's color is called. */
export const GRADE_COLORS: Record<GradeRange, string> = {
  shadows: msg('Shadows color'),
  midtones: msg('Midtones color'),
  highlights: msg('Highlights color'),
  global: msg('Global color'),
};

type Modifiers = Pick<
  MouseEvent,
  'shiftKey' | 'metaKey' | 'ctrlKey' | 'altKey'
>;

/** ⌥: this much of what the pointer moves. */
const FINE = 0.2;
/** A press this near a handle, in px, takes it; a finger's from further. */
const NEAR = 12;
const NEAR_FINGER = 24;
/** Two presses within this are a double one. */
const DOUBLE_MS = 400;

export const tintIn = (of: LayerValues, range: GradeRange): Tint => ({
  hue: Number(of.values[`${range}Hue`]),
  saturation: Number(of.values[`${range}Saturation`]),
});

/** A range's color as its own dots show it, gray while it has none. */
export const tintPaint = ({ hue, saturation }: Tint) =>
  `hsl(${hue} ${saturation}% 50%)`;

/** Where a spot stands in the wheel's box. */
const placed = ({ x, y }: Spot): CSSProperties => ({
  left: `${(0.5 + x) * 100}%`,
  top: `${(0.5 - y) * 100}%`,
});

const STEPS: Record<string, readonly [hue: number, saturation: number]> = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

/**
 * The colors of all four ranges on one wheel, so which are across from
 * which is seen: the shown one's handle large, the others with a color as
 * dots that a press shows. Dragged, the handle's hue and strength follow;
 * a press on the wheel takes it there; the ring round it, or ⌘ (Ctrl), is
 * the hue alone, ⇧ the strength alone, ⌥ slow. Pressed twice, it has no
 * color again. By the keys, ← and → turn it, ↑ and ↓ make it stronger or
 * weaker, ten at a time with ⇧.
 */
export function GradeWheel({
  of,
  className,
}: {
  of: LayerValues;
  className?: string;
}) {
  const t = useT();
  const wheel = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLSpanElement>(null);
  const { grade } = useColorView();
  const shown = tintIn(of, grade);
  const others = GRADES.filter(
    (range) => range !== grade && tintIn(of, range).saturation > 0,
  );
  // As they are at each press, whatever was drawn since.
  const latest = useRef(of);
  useLayoutEffect(() => {
    latest.current = of;
  });
  const last = useRef<{ at: number; still: boolean } | null>(null);

  const keys = (range: GradeRange) => [`${range}Hue`, `${range}Saturation`];
  const put = (range: GradeRange, to: Tint, was: Tint) => {
    const next = {
      ...(to.hue === was.hue ? {} : { [`${range}Hue`]: to.hue }),
      ...(to.saturation === was.saturation
        ? {}
        : { [`${range}Saturation`]: to.saturation }),
    };
    if (Object.keys(next).length) {
      latest.current.set(next, { dragging: true });
    }
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const box = wheel.current?.getBoundingClientRect();
    if (event.button !== 0 || !event.isPrimary || !box?.width) return;
    const at = (where: { clientX: number; clientY: number }): Spot => ({
      x: (where.clientX - box.left) / box.width - 0.5,
      y: 0.5 - (where.clientY - box.top) / box.height,
    });
    const press = at(event);
    const near =
      (event.pointerType === 'mouse' ? NEAR : NEAR_FINGER) / box.width;
    const on = (spot: Spot) =>
      Math.hypot(spot.x - press.x, spot.y - press.y) <= near;
    const ring = Math.hypot(press.x, press.y) > (DISC + RING.from) / 2;
    const taken = !ring && on(spotOfTint(shown));
    const dot =
      taken || ring
        ? undefined
        : others.find((range) => on(spotOfTint(tintIn(of, range))));
    event.preventDefault();
    handle.current?.focus({ preventScroll: true });

    const now = performance.now();
    const before = last.current;
    last.current = taken ? { at: now, still: true } : null;
    if (taken && before?.still && now - before.at < DOUBLE_MS) {
      last.current = null;
      of.reset(keys(grade));
      return;
    }

    const range = dot ?? grade;
    if (dot) useColorView.setState({ grade: dot });
    let was = tintIn(of, range);
    const start = was;
    // A handle or a dot moves from where it is; elsewhere it comes to the press.
    let spot = taken || dot ? spotOfTint(was) : press;
    let from = press;
    /** To where the spot is; what is kept is as it was when pressed. */
    const go = ({ shiftKey, metaKey, ctrlKey }: Modifiers) => {
      const keep =
        ring || metaKey || ctrlKey ? 'saturation' : shiftKey ? 'hue' : null;
      const to = tintAt(spot, keep ? start : was, keep);
      put(range, to, was);
      was = to;
    };
    follow(event, {
      live: true,
      of: [],
      slop: taken || dot ? 2 : 0,
      start: taken || dot ? undefined : () => go(event),
      move(moved) {
        const next = at(moved);
        const share = moved.altKey ? FINE : 1;
        spot = {
          x: spot.x + (next.x - from.x) * share,
          y: spot.y + (next.y - from.y) * share,
        };
        from = next;
        go(moved);
      },
      end(_done, moved) {
        if (moved && last.current) last.current.still = false;
      },
    });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const step = STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    // Two presses with a key between are two.
    last.current = null;
    const by = event.shiftKey ? 10 : 1;
    const to = {
      hue: (shown.hue + step[0] * by + 360) % 360,
      saturation: Math.min(100, Math.max(0, shown.saturation + step[1] * by)),
    };
    put(grade, to, shown);
  };

  const tool = getTool(GRADING_TOOL);
  if (!tool) return null;
  const name = (range: GradeRange) => t(GRADE_COLORS[range]);
  const said = t('Hue {hue}°, saturation {saturation}', {
    hue: shown.hue,
    saturation: shown.saturation,
  });
  return (
    <div
      ref={wheel}
      data-grade-wheel
      onPointerDown={onPointerDown}
      className={cn(
        'relative mx-auto aspect-square cursor-crosshair touch-none rounded-full select-none',
        className,
      )}
    >
      <div
        aria-hidden="true"
        style={{ background: HUES }}
        className="absolute inset-0 rounded-full"
      />
      {/* What is between the ring and the disc is the column. */}
      <div
        aria-hidden="true"
        style={{ inset: `${(0.5 - RING.from) * 100}%` }}
        className="absolute rounded-full bg-sidebar"
      />
      <div
        aria-hidden="true"
        data-grade-disc
        style={{
          inset: `${(0.5 - DISC) * 100}%`,
          background: DISC_PAINT,
        }}
        className="absolute rounded-full"
      />
      {others.map((range) => (
        <span
          key={range}
          data-grade-dot={range}
          title={name(range)}
          style={{
            ...placed(spotOfTint(tintIn(of, range))),
            background: tintPaint(tintIn(of, range)),
          }}
          className="absolute size-3 -translate-1/2 cursor-pointer rounded-full border border-white shadow-[0_0_0_1px_#00000080]"
        />
      ))}
      <span
        role="slider"
        tabIndex={0}
        data-grade-hue
        aria-label={t(fieldSpec(tool, `${grade}Hue`).label)}
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={shown.hue}
        aria-valuetext={`${shown.hue}°`}
        onKeyDown={(event) => {
          // The same hue and no more: its strength is the handle's.
          if (STEPS[event.key]?.[0]) onKeyDown(event);
        }}
        style={placed(spotOf(shown.hue, (RING.from + RING.to) / 2))}
        className="absolute size-3.5 -translate-1/2 cursor-grab rounded-full border-2 border-white shadow-[0_0_0_1px_#00000080] outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
      />
      <span
        ref={handle}
        role="slider"
        tabIndex={0}
        data-grade-handle
        aria-label={name(grade)}
        aria-roledescription={t('Color wheel')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shown.saturation}
        aria-valuetext={said}
        onKeyDown={onKeyDown}
        style={{
          ...placed(spotOfTint(shown)),
          background: tintPaint(shown),
        }}
        className="absolute z-10 size-5 -translate-1/2 cursor-grab rounded-full border-2 border-white shadow-[0_0_0_1px_#00000080] outline-none focus-visible:ring-3 focus-visible:ring-ring/60 pointer-coarse:size-7"
      />
    </div>
  );
}
