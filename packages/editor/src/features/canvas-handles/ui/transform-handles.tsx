'use client';

import {
  clampPlacement,
  cornersOnImage,
  fitAspect,
  isDistorted,
  moveCorner,
  type Placement,
  placementCss,
  placementLinear,
  placementOutline,
  type Size,
  type SnapScene,
} from '@photo/engine';
import { useRef, useState } from 'react';
import { follow } from '../../../entities/photo';
import { useT } from '../../../shared/i18n';
import { boxOn, flatAt, flatKey } from '../../../shared/lib/stage-turn';
import { cn } from '../../../shared/lib/utils';
import { goesFree, snapPlacement, snapSize } from '../lib/snap';
import { SnapMarks, type SnapMarksState } from './snap-marks';

type Resize = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

/** Which side of the box a handle pulls: −1, 0 or 1 on each axis. */
const SIGNS: Record<Resize, [number, number]> = {
  nw: [-1, -1],
  n: [0, -1],
  ne: [1, -1],
  e: [1, 0],
  se: [1, 1],
  s: [0, 1],
  sw: [-1, 1],
  w: [-1, 0],
};

const POSITIONS: Record<Resize, string> = {
  nw: 'top-0 left-0',
  n: 'top-0 left-1/2',
  ne: 'top-0 left-full',
  e: 'top-1/2 left-full',
  se: 'top-full left-full',
  s: 'top-full left-1/2',
  sw: 'top-full left-0',
  w: 'top-1/2 left-0',
};

/** Smallest box side, in screen pixels. */
const MIN_SIDE = 8;

type Point = { x: number; y: number };
/** A box in screen pixels of the drawing area: center, size, angle in radians. */
type Box = { cx: number; cy: number; w: number; h: number; angle: number };
type Area = { width: number; height: number };

type Gesture = 'move' | 'resize' | 'turn' | 'distort';
/** What a box keeps while it moves, sizes and turns: its slant, mirror, corners and warp. */
type Extras = Omit<Placement, 'x' | 'y' | 'width' | 'height' | 'rotation'>;
/** What a drag is changing, shown by the pointer while it lasts. */
type Readout = {
  gesture: Gesture;
  placement: Placement;
  at: Point;
  /** A dragged corner, in pixels of the image. */
  corner?: Point;
};

/** The numbers a drag changes, in pixels of the image when known. */
function readoutText({ gesture, placement, corner }: Readout, image?: Size) {
  if (gesture === 'turn') return `${Math.round(placement.rotation)}°`;
  if (corner) return `X ${Math.round(corner.x)} · Y ${Math.round(corner.y)} px`;
  const w = image?.width ?? 100;
  const h = image?.height ?? 100;
  const unit = image ? ' px' : '%';
  return gesture === 'move'
    ? `X ${Math.round(placement.x * w)} · Y ${Math.round(placement.y * h)}${unit}`
    : `W ${Math.round(placement.width * w)} · H ${Math.round(placement.height * h)}${unit}`;
}

const toBox = (p: Placement, area: Area): Box => ({
  cx: (p.x + p.width / 2) * area.width,
  cy: (p.y + p.height / 2) * area.height,
  w: p.width * area.width,
  h: p.height * area.height,
  angle: (p.rotation * Math.PI) / 180,
});

const fromBox = (box: Box, area: Area, extras: Extras): Placement =>
  clampPlacement({
    ...extras,
    x: (box.cx - box.w / 2) / area.width,
    y: (box.cy - box.h / 2) / area.height,
    width: box.w / area.width,
    height: box.h / area.height,
    rotation: (box.angle * 180) / Math.PI,
  });

/** The box's turn and slant on a vector (its mirror draws the same outline). */
const outlineMap = (angle: number, extras: Extras) =>
  placementLinear({
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    rotation: (angle * 180) / Math.PI,
    skewX: extras.skewX,
    skewY: extras.skewY,
  });

/** Turns (and slants) a vector, or with `back` undoes it. */
function turn(v: Point, angle: number, extras: Extras, back = false): Point {
  const [a, b, c, d] = outlineMap(angle, extras);
  if (!back) return { x: a * v.x + c * v.y, y: b * v.x + d * v.y };
  const det = a * d - b * c || 1;
  return {
    x: (d * v.x - c * v.y) / det,
    y: (-b * v.x + a * v.y) / det,
  };
}

