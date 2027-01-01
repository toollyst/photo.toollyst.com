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
import { follow } from '../../../entities/photo';
import { useT } from '../../../shared/i18n';
import { boxOn, flatAt, flatKey } from '../../../shared/lib/stage-turn';
import { cn } from '../../../shared/lib/utils';
import {
  isRound,
  type PathPlace,
  pointAt,
  shifted,
  turnPoint,
  withPoint,
} from '../lib/path-points';

type Grip = PathPlace & { part: 'anchor' | 'in' | 'out' };

type PathHandlesProps = {
  path: PathData;
  /** The layer's box the path sits in. */
  placement: Placement;
  /** The picture the box is on, in pixels. */
  image: Size;
  label: string;
  /** Where a place of the picture (0–1) stands on the stage: past its edge, at it. */
  shown?: (place: PathXY) => PathXY;
  /** A line left with too few points to be one goes, while there is another. */
  linesGo?: boolean;
  /** The point looked at, filled. */
  picked?: PathPlace | null;
  onPick?: (place: PathPlace) => void;
  /** `once`: an undo of its own, not one with the change before it. */
  onChange: (path: PathData, once?: boolean) => void;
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
 * close as one segment can); arrow keys nudge it. Press a segment to add a
 * point there, the curve keeping its shape, and drag it on.
 */
export function PathHandles({
  path,
  placement,
  image,
  label,
  shown = (place) => place,
  linesGo = false,
  picked,
  onPick,
  onChange,
}: PathHandlesProps) {
  const t = useT();
  const areaRef = useRef<HTMLFieldSetElement>(null);
  const toImage = (point: PathXY) => boxToImage(point, placement, image);
  const toBox = (point: PathXY) => imageToBox(point, placement, image);

  /** Where a pointer is, in the path's own box. */
  const under = (area: HTMLElement) => {
    const bounds = boxOn(area);
    return (e: { clientX: number; clientY: number }) =>
      toBox({
        x: (flatAt(e).x - bounds.left) / bounds.width,
        y: (flatAt(e).y - bounds.top) / bounds.height,
      });
  };

  const startDrag = (grip: Grip) => (event: React.PointerEvent) => {
    const area = areaRef.current;
    if (!area || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const anchor = pointAt(path, grip);
    if (!anchor) return;
    if (event.altKey && grip.part === 'anchor') {
      // ⌥-click: a corner becomes smooth, a smooth point a corner.
      onChange(turnPoint(path, grip), true);
      return;
    }
    (event.currentTarget as HTMLElement).focus();
    const at = under(area);
    const start = at(event);
    // One past the stage's edge comes from where it stands.
    const stands = toBox(shown(toImage(anchor)));
    const move = (e: PointerEvent) => {
      const now = at(e);
      if (grip.part === 'anchor') {
        const dx = stands.x - anchor.x + now.x - start.x;
        const dy = stands.y - anchor.y + now.y - start.y;
        onChange(withPoint(path, grip, () => shifted(anchor, dx, dy)));
        return;
      }
      const other = grip.part === 'in' ? 'out' : 'in';
      onChange(
        withPoint(path, grip, (point) => ({
          ...point,
          [grip.part]: now,
          // The other side follows, so the curve stays smooth.
          ...(point[other] && !e.altKey ? { [other]: mirror(now, point) } : {}),
        })),
      );
    };
    follow(event, { move });
  };

  const onKeyDown = (grip: Grip) => (event: React.KeyboardEvent) => {
    if (
      grip.part === 'anchor' &&
      (event.key === 'Delete' || event.key === 'Backspace')
    ) {
      const points = path[grip.subpath]?.points ?? [];
      // A path keeps two points at least; fewer is nothing to draw.
      if (points.length <= 2) {
        if (!linesGo) return;
        // The last line stays, and so does the layer it is of.
        event.preventDefault();
        event.stopPropagation();
        if (path.length > 1) {
          onChange(
            path.filter((_, s) => s !== grip.subpath),
            true,
          );
        }
        return;
      }
      event.preventDefault();
      const next = deletePoint(path, grip.subpath, grip.point);
      if (next) onChange(next, true);
      return;
    }
    const step = event.shiftKey ? 0.05 : 0.005;
    const dx =
      flatKey(event.key) === 'ArrowRight'
        ? step
        : flatKey(event.key) === 'ArrowLeft'
          ? -step
          : 0;
    const dy =
      flatKey(event.key) === 'ArrowDown'
        ? step
        : flatKey(event.key) === 'ArrowUp'
          ? -step
          : 0;
    if (!dx && !dy) return;
    event.preventDefault();
    event.stopPropagation();
    onChange(
      withPoint(path, grip, (point) => {
        if (grip.part === 'anchor') return shifted(point, dx, dy);
        const handle = point[grip.part];
        return handle
          ? { ...point, [grip.part]: { x: handle.x + dx, y: handle.y + dy } }
          : point;
      }),
    );
  };

  const grips = path.flatMap((subpath, s) =>
    subpath.points.map((point, p) => ({ point, s, p })),
  );

  /** A press on a segment: a point there, the curve keeping its shape, dragged on from there. */
  const addOnSegment = (event: React.PointerEvent) => {
    const area = areaRef.current;
    if (!area || event.button !== 0 || event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    const at = under(area);
    const start = at(event);
    const hit = nearestOnPath(path, start, (point) => {
      const placed = toImage(point);
      return { x: placed.x * image.width, y: placed.y * image.height };
    });
    const next = hit && addPoint(path, hit.subpath, hit.segment, hit.t);
    if (!next) return;
    const place = { subpath: hit.subpath, point: hit.segment + 1 };
    const added = pointAt(next, place);
    if (!added) return;
    follow(event, {
      start: () => {
        onChange(next);
        onPick?.(place);
      },
      move: (e) => {
        const now = at(e);
        onChange(
          withPoint(next, place, () =>
            shifted(added, now.x - start.x, now.y - start.y),
          ),
        );
      },
      // The keyboard goes on with it: ⌫ takes the point, not the layer.
      end: () =>
        areaRef.current
          ?.querySelector<HTMLElement>(
            `[data-point="${place.subpath}-${place.point}"]`,
          )
          ?.focus({ preventScroll: true }),
    });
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
                className="group pointer-events-auto absolute grid size-6 -translate-1/2 cursor-grab touch-none place-items-center rounded-full outline-none active:cursor-grabbing pointer-coarse:size-11"
                style={percent(shown(toImage(point[part] as PathXY)))}
              >
                <span className="block size-2.5 rounded-full border-2 border-brand bg-white shadow-sm ring-brand group-focus-visible:ring-2" />
              </button>
            ) : null,
          )}
          <button
            type="button"
            aria-roledescription={t('anchor point')}
            aria-label={
              isRound(point)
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
            onFocus={() => onPick?.({ subpath: s, point: p })}
            data-point={`${s}-${p}`}
            className="group pointer-events-auto absolute grid size-7 -translate-1/2 cursor-move touch-none place-items-center outline-none pointer-coarse:size-11"
            style={percent(shown(toImage(point)))}
          >
            <span
              className={cn(
                'block size-3 border-2 border-brand shadow-sm ring-brand group-focus-visible:ring-2',
                isRound(point) ? 'rounded-full' : 'rounded-xs',
                picked?.subpath === s && picked.point === p
                  ? 'bg-brand ring-1 ring-white'
                  : 'bg-white',
              )}
            />
          </button>
        </div>
      ))}
    </fieldset>
  );
}
