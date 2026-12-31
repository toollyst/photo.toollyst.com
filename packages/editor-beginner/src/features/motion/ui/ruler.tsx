'use client';

import { seekTimeline, usePlayer, useT } from '@photo/editor';
import { type PointerEvent, type RefObject, useEffect, useRef } from 'react';

import { clock, markStep } from '../lib/snap';
import type { Seen } from './clip-picture';
import { START } from './lane-line';

/** Room past the timeline's end, in px. */
export const PAST = 44;

/** The seconds over the rows; pressed or dragged along, the moment shown goes there. */
export function Ruler({
  scale,
  seen,
  duration,
  fps,
}: {
  scale: number;
  /** What of it is looked at: marks are drawn as far. */
  seen: Seen;
  duration: number;
  fps: number;
}) {
  const t = useT();
  const time = usePlayer((s) => s.time);
  const ruler = useRef<HTMLDivElement>(null);
  const step = markStep(scale);
  const first = Math.max(0, Math.floor(seen.from / scale / step));
  const last = Math.floor(Math.min(duration, seen.to / scale) / step + 1e-6);
  const marks = Array.from(
    { length: Math.max(0, last - first + 1) },
    (_, i) => (first + i) * step,
  );
  const go = (event: { clientX: number }) => {
    const left = ruler.current?.getBoundingClientRect().left ?? 0;
    const at = (event.clientX - left) / scale;
    seekTimeline(Math.round(at * fps) / fps);
  };
  const press = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    go(event);
  };
  return (
    <div
      ref={ruler}
      role="slider"
      tabIndex={0}
      aria-label={t('Moment shown')}
      aria-valuemin={0}
      aria-valuemax={duration}
      aria-valuenow={Math.round(time * 1000) / 1000}
      aria-valuetext={clock(time)}
      onPointerDown={press}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) go(event);
      }}
      onKeyDown={(event) => {
        const by = event.shiftKey ? 10 : 1;
        const to =
          event.key === 'ArrowRight'
            ? time + by / fps
            : event.key === 'ArrowLeft'
              ? time - by / fps
              : event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? duration
                  : null;
        if (to === null) return;
        event.preventDefault();
        event.stopPropagation();
        seekTimeline(to);
      }}
      className="relative h-6 cursor-ew-resize touch-none outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:h-9"
      style={{ width: duration * scale + PAST }}
    >
      {marks.map((mark) => (
        <span
          key={mark}
          aria-hidden="true"
          className="absolute bottom-0 h-2 border-l border-border pl-1 font-mono text-2xs leading-none text-faint"
          style={{ left: mark * scale }}
        >
          <span className="absolute bottom-1.5 left-1 whitespace-nowrap">
            {clock(mark)}
          </span>
        </span>
      ))}
      <span
        aria-hidden="true"
        className="absolute inset-y-0 w-px bg-brand before:absolute before:top-0 before:left-1/2 before:size-2.5 before:-translate-x-1/2 before:rounded-b-full before:bg-brand"
        style={{ transform: `translateX(${time * scale}px)` }}
      />
    </div>
  );
}

/** Where it stands, over every row; brought back in sight when it leaves it. */
export function Playhead({
  scale,
  area,
}: {
  scale: number;
  area: RefObject<HTMLDivElement | null>;
}) {
  const time = usePlayer((s) => s.time);
  const x = time * scale;
  useEffect(() => {
    const element = area.current;
    if (!element) return;
    const { scrollLeft } = element;
    const names = element.querySelector('[data-row-name]')?.clientWidth ?? 0;
    const wide = element.clientWidth - names;
    const at = START + x;
    if (at < scrollLeft || at > scrollLeft + wide) {
      element.scrollLeft = at - wide / 4;
    }
  }, [x, area]);
  return (
    <span
      aria-hidden="true"
      data-playhead
      className="absolute inset-y-0 w-px bg-brand"
      style={{ transform: `translateX(${x}px)` }}
    />
  );
}
