'use client';

import {
  addPoint,
  boxToImage,
  deletePoint,
  imageToBox,
  nearestOnPath,
  type PathData,
  type PathXY,
  type Placement,
  type Size,
  segmentCount,
  segmentOf,
} from '@photo/engine';
import { useRef } from 'react';
import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';

type Grip = { subpath: number; point: number; part: 'anchor' | 'in' | 'out' };

type PathHandlesProps = {
  path: PathData;
  /** The layer's box the path sits in. */
  placement: Placement;
  /** The picture the box is on, in pixels. */
  image: Size;
  label: string;
  onChange: (path: PathData) => void;
};

const percent = (point: PathXY) => ({
  left: `${point.x * 100}%`,
  top: `${point.y * 100}%`,
});

/** A handle mirrored through its anchor, to keep a curve smooth. */
const mirror = (handle: PathXY, anchor: PathXY): PathXY => ({
  x: anchor.x * 2 - handle.x,
  y: anchor.y * 2 - handle.y,
});

/**
 * A path's points on the canvas, as a direct-selection tool shows them:
 * square anchors, round curve handles on lines from their anchor. Drag an
 * anchor to move it with its handles, a handle to bend the curve (the other
 * side follows unless ⌥ is held). ⌥-click an anchor to make it a corner or
 * smooth; Delete removes a focused anchor (the curve around it kept as
 * close as one segment can); arrow keys nudge it. Click a segment to add a
 * point there: the curve keeps its shape.
 */
