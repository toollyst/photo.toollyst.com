'use client';

import { clamp, type Size } from '@photo/engine';
import { useRef } from 'react';
import { follow } from '../../../entities/photo';

import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';

/** A place on the picture, 0–1 across and down. */
type Place = { x: number; y: number };

type PointHandle = Place & {
  /** Which one it is, among those shown. */
  id: string;
  /** What is there, said already. */
  label: string;
  /** It goes no further than the picture's edges. */
  within?: boolean;
  /** A line from there to it, or an arrow from it to the picture's middle. */
  line?: Place | 'to-middle';
};

const inside = (value: number) => clamp(value, 0, 1);
const percent = (value: number) => Math.round(value * 100);

const ARROWS: Record<string, [x: number, y: number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * Places a layer holds, dragged on the photo: where a light is, what a
 * twirl turns round. A point stays under the pointer it was pressed with,
 * as far off its middle as the press was, whatever the picture is still
 * doing. It may be off the photo (`within`: not); past what is seen of the
 * stage it stands at the edge (`shown`), to be pulled back from there. The
 * arrow keys move the focused one 1%, with ⇧ 10%.
 */
export function PointHandles({
  points,
  image,
  shown = (place) => place,
  className,
  live,
  onMove,
}: {
  points: PointHandle[];
  /** The picture they are on, in pixels: its shape for the arrow's head. */
  image: Size;
  /** Where a place stands on the stage. */
  shown?: (place: Place) => Place;
  className?: string;
  /** What it changes is read in the column as it moves (`follow`). */
  live?: boolean;
  /** `straight`: ⇧ is held, for a way in steps. */
  onMove: (id: string, to: Place, straight?: boolean) => void;
}) {
  const t = useT();
  const area = useRef<HTMLDivElement>(null);

  const move = (
    { id, within }: PointHandle,
    { x, y }: Place,
    straight?: boolean,
  ) => onMove(id, within ? { x: inside(x), y: inside(y) } : { x, y }, straight);

  const startDrag =
    (point: PointHandle) => (event: React.PointerEvent<HTMLButtonElement>) => {
      if (!area.current || event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.focus({ preventScroll: true });
      const from = { x: event.clientX, y: event.clientY };
      const place = shown(point);
      const bounds = area.current.getBoundingClientRect();
      follow(event, {
        live,
        move: (e) =>
          move(
            point,
            {
              x: place.x + (e.clientX - from.x) / bounds.width,
              y: place.y + (e.clientY - from.y) / bounds.height,
            },
            e.shiftKey,
          ),
      });
    };

  const onKeyDown =
    (point: PointHandle) => (event: React.KeyboardEvent<HTMLButtonElement>) => {
      const way = ARROWS[event.key];
      if (!way || event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      event.stopPropagation();
      const by = event.shiftKey ? 0.1 : 0.01;
      move(point, {
        x: point.x + way[0] * by,
        y: point.y + way[1] * by,
      });
    };

  const lines = points.flatMap(({ id, x, y, line }) =>
    !line
      ? []
      : line === 'to-middle'
        ? [{ id, arrow: true, from: { x, y }, to: { x: 0.5, y: 0.5 } }]
        : [{ id, arrow: false, from: line, to: { x, y } }],
  );

  return (
    <div
      ref={area}
      data-testid="point-handles"
      className={cn(
        'pointer-events-none absolute inset-0 select-none',
        className,
      )}
    >
      {lines.map(({ id, arrow, from, to }) => (
        <PointLine key={id} arrow={arrow} image={image} from={from} to={to} />
      ))}
      {lines.map(({ id, arrow, to }) =>
        // Where the arrow points, for what keeps clear of the points.
        arrow ? (
          <span
            key={id}
            data-point-aim
            aria-hidden="true"
            className="absolute"
            style={{ left: `${to.x * 100}%`, top: `${to.y * 100}%` }}
          />
        ) : null,
      )}
      {points.map((point) => {
        const at = shown(point);
        return (
          <button
            key={point.id}
            type="button"
            data-point
            aria-roledescription={t('movable point')}
            aria-label={t(
              '{label}: {x}% across, {y}% down. Arrow keys move it.',
              {
                label: point.label,
                x: percent(point.x),
                y: percent(point.y),
              },
            )}
            title={point.label}
            onPointerDown={startDrag(point)}
            onKeyDown={onKeyDown(point)}
            className="group pointer-events-auto absolute grid size-8 -translate-1/2 cursor-grab touch-none place-items-center rounded-full outline-none active:cursor-grabbing pointer-coarse:size-11"
            style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }}
          >
            {/* Light within dark: seen on any photo. */}
            <span className="block size-4 rounded-full border-2 border-white bg-brand shadow-[0_0_0_1.5px_rgb(0_0_0/0.55),0_1px_4px_rgb(0_0_0/0.4)] ring-white ring-offset-2 ring-offset-black/60 group-focus-visible:ring-2 pointer-coarse:size-5" />
          </button>
        );
      })}
    </div>
  );
}

/** From one place to another, light over dark; an arrow points at the end. */
function PointLine({
  arrow,
  image,
  from,
  to,
}: {
  arrow: boolean;
  image: Size;
  from: Place;
  to: Place;
}) {
  const { width, height } = image;
  const [x1, y1] = [from.x * width, from.y * height];
  const [x2, y2] = [to.x * width, to.y * height];
  const length = Math.hypot(x2 - x1, y2 - y1);
  // The head's sides, a share of the picture so it keeps its shape.
  const head = Math.min(length / 2, Math.hypot(width, height) * 0.02);
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const side = (turn: number) =>
    `${x2 - head * Math.cos(angle + turn)} ${y2 - head * Math.sin(angle + turn)}`;
  const path =
    `M ${x1} ${y1} L ${x2} ${y2}` +
    (arrow && length ? ` M ${side(0.5)} L ${x2} ${y2} L ${side(-0.5)}` : '');
  return (
    <svg
      aria-hidden="true"
      className="absolute inset-0 size-full overflow-visible"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
    >
      <path
        d={path}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={4}
        vectorEffect="non-scaling-stroke"
        className="stroke-black/50"
      />
      <path
        d={path}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
        className="stroke-white"
      />
    </svg>
  );
}