/**
 * Resizes around the opposite side, which stays put, in the box's own turned
 * frame. Corners keep the proportions unless `free`.
 */
function resize(
  handle: Resize,
  start: Box,
  point: Point,
  free: boolean,
  extras: Extras,
  middle = false,
): Box {
  const [sx, sy] = SIGNS[handle];
  if (middle) {
    // Both sides go: as far from the middle, which stays put.
    const half = turn(
      { x: point.x - start.cx, y: point.y - start.cy },
      start.angle,
      extras,
      true,
    );
    let w = sx ? Math.max(MIN_SIDE, 2 * sx * half.x) : start.w;
    let h = sy ? Math.max(MIN_SIDE, 2 * sy * half.y) : start.h;
    if (sx && sy && !free) {
      const scale = Math.max(w / start.w, h / start.h);
      w = start.w * scale;
      h = start.h * scale;
    }
    return { ...start, w, h };
  }
  const anchorOffset = turn(
    { x: (-sx * start.w) / 2, y: (-sy * start.h) / 2 },
    start.angle,
    extras,
  );
  const anchor = { x: start.cx + anchorOffset.x, y: start.cy + anchorOffset.y };
  const local = turn(
    { x: point.x - anchor.x, y: point.y - anchor.y },
    start.angle,
    extras,
    true,
  );
  let w = sx ? Math.max(MIN_SIDE, sx * local.x) : start.w;
  let h = sy ? Math.max(MIN_SIDE, sy * local.y) : start.h;
  if (sx && sy && !free) {
    const scale = Math.max(w / start.w, h / start.h);
    w = start.w * scale;
    h = start.h * scale;
  }
  const centerOffset = turn(
    { x: (sx * w) / 2, y: (sy * h) / 2 },
    start.angle,
    extras,
  );
  return {
    ...start,
    w,
    h,
    cx: anchor.x + centerOffset.x,
    cy: anchor.y + centerOffset.y,
  };
}

/**
 * Moves the box, landing it on what `scene` holds (in the image's pixels,
 * `image` big, shown `area` big).
 */
function move(
  start: Box,
  dx: number,
  dy: number,
  area: Area,
  image: Size,
  scene: SnapScene | null,
  extras: Extras,
): { box: Box; guides: SnapMarksState | null } {
  const box = { ...start, cx: start.cx + dx, cy: start.cy + dy };
  if (scene === null) return { box, guides: null };
  const snapped = snapPlacement(
    fromBox(box, area, extras),
    scene,
    image,
    area.width / image.width,
  );
  const landed = toBox(snapped.placement, area);
  return {
    box: { ...box, cx: landed.cx, cy: landed.cy },
    guides: snapped.marks,
  };
}

type TransformHandlesProps = {
  placement: Placement;
  /**
   * Width / height, in pixels, of the picture the box holds whole, e.g. a
   * logo. The box takes its shape and always resizes in proportion. 0 is free.
   */
  aspect?: number;
  /** The image the box is on, in pixels, to keep `aspect` true. */
  image?: Size;
  /**
   * It draws a picture (image, Pixels): ⌘- or Ctrl-dragging a corner puts
   * that corner of the picture anywhere (perspective, as Photoshop's
   * Distort). Once bent, its corners show and drag the same way.
   */
  bends?: boolean;
  /**
   * What a box moved or sized lands on, in the image's pixels (doc's
   * `snapSceneOf`), read once as a drag begins: guides, other layers,
   * artboards, the grid. Left out, the image's middle and edges; null,
   * nothing. ⌘ held lands on nothing.
   */
  snap?: (() => SnapScene | null) | null;
  label: string;
  onChange: (placement: Placement) => void;
  /**
   * It is the edge of what is selected, not a layer: ⇧ moves it level,
   * upright or at 45°, and the arrow keys go by a pixel, with ⇧ by ten.
   */
  edge?: boolean;
  /** A drag began, or ended (`done` false: called off). */
  onDrag?: (on: boolean, done: boolean) => void;
};

/** The nearest of level, upright and the two slants. */
function straight(dx: number, dy: number): [number, number] {
  const way = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  const far = dx * Math.cos(way) + dy * Math.sin(way);
  return [far * Math.cos(way), far * Math.sin(way)];
}