export function PathHandles({
  path,
  placement,
  image,
  label,
  onChange,
}: PathHandlesProps) {
  const t = useT();
  const areaRef = useRef<HTMLFieldSetElement>(null);
  const toImage = (point: PathXY) => boxToImage(point, placement, image);
  const toBox = (point: PathXY) => imageToBox(point, placement, image);

  /** The path with one point replaced. */
  const withPoint = (
    grip: Grip,
    change: (
      point: PathData[number]['points'][number],
    ) => PathData[number]['points'][number],
  ): PathData =>
    path.map((subpath, s) =>
      s !== grip.subpath
        ? subpath
        : {
            ...subpath,
            points: subpath.points.map((point, p) =>
              p === grip.point ? change(point) : point,
            ),
          },
    );

  const startDrag = (grip: Grip) => (event: React.PointerEvent) => {
    const area = areaRef.current;
    if (!area || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const anchor = path[grip.subpath]?.points[grip.point];
    if (!anchor) return;
    if (event.altKey && grip.part === 'anchor') {
      // ⌥-click: a corner becomes smooth, a smooth point a corner.
      onChange(
        withPoint(grip, (point) => {
          if (point.in || point.out) return { x: point.x, y: point.y };
          const points = path[grip.subpath].points;
          const before = points[grip.point - 1] ?? points.at(-1) ?? point;
          const after = points[grip.point + 1] ?? points[0] ?? point;
          const dx = (after.x - before.x) / 4;
          const dy = (after.y - before.y) / 4;
          return {
            ...point,
            in: { x: point.x - dx, y: point.y - dy },
            out: { x: point.x + dx, y: point.y + dy },
          };
        }),
      );
      return;
    }
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    target.focus();
    const bounds = area.getBoundingClientRect();
    const at = (e: { clientX: number; clientY: number }) =>
      toBox({
        x: (e.clientX - bounds.left) / bounds.width,
        y: (e.clientY - bounds.top) / bounds.height,
      });
    const start = at(event);
    const move = (e: PointerEvent) => {
      const now = at(e);
      if (grip.part === 'anchor') {
        const dx = now.x - start.x;
        const dy = now.y - start.y;
        const shift = (p: PathXY | null | undefined) =>
          p ? { x: p.x + dx, y: p.y + dy } : p;
        onChange(
          withPoint(grip, () => ({
            ...anchor,
            x: anchor.x + dx,
            y: anchor.y + dy,
            in: shift(anchor.in),
            out: shift(anchor.out),
          })),
        );
        return;
      }
      const other = grip.part === 'in' ? 'out' : 'in';
      onChange(
        withPoint(grip, (point) => ({
          ...point,
          [grip.part]: now,
          // The other side follows, so the curve stays smooth.
          ...(point[other] && !e.altKey ? { [other]: mirror(now, point) } : {}),
        })),
      );
    };
    target.addEventListener('pointermove', move);
    target.addEventListener(
      'pointerup',
      () => target.removeEventListener('pointermove', move),
      { once: true },
    );
  };

  const onKeyDown = (grip: Grip) => (event: React.KeyboardEvent) => {
    if (
      grip.part === 'anchor' &&
      (event.key === 'Delete' || event.key === 'Backspace')
    ) {
      const points = path[grip.subpath]?.points ?? [];
      // A path keeps two points at least; fewer is nothing to draw.
      if (points.length <= 2) return;
      event.preventDefault();
      const next = deletePoint(path, grip.subpath, grip.point);
      if (next) onChange(next);
      return;
    }
    const step = event.shiftKey ? 0.05 : 0.005;
    const dx =
      event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0;
    const dy =
      event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0;
    if (!dx && !dy) return;
    event.preventDefault();
    event.stopPropagation();
    const shift = (p: PathXY | null | undefined) =>
      p ? { x: p.x + dx, y: p.y + dy } : p;
    onChange(
      withPoint(grip, (point) =>
        grip.part === 'anchor'
          ? {
              ...point,
              x: point.x + dx,
              y: point.y + dy,
              in: shift(point.in),
              out: shift(point.out),
            }
          : { ...point, [grip.part]: shift(point[grip.part]) },
      ),
    );
  };

  const grips = path.flatMap((subpath, s) =>
    subpath.points.map((point, p) => ({ point, s, p })),
  );

  /** A press on a segment: a point there, the curve keeping its shape. */
  const addOnSegment = (event: React.PointerEvent) => {
    const area = areaRef.current;
    if (!area || event.button !== 0 || event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    const bounds = area.getBoundingClientRect();
    const at = toBox({
      x: (event.clientX - bounds.left) / bounds.width,
      y: (event.clientY - bounds.top) / bounds.height,
    });
    const hit = nearestOnPath(path, at, (point) => {
      const placed = toImage(point);
      return { x: placed.x * image.width, y: placed.y * image.height };
    });
    const next = hit && addPoint(path, hit.subpath, hit.segment, hit.t);
    if (next) onChange(next);
  };

  /** Each segment in 0–1 units of the picture, to press on. */
  const segments = path.flatMap((subpath, s) =>
    Array.from({ length: segmentCount(subpath) }, (_, i) => {
      const curve = segmentOf(subpath, i);
      if (!curve) return [];
      const [a, b, c, d] = curve.map(toImage);
      return [
        {
          key: `${s}-${i}`,
          d: `M ${a.x} ${a.y} C ${b.x} ${b.y} ${c.x} ${c.y} ${d.x} ${d.y}`,
        },
      ];
    }).flat(),
  );

  return (
    <fieldset
      ref={areaRef}
      aria-label={t('{label} points', { label })}
      className="pointer-events-none absolute inset-0 z-10 m-0 min-w-0 border-0 p-0"
    >
      <svg
        aria-hidden="true"
        className="absolute inset-0 size-full overflow-visible"
        viewBox="0 0 1 1"
        preserveAspectRatio="none"
      >
        {segments.map(({ key, d }) => (
          <path
            key={key}
            d={d}
            fill="none"
            stroke="transparent"
            strokeWidth={14}
            vectorEffect="non-scaling-stroke"
            onPointerDown={addOnSegment}
            className="cursor-copy [pointer-events:stroke]"
          />
        ))}
        {grips.flatMap(({ point, s, p }) =>
          (['in', 'out'] as const).flatMap((part) => {
            const handle = point[part];
            if (!handle) return [];
            const from = toImage(point);
            const to = toImage(handle);
            return [
              <line
                key={`${s}-${p}-${part}`}
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                className="stroke-brand"
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
              />,
            ];
          }),
        )}
      </svg>
      {grips.map(({ point, s, p }) => (
        <div key={`${s}-${p}`} className="contents">
          {(['in', 'out'] as const).map((part) =>
            point[part] ? (
              <button
                key={part}
                type="button"
                aria-roledescription={t('curve handle')}
                aria-label={
                  part === 'in'
                    ? t(
                        '{label}, point {number}, incoming curve handle. Arrow keys move it.',
                        { label, number: p + 1 },
                      )
                    : t(
                        '{label}, point {number}, outgoing curve handle. Arrow keys move it.',
                        { label, number: p + 1 },
                      )
                }
                onPointerDown={startDrag({ subpath: s, point: p, part })}
                onKeyDown={onKeyDown({ subpath: s, point: p, part })}
                className="group pointer-events-auto absolute grid size-6 -translate-1/2 cursor-grab place-items-center rounded-full outline-none active:cursor-grabbing"
                style={percent(toImage(point[part] as PathXY))}
              >
                <span className="block size-2.5 rounded-full border-2 border-brand bg-white shadow-sm ring-brand group-focus-visible:ring-2" />
              </button>
            ) : null,
          )}
          <button
            type="button"
            aria-roledescription={t('anchor point')}
            aria-label={
              point.in || point.out
                ? t(
                    '{label}, point {number}, smooth. Drag to move, ⌥-click to switch corner and smooth, Delete to remove.',
                    { label, number: p + 1 },
                  )
                : t(
                    '{label}, point {number}, corner. Drag to move, ⌥-click to switch corner and smooth, Delete to remove.',
                    { label, number: p + 1 },
                  )
            }
            onPointerDown={startDrag({ subpath: s, point: p, part: 'anchor' })}
            onKeyDown={onKeyDown({ subpath: s, point: p, part: 'anchor' })}
            className="group pointer-events-auto absolute grid size-7 -translate-1/2 cursor-move place-items-center outline-none"
            style={percent(toImage(point))}
          >
            <span
              className={cn(
                'block size-3 border-2 border-brand bg-white shadow-sm ring-brand group-focus-visible:ring-2',
                point.in || point.out ? 'rounded-full' : 'rounded-[2px]',
              )}
            />
          </button>
        </div>
      ))}
    </fieldset>
  );
}
