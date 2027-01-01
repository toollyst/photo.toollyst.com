'use client';

import type { Line, PathXY, Size } from '@photo/engine';
import type { StepPlace } from '../../../entities/photo';
import { useT } from '../../../shared/i18n';
import { flatKey } from '../../../shared/lib/stage-turn';
import { cn } from '../../../shared/lib/utils';
import { heldIn, hundredths, type Pixels } from '../lib/place-geometry';
import type { StageRoom } from '../lib/use-stage-room';
import { Grip } from './grip';
import { aside, GRIP } from './light-line';
import type { Holding } from './place-handles';

type Ends = Extract<StepPlace, { type: 'ends' }>;

const WAYS: Record<string, Pixels> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

const fine = (value: number) => Math.round(value * 1e5) / 1e5;
/** A line with one of its ends, or both, moved by so much of the picture. */
const movedBy = (
  { x1, y1, x2, y2 }: Line,
  by: PathXY,
  ends: 'start' | 'end' | 'both',
): Line => {
  const [a, b] = [ends === 'end' ? 0 : 1, ends === 'start' ? 0 : 1];
  return {
    x1: fine(x1 + by.x * a),
    y1: fine(y1 + by.y * a),
    x2: fine(x2 + by.x * b),
    y2: fine(y2 + by.y * b),
  };
};

/** `to` turned about `from` onto the nearest of eight ways. */
function leveled(from: Pixels, to: Pixels): Pixels {
  const turn = Math.PI / 4;
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const angle = Math.round(Math.atan2(dy, dx) / turn) * turn;
  const far = dx * Math.cos(angle) + dy * Math.sin(angle);
  return {
    x: from.x + far * Math.cos(angle),
    y: from.y + far * Math.sin(angle),
  };
}

/**
 * The two places a line a layer holds goes between, each dragged anywhere
 * (⇧ level, upright or at 45°), the line itself to move both, and what is
 * told beside it.
 */
export function EndsHandles({
  ends,
  image,
  at,
  held,
  hold,
  set,
}: {
  ends: Ends;
  /** The picture, in pixels: the keys move by one of them. */
  image: Size;
  at: StageRoom;
} & Holding) {
  const t = useT();
  const { prop, line, joined, beside } = ends;
  const name = t(ends.label);
  const shown = (x: number, y: number): Pixels => ({
    x: x * at.width,
    y: y * at.height,
  });
  const start = shown(line.x1, line.y1);
  const end = shown(line.x2, line.y2);
  const put = (by: PathXY, which: 'start' | 'end' | 'both') =>
    set([
      [prop, movedBy(line, by, which)],
      ...(joined && which !== 'end'
        ? ([[joined.prop, movedBy(joined.line, by, which)]] as [
            string,
            unknown,
          ][])
        : []),
    ]);
  const share = ({ x, y }: Pixels): PathXY => ({
    x: x / at.width,
    y: y / at.height,
  });
  const drag = (which: 'start' | 'end') =>
    hold(`${prop}:${which}`, (from, now, event) => {
      const own = which === 'start' ? start : end;
      const other = which === 'start' ? end : start;
      const free = { x: own.x + now.x - from.x, y: own.y + now.y - from.y };
      const to = event.shiftKey ? leveled(other, free) : free;
      put(share({ x: to.x - own.x, y: to.y - own.y }), which);
    });
  const point = (which: 'start' | 'end', where: Pixels) => (
    <button
      type="button"
      data-line-end={which}
      aria-label={t(
        which === 'start'
          ? '{name}: start. Arrow keys move it.'
          : '{name}: end. Arrow keys move it.',
        { name },
      )}
      onPointerDown={drag(which)}
      onKeyDown={(event) => {
        const way = WAYS[flatKey(event.key)];
        if (!way || event.metaKey || event.ctrlKey || event.altKey) return;
        event.preventDefault();
        event.stopPropagation();
        const by = event.shiftKey ? 10 : 1;
        put(
          {
            x: way.x * by * Math.max(1 / image.width, 1 / at.width),
            y: way.y * by * Math.max(1 / image.height, 1 / at.height),
          },
          which,
        );
      }}
      className={cn(
        'group pointer-events-auto absolute grid size-7 -translate-1/2 cursor-move touch-none place-items-center rounded-full outline-none pointer-coarse:size-11',
        aside(held, `${prop}:${which}`),
      )}
      style={{ left: where.x, top: where.y }}
    >
      <span className={cn(GRIP, 'size-3 bg-white pointer-coarse:size-4')} />
    </button>
  );
  const box = { width: at.width, height: at.height };
  const grip = beside?.at(box);
  return (
    <>
      <svg
        aria-hidden="true"
        className="absolute inset-0 size-full overflow-visible"
      >
        <path
          data-line-body
          d={`M${start.x} ${start.y}L${end.x} ${end.y}`}
          fill="none"
          stroke="transparent"
          onPointerDown={hold(`${prop}:both`, (from, now) =>
            put(share({ x: now.x - from.x, y: now.y - from.y }), 'both'),
          )}
          className="cursor-move touch-none stroke-[14px] [pointer-events:stroke] pointer-coarse:stroke-[28px]"
        />
      </svg>
      {beside && grip ? (
        <Grip
          at={heldIn(grip, at.room)}
          value={{
            label: `${name}: ${t(beside.label)}`,
            now: Math.round(beside.now),
            min: -50,
            max: 50,
            text: `${Math.round(beside.now * 10) / 10}%`,
          }}
          onPress={hold(`${prop}:beside`, (from, now) =>
            set([
              [
                beside.prop,
                hundredths(
                  Math.min(
                    50,
                    Math.max(
                      -50,
                      beside.value(box, {
                        x: grip.x + now.x - from.x,
                        y: grip.y + now.y - from.y,
                      }),
                    ),
                  ),
                ),
              ],
            ]),
          )}
          onStep={(by) =>
            set([
              [
                beside.prop,
                Math.min(50, Math.max(-50, hundredths(beside.now + by / 2))),
              ],
            ])
          }
          className={aside(held, `${prop}:beside`)}
        >
          <span className={cn(GRIP, 'size-3 rotate-45 rounded-xs bg-white')} />
        </Grip>
      ) : null}
      {joined && !joined.first ? null : point('start', start)}
      {point('end', end)}
    </>
  );
}