/**
 * A box to move, resize and turn an overlay on the canvas, drawn over the
 * result. Arrow keys move it, Alt with arrow keys resizes it, [ and ] turn it.
 * A slanted or mirrored box keeps its slant and mirror; a picture's corners
 * are ⌘-dragged into perspective. ⌥ sizes it from its middle.
 */
export function TransformHandles({
  placement: stored,
  aspect = 0,
  image,
  bends = false,
  snap,
  label,
  onChange,
  edge = false,
  onDrag,
}: TransformHandlesProps) {
  const t = useT();
  const bent = isDistorted(stored);
  // A bent picture fills its box, whatever its shape.
  const keepShape = aspect > 0 && !!image && !bent;
  // The box as drawn: the stored one, shrunk to the picture's shape.
  const placement: Placement =
    keepShape && image
      ? { ...stored, ...fitAspect(stored, aspect, image) }
      : stored;
  // The image's pixels (a square while it is not known).
  const frame = image ?? { width: 1, height: 1 };
  const {
    x: _x,
    y: _y,
    width: _w,
    height: _h,
    rotation: _r,
    ...extras
  } = placement;
  const areaRef = useRef<HTMLDivElement>(null);
  /** What the drag there is lands on. */
  const scene = useRef<SnapScene | null>(null);
  const [guides, setGuides] = useState<SnapMarksState | null>(null);
  const [readout, setReadout] = useState<Readout | null>(null);

  const drag =
    (
      gesture: Gesture,
      update: (
        start: Box,
        point: Point,
        origin: Point,
        event: PointerEvent,
      ) => Box | { box: Box; guides: SnapMarksState | null },
    ) =>
    (event: React.PointerEvent) => {
      const areaElement = areaRef.current;
      if (!areaElement || event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const bounds = boxOn(areaElement);
      const area = { width: bounds.width, height: bounds.height };
      const start = toBox(placement, area);
      const at = (e: { clientX: number; clientY: number }) => ({
        x: flatAt(e).x - bounds.left,
        y: flatAt(e).y - bounds.top,
      });
      const origin = at(event);
      const onMove = (e: PointerEvent) => {
        const point = at(e);
        const next = update(start, point, origin, e);
        const box = 'box' in next ? next.box : next;
        setGuides('guides' in next ? next.guides : null);
        const placement = fromBox(box, area, extras);
        setReadout({ gesture, placement, at: point });
        onChange(placement);
      };
      scene.current =
        snap === undefined ? { canvas: image ?? area } : (snap?.() ?? null);
      onDrag?.(true, false);
      follow(event, {
        of: edge ? [] : undefined,
        move: onMove,
        end: (done) => {
          setGuides(null);
          setReadout(null);
          onDrag?.(false, done);
        },
      });
    };

  const area = () => {
    const bounds = areaRef.current && boxOn(areaRef.current);
    return { width: bounds?.width || 1, height: bounds?.height || 1 };
  };

  const startMove = drag('move', (start, point, origin, e) => {
    const shown = area();
    const size = image ?? shown;
    const by = [point.x - origin.x, point.y - origin.y] as const;
    const [dx, dy] = edge && e.shiftKey ? straight(...by) : by;
    return move(
      start,
      dx,
      dy,
      shown,
      size,
      (edge && e.shiftKey) || goesFree(e) ? null : scene.current,
      extras,
    );
  });
  const startResize = (handle: Resize) =>
    drag('resize', (start, point, _origin, e) => {
      const free = !keepShape && e.shiftKey;
      const box = resize(handle, start, point, free, extras, e.altKey);
      // A side of a turned or slanted box is not upright: none to land.
      const upright =
        placement.rotation % 360 === 0 && !extras.skewX && !extras.skewY;
      if (!scene.current || !upright || goesFree(e)) return box;
      const shown = area();
      const size = image ?? shown;
      const { rect, marks } = snapSize(
        fromBox(box, shown, {}),
        SIGNS[handle],
        { keep: !free, centered: e.altKey },
        scene.current,
        size,
        shown.width / size.width,
      );
      const landed = toBox({ ...rect, rotation: 0 }, shown);
      return { box: { ...landed, angle: box.angle }, guides: marks };
    });

  /**
   * Drags the picture's corner `index` (0 top left, clockwise) to the
   * pointer, the others staying: perspective, one undo per drag.
   */
  const startDistort = (index: number) => (event: React.PointerEvent) => {
    const areaElement = areaRef.current;
    if (!areaElement || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const bounds = boxOn(areaElement);
    const size = image ?? { width: bounds.width, height: bounds.height };
    // Bending starts from the box as drawn: a picture kept whole is its box.
    const start = placement;
    const onMove = (e: PointerEvent) => {
      const at = { x: flatAt(e).x - bounds.left, y: flatAt(e).y - bounds.top };
      const next = moveCorner(
        start,
        index,
        { x: at.x / bounds.width, y: at.y / bounds.height },
        size,
      );
      if (!next) return;
      setReadout({
        gesture: 'distort',
        placement: next,
        at,
        corner: {
          x: (at.x / bounds.width) * size.width,
          y: (at.y / bounds.height) * size.height,
        },
      });
      onChange(clampPlacement(next));
    };
    follow(event, { move: onMove, end: () => setReadout(null) });
  };

  /** The picture corner nearest a box corner handle, for ⌘-dragging it. */
  const cornerAt = (handle: Resize) => {
    const [sx, sy] = SIGNS[handle];
    // Handles are drawn unmirrored; the picture's corners are mirrored.
    const hx = placement.flipX ? (1 - sx) / 2 : (sx + 1) / 2;
    const hy = placement.flipY ? (1 - sy) / 2 : (sy + 1) / 2;
    const quad = placement.corners ?? [0, 0, 1, 0, 1, 1, 0, 1];
    let best = 0;
    let far = Infinity;
    for (let i = 0; i < 4; i++) {
      const d = Math.hypot(quad[i * 2] - hx, quad[i * 2 + 1] - hy);
      if (d < far) {
        far = d;
        best = i;
      }
    }
    return best;
  };
  const onCorner = (handle: Resize) => {
    const sizing = startResize(handle);
    return (event: React.PointerEvent) =>
      bends && handle.length === 2 && (event.metaKey || event.ctrlKey)
        ? startDistort(cornerAt(handle))(event)
        : sizing(event);
  };
  const startTurn = drag('turn', (start, point, _origin, e) => {
    let degrees =
      (Math.atan2(point.y - start.cy, point.x - start.cx) * 180) / Math.PI + 90;
    const nearest =
      Math.round(degrees / (e.shiftKey ? 15 : 90)) * (e.shiftKey ? 15 : 90);
    if (e.shiftKey || Math.abs(degrees - nearest) <= 4) degrees = nearest;
    return { ...start, angle: (degrees * Math.PI) / 180 };
  });

  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = event.shiftKey ? 0.1 : 0.01;
    // With Shift, [ and ] arrive as { and } on most layouts.
    const turning = ['[', ']', '{', '}'].indexOf(event.key);
    if (turning >= 0) {
      event.preventDefault();
      const by = (turning % 2 ? 1 : -1) * (event.shiftKey ? 15 : 1);
      onChange(
        clampPlacement({ ...placement, rotation: placement.rotation + by }),
      );
      return;
    }
    const stepX = edge ? (event.shiftKey ? 10 : 1) / frame.width : step;
    const stepY = edge ? (event.shiftKey ? 10 : 1) / frame.height : step;
    const dx =
      flatKey(event.key) === 'ArrowRight'
        ? stepX
        : flatKey(event.key) === 'ArrowLeft'
          ? -stepX
          : 0;
    const dy =
      flatKey(event.key) === 'ArrowDown'
        ? stepY
        : flatKey(event.key) === 'ArrowUp'
          ? -stepY
          : 0;
    if (!dx && !dy) return;
    event.preventDefault();
    onChange(
      clampPlacement(
        event.altKey && keepShape
          ? {
              ...placement,
              width: placement.width + (dx || dy),
              height:
                placement.height +
                ((dx || dy) * placement.height) / placement.width,
            }
          : event.altKey
            ? {
                ...placement,
                width: placement.width + dx,
                height: placement.height + dy,
              }
            : { ...placement, x: placement.x + dx, y: placement.y + dy },
      ),
    );
  };

  // The far edges of what shows: the picture's, or the stage's when zoomed in.
  const drawn = areaRef.current;
  const shown = readout && drawn ? drawn.closest('[data-stage]') : null;
  const [right, bottom] =
    drawn && shown
      ? (() => {
          const own = boxOn(drawn);
          const stage = boxOn(shown);
          return [
            Math.min(drawn.clientWidth, stage.right - own.left),
            Math.min(drawn.clientHeight, stage.bottom - own.top),
          ];
        })()
      : [drawn?.clientWidth ?? 0, drawn?.clientHeight ?? 0];
  const flipX = !!readout && readout.at.x > right - 140;
  const flipY = !!readout && readout.at.y > bottom - 40;

  return (
    <div
      ref={areaRef}
      className="pointer-events-none absolute inset-0 touch-none select-none"
    >
      <SnapMarks marks={guides} />
      {readout ? (
        <span
          aria-hidden="true"
          className="stage-upright absolute z-10 rounded-md bg-foreground/85 px-1.5 py-0.5 font-mono text-2xs whitespace-nowrap text-background tabular-nums shadow-sm"
          style={{
            // Past the pointer, or before it near the far edges, so it stays on the stage.
            left: `${readout.at.x + (flipX ? -16 : 16)}px`,
            top: `${readout.at.y + (flipY ? -16 : 16)}px`,
            transform: `translate(${flipX ? '-100%' : '0'}, ${flipY ? '-100%' : '0'})`,
          }}
        >
          {readoutText(readout, image)}
        </span>
      ) : null}
      <button
        type="button"
        aria-roledescription={t('movable box')}
        aria-label={t(
          '{label}. Arrow keys move it, Alt with arrow keys resizes it, [ and ] turn it.',
          { label },
        )}
        onKeyDown={onKeyDown}
        onPointerDown={startMove}
        className="pointer-events-auto absolute cursor-move shadow-[0_0_0_1px_rgb(0_0_0/0.35)] outline-1 outline-white outline-solid focus-visible:outline-2 focus-visible:outline-brand"
        style={{
          left: `${placement.x * 100}%`,
          top: `${placement.y * 100}%`,
          width: `${placement.width * 100}%`,
          height: `${placement.height * 100}%`,
          transform: placementCss(placement),
        }}
      >
        {/* The turn handle, on a short stem above the top edge. */}
        <span
          aria-hidden="true"
          className="absolute bottom-full left-1/2 h-6 w-px -translate-x-1/2 bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.25)]"
        />
        <span
          aria-hidden="true"
          onPointerDown={startTurn}
          className="absolute bottom-full left-1/2 grid size-7 -translate-x-1/2 -translate-y-4 cursor-grab place-items-center"
        >
          <span className="block size-3 rounded-full border border-black/30 bg-white shadow-sm" />
        </span>
        {(Object.keys(SIGNS) as Resize[])
          // A picture kept whole resizes from its corners only.
          .filter((handle) => !keepShape || handle.length === 2)
          .map((handle) => (
            <span
              key={handle}
              aria-hidden="true"
              onPointerDown={onCorner(handle)}
              className={cn(
                'absolute grid size-7 -translate-1/2 cursor-pointer place-items-center',
                POSITIONS[handle],
              )}
            >
              <span
                className={cn(
                  'block border border-black/30 bg-white shadow-sm',
                  handle.length === 2 ? 'size-2.5' : 'size-2',
                )}
              />
            </span>
          ))}
      </button>
      {bent ? (
        // What a bent picture covers, and (in perspective) its corners to drag.
        <svg
          aria-hidden="true"
          className="absolute inset-0 size-full overflow-visible"
          viewBox="0 0 1 1"
          preserveAspectRatio="none"
        >
          <polygon
            points={placementOutline(placement, frame)
              .map(([x, y]) => `${x / frame.width},${y / frame.height}`)
              .join(' ')}
            fill="none"
            stroke="white"
            strokeWidth={1}
            strokeDasharray="4 3"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      ) : null}
      {bends && placement.corners && !placement.warp
        ? [0, 1, 2, 3].map((index) => {
            const corners = cornersOnImage(placement, frame);
            return (
              <span
                key={index}
                aria-hidden="true"
                data-testid="perspective-corner"
                onPointerDown={startDistort(index)}
                className="pointer-events-auto absolute grid size-7 -translate-1/2 cursor-crosshair place-items-center"
                style={{
                  left: `${corners[index * 2] * 100}%`,
                  top: `${corners[index * 2 + 1] * 100}%`,
                }}
              >
                <span className="block size-2.5 rounded-full border border-black/30 bg-white shadow-sm" />
              </span>
            );
          })
        : null}
    </div>
  );
}
