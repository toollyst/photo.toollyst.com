'use client';

import type { Step } from '@photo/doc';
import { boxOn, cn, flatAt, follow, type Photo, useT } from '@photo/editor';
import type { Size, TabStop, TextLetters } from '@photo/engine';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useRef,
} from 'react';

import { pictureUnder } from '../../../shared/lib/stage/drag-on-stage';
import {
  paragraphsPicked,
  putStops,
  startOfParagraph,
  stopsOf,
  useTabs,
  withStop,
} from '../../../shared/model/tabs';
import { focusTyping, type Typing } from '../../../shared/model/tools/typing';
import { TabMark } from '../../../shared/ui/tab-mark';

/** How tall it is on the screen, and how far over the letters. */
const TALL = 20;
const OVER = 8;
/** Dragged so far off it (CSS px), a stop goes. */
const OFF = 28;
/** A press this near a stop takes it. */
const NEAR = 8;

/**
 * The ruler of a paragraph's tab stops, over its first line and along it,
 * whichever way that runs: a press puts a stop there, one is dragged along,
 * and off the ruler it goes.
 */
export function TabRuler({
  photo,
  step,
  typing,
  letters,
  frame,
}: {
  photo: Photo;
  step: Step;
  typing: Typing;
  letters: TextLetters;
  frame: Size;
}) {
  const t = useT();
  const { picked, align } = useTabs();
  const ruler = useRef<HTMLDivElement>(null);
  const stops = stopsOf(step, typing);
  const [first] = paragraphsPicked(step, typing);
  const row = letters.rowOf(startOfParagraph(step, first));
  const { px } = letters;
  // As long as its lines may run, or as they do, and room for one more stop.
  const placement = step.values.placement as { width: number; height: number };
  const vertical = step.values.orientation === 'vertical';
  const wraps = step.values.fit === 'wrap';
  const room = vertical
    ? placement.height * frame.height
    : placement.width * frame.width;
  const long = wraps
    ? room
    : Math.max(room, 6 * px, ((stops.at(-1)?.at ?? 0) / 100 + 3) * px);
  const start = letters.onRow(row, 0);
  const end = letters.onRow(row, long);
  if (!start || !end) return null;
  const angle = Math.atan2(end[1] - start[1], end[0] - start[0]);
  const share = (at: number) => (at * px) / 100 / long;

  /** How far along the ruler a pointer is, % of the letters' size, and how far off it (CSS px). */
  const placeOf = (event: { clientX: number; clientY: number }) => {
    const own = ruler.current;
    if (!own) return { at: 0, off: 0, unit: 1 };
    const picture = boxOn(pictureUnder(own));
    const scale = picture.width / frame.width;
    const dx = flatAt(event).x - (picture.left + start[0] * scale);
    const dy = flatAt(event).y - (picture.top + start[1] * scale);
    const along = dx * Math.cos(angle) + dy * Math.sin(angle);
    const down = -dx * Math.sin(angle) + dy * Math.cos(angle);
    return {
      at: (100 * along) / scale / px,
      off: Math.max(0, Math.abs(down + OVER + TALL / 2) - TALL / 2),
      // One px of the screen, for what is rounded to.
      unit: 100 / scale / px,
    };
  };
  const within = (at: number, unit = 1) => {
    const step = unit > 2 ? 5 : 1;
    return Math.min(
      (100 * long) / px,
      Math.max(0, Math.round(at / step) * step),
    );
  };

  const drag = (
    event: ReactPointerEvent<HTMLElement>,
    from: TabStop | null,
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const { at, unit } = placeOf(event);
    const others = from ? withStop(stops, from.at, null) : stops;
    const stop: TabStop = from ?? { at: within(at, unit), align };
    const key = `tabs:${crypto.randomUUID()}`;
    const put = (now: TabStop | null) => {
      useTabs.setState({ picked: now?.at ?? null });
      putStops(
        photo,
        step,
        typing,
        now
          ? [...others.filter((each) => each.at !== now.at), now].sort(
              (a, b) => a.at - b.at,
            )
          : others,
        key,
      );
    };
    follow(event, {
      slop: from ? 2 : 0,
      live: true,
      of: [step.id],
      start: () => {
        if (from) useTabs.setState({ picked: from.at, align: from.align });
        else put(stop);
      },
      move: (e) => {
        const to = placeOf(e);
        put(to.off > OFF ? null : { ...stop, at: within(to.at, to.unit) });
      },
      end: focusTyping,
    });
  };
  const onStopKey = (event: ReactKeyboardEvent, stop: TabStop) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
      event.key
    ];
    if (event.key === 'Delete' || event.key === 'Backspace') {
      putStops(photo, step, typing, withStop(stops, stop.at, null));
      useTabs.setState({ picked: null });
    } else if (by) {
      const at = Math.max(0, stop.at + by * (event.shiftKey ? 50 : 5));
      putStops(
        photo,
        step,
        typing,
        withStop(stops, stop.at, { at }),
        'tabs:key',
      );
      useTabs.setState({ picked: at });
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div
      ref={ruler}
      data-tab-ruler
      title={t('Press to put a tab stop')}
      style={{
        left: `${(100 * start[0]) / frame.width}%`,
        top: `${(100 * start[1]) / frame.height}%`,
        width: `${(100 * long) / frame.width}%`,
        height: TALL,
        // A line each size of the letters.
        backgroundImage: `repeating-linear-gradient(90deg, var(--border) 0 1px, transparent 1px ${(100 * px) / long}%)`,
        transform: `rotate(${angle}rad) translateY(${-TALL - OVER}px)`,
      }}
      className="absolute origin-top-left cursor-copy touch-none rounded-md bg-background/90 shadow-float ring-1 ring-border pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-3"
      onPointerDown={(event) => {
        const { at, unit } = placeOf(event);
        const near = stops.find(
          (stop) => Math.abs(stop.at - at) <= NEAR * unit,
        );
        drag(event, near ?? null);
      }}
    >
      {stops.map((stop) => (
        <button
          key={stop.at}
          type="button"
          data-tab-stop={stop.at}
          aria-label={t('Tab stop at {at}%', { at: Math.round(stop.at) })}
          aria-pressed={picked === stop.at}
          style={{ left: `${100 * share(stop.at)}%` }}
          className={cn(
            'absolute inset-y-0 w-4 -translate-x-1/2 cursor-ew-resize touch-none text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring',
            picked === stop.at && 'text-brand',
          )}
          onPointerDown={(event) => drag(event, stop)}
          onKeyDown={(event) => onStopKey(event, stop)}
        >
          <TabMark align={stop.align} className="size-full" />
        </button>
      ))}
    </div>
  );
}
