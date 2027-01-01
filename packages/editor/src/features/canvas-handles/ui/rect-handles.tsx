'use client';

import { clamp, type Rect, type Size } from '@photo/engine';
import { useRef } from 'react';
import { follow } from '../../../entities/photo';
import { useT } from '../../../shared/i18n';
import { boxOn, flatAt, flatKey } from '../../../shared/lib/stage-turn';
import { cn } from '../../../shared/lib/utils';

type Handle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const HANDLES: Exclude<Handle, 'move'>[] = [
  'nw',
  'n',
  'ne',
  'e',
  'se',
  's',
  'sw',
  'w',
];

/** Where the fixed point sits inside the rect while a handle is dragged (0, ½ or 1). */
const ANCHORS: Record<Exclude<Handle, 'move'>, [number, number]> = {
  nw: [1, 1],
  n: [0.5, 1],
  ne: [0, 1],
  e: [0, 0.5],
  se: [0, 0],
  s: [0.5, 0],
  sw: [1, 0],
  w: [1, 0.5],
};

const POSITIONS: Record<Exclude<Handle, 'move'>, string> = {
  nw: 'top-0 left-0 cursor-nwse-resize',
  n: 'top-0 left-1/2 cursor-ns-resize',
  ne: 'top-0 left-full cursor-nesw-resize',
  e: 'top-1/2 left-full cursor-ew-resize',
  se: 'top-full left-full cursor-nwse-resize',
  s: 'top-full left-1/2 cursor-ns-resize',
  sw: 'top-full left-0 cursor-nesw-resize',
  w: 'top-1/2 left-0 cursor-ew-resize',
};

const MIN = 0.02;

/**
 * Where a frame may go: on the image, and as far past it as it is already,
 * where a crop left it.
 */
const roomOf = ({ x, y, width, height }: Rect) => ({
  left: Math.min(0, x),
  top: Math.min(0, y),
  right: Math.max(1, x + width),
  bottom: Math.max(1, y + height),
});

/** The frame moved so far, kept in its room. */
function moved(start: Rect, dx: number, dy: number): Rect {
  const { left, top, right, bottom } = roomOf(start);
  return {
    ...start,
    x: clamp(start.x + dx, left, right - start.width),
    y: clamp(start.y + dy, top, bottom - start.height),
  };
}

/**
 * Resizes around a fixed anchor so the rect stays inside its room. `ratio` is
 * width / height in 0–1 units; 0 means free.
 */
function resizeFrom(
  handle: Exclude<Handle, 'move'>,
  start: Rect,
  point: { x: number; y: number },
  ratio: number,
): Rect {
  const [fx, fy] = ANCHORS[handle];
  const ax = start.x + fx * start.width;
  const ay = start.y + fy * start.height;
  const drivesX = fx !== 0.5;
  const drivesY = fy !== 0.5;

  let width = drivesX ? (fx === 0 ? point.x - ax : ax - point.x) : start.width;
  let height = drivesY
    ? fy === 0
      ? point.y - ay
      : ay - point.y
    : start.height;

  // Largest size the anchor allows there.
  const { left, top, right, bottom } = roomOf(start);
  const room = (a: number, f: number, from: number, to: number) =>
    Math.min(
      f > 0 ? (a - from) / f : Number.POSITIVE_INFINITY,
      f < 1 ? (to - a) / (1 - f) : Number.POSITIVE_INFINITY,
    );
  let maxWidth = room(ax, fx, left, right);
  const maxHeight = room(ay, fy, top, bottom);

  if (ratio > 0) {
    if (drivesX && drivesY) width = Math.max(width, height * ratio);
    else if (drivesY) width = height * ratio;
    maxWidth = Math.min(maxWidth, maxHeight * ratio);
    width = clamp(width, MIN, maxWidth);
    height = width / ratio;
  } else {
    width = clamp(width, MIN, maxWidth);
    height = clamp(height, MIN, maxHeight);
  }
  return { x: ax - fx * width, y: ay - fy * height, width, height };
}

type RectHandlesProps = {
  rect: Rect;
  /** The image the rect is on, in pixels, to keep `aspect` true in pixels. */
  image: Size;
  /** Width / height in pixels. 0 is free. */
  aspect: number;
  label: string;
  onChange: (rect: Rect) => void;
  /**
   * `crop` dims what falls outside and shows thirds. `mask` is only an
   * outline, so the effect stays in view; `ellipse` draws the oval inside.
   */
  variant?: 'crop' | 'mask';
  ellipse?: boolean;
  /** It is in the column, which goes on showing the photo as it is while the frame is dragged. */
  live?: boolean;
};

/** A draggable frame with eight handles, e.g. for cropping. Arrow keys move it; Alt+arrows resize. */
export function RectHandles({
  rect,
  image,
  aspect,
  label,
  onChange,
  variant = 'crop',
  ellipse = false,
  live = false,
}: RectHandlesProps) {
  const t = useT();
  const areaRef = useRef<HTMLDivElement>(null);
  const ratio = aspect > 0 ? (aspect * image.height) / image.width : 0;

  const startDrag = (handle: Handle) => (event: React.PointerEvent) => {
    const area = areaRef.current;
    if (!area || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const bounds = boxOn(area);
    const start = rect;
    const origin = {
      x: (flatAt(event).x - bounds.left) / bounds.width,
      y: (flatAt(event).y - bounds.top) / bounds.height,
    };
    const move = (e: PointerEvent) => {
      const point = {
        x: (flatAt(e).x - bounds.left) / bounds.width,
        y: (flatAt(e).y - bounds.top) / bounds.height,
      };
      if (handle === 'move') {
        onChange(moved(start, point.x - origin.x, point.y - origin.y));
      } else {
        onChange(resizeFrom(handle, start, point, ratio));
      }
    };
    follow(event, { move, live });
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = event.shiftKey ? 0.1 : 0.01;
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
    if (event.altKey) {
      const handle = dx ? 'e' : 's';
      const corner = {
        x: rect.x + rect.width + dx,
        y: rect.y + rect.height + dy,
      };
      onChange(resizeFrom(handle, rect, corner, ratio));
    } else {
      onChange(moved(rect, dx, dy));
    }
  };

  return (
    <div ref={areaRef} className="absolute inset-0 touch-none select-none">
      <button
        type="button"
        aria-roledescription={t('movable frame')}
        aria-label={t(
          '{label}. Arrow keys move it, Alt with arrow keys resizes it.',
          { label },
        )}
        onKeyDown={onKeyDown}
        onPointerDown={startDrag('move')}
        className={cn(
          'absolute cursor-move outline-1 outline-white focus-visible:outline-2 focus-visible:outline-brand',
          variant === 'crop'
            ? 'shadow-[0_0_0_9999px_rgb(0_0_0/0.5)] outline-solid'
            : 'outline-dashed',
        )}
        style={{
          left: `${rect.x * 100}%`,
          top: `${rect.y * 100}%`,
          width: `${rect.width * 100}%`,
          height: `${rect.height * 100}%`,
        }}
      >
        {variant === 'crop' ? (
          // Rule-of-thirds guides.
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
          >
            <span className="absolute inset-y-0 left-1/3 w-px bg-white/45" />
            <span className="absolute inset-y-0 left-2/3 w-px bg-white/45" />
            <span className="absolute inset-x-0 top-1/3 h-px bg-white/45" />
            <span className="absolute inset-x-0 top-2/3 h-px bg-white/45" />
          </span>
        ) : ellipse ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[50%] border border-white shadow-[0_0_0_1px_rgb(0_0_0/0.35)]"
          />
        ) : null}
        {HANDLES.map((handle) => (
          <span
            key={handle}
            aria-hidden="true"
            onPointerDown={startDrag(handle)}
            className={cn(
              'absolute grid size-7 -translate-1/2 place-items-center',
              POSITIONS[handle],
            )}
          >
            <span
              className={cn(
                'block rounded-full border border-black/30 bg-white shadow-sm',
                handle.length === 2 ? 'size-3' : 'size-2.5',
              )}
            />
          </span>
        ))}
      </button>
    </div>
  );
}
