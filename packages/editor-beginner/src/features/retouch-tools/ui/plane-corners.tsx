'use client';

import {
  cn,
  follow,
  msg,
  translate,
  useShownPicture,
  useT,
} from '@photo/editor';
import { applyHomography, clamp, type Size, squareToQuad } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import { useRef, useState } from 'react';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { useFinger } from '../../../shared/lib/use/use-finger';
import { ARROWS } from '../../../shared/ui/key-cross';
import { OnPicture } from '../../../shared/ui/stage/drawn-line';
import { LineLoupe, type LoupeAt } from '../../../shared/ui/stage/loupe';
import { edgesOf } from '../model/plane';

const CORNERS = [
  msg('Top left corner'),
  msg('Top right corner'),
  msg('Bottom right corner'),
  msg('Bottom left corner'),
];

/** Parts of the grid inside, each way. */
const PARTS = 4;
/** A wall goes on past the photo: a corner this far too, in photos. */
const PAST = 1;

/** The corners with one moved by so much. */
const moved = (corners: readonly XY[], at: number, by: XY): XY[] =>
  corners.map((corner, k) =>
    k === at
      ? {
          x: clamp(corner.x + by.x, -PAST, 1 + PAST),
          y: clamp(corner.y + by.y, -PAST, 1 + PAST),
        }
      : corner,
  );

const pathOf = (corners: readonly XY[], { width, height }: Size) =>
  `M${corners.map(({ x, y }) => `${x * width} ${y * height}`).join('L')}Z`;

/** Its lines, as the plane has them: nearer to each other the farther they are. */
function gridOf(corners: readonly XY[], { width, height }: Size): string {
  const map = squareToQuad(corners.flatMap(({ x, y }) => [x, y]));
  if (!map) return '';
  const at = (s: number, t: number) => {
    const [x, y] = applyHomography(map, s, t);
    return `${x * width} ${y * height}`;
  };
  let d = '';
  for (let k = 1; k < PARTS; k++) {
    const part = k / PARTS;
    d += `M${at(part, 0)}L${at(part, 1)}M${at(0, part)}L${at(1, part)}`;
  }
  return d;
}

/**
 * The plane on the photo: its four corners to drag onto a wall or a floor,
 * and the grid they make. All but the corners is painted on as it is. A
 * finger has what it hides shown large.
 */
export function PlaneCorners({
  photoId,
  corners: put,
  frame,
  still = false,
  onPut,
}: {
  photoId: string;
  corners: readonly XY[];
  frame: Size;
  /** The hand paints: nothing of it is in the way. */
  still?: boolean;
  onPut: (corners: readonly XY[]) => void;
}) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const finger = useFinger();
  const [dragged, setDragged] = useState<readonly XY[] | null>(null);
  const [under, setUnder] = useState<LoupeAt | null>(null);
  const [fingered, setFingered] = useState(false);
  const picture = useShownPicture(photoId, fingered);
  const corners = dragged ?? put;
  const makesNone = !edgesOf(corners);

  const drop = (to: readonly XY[]) => {
    if (edgesOf(to)) onPut(to);
    else {
      toast.add({
        type: 'info',
        title: translate(
          'The edges would cross. Keep the corners in their order.',
        ),
      });
    }
  };
  const onDown = (at: number) => (event: React.PointerEvent) => {
    const area = root.current;
    if (!area || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).focus({ preventScroll: true });
    const press = { x: event.clientX, y: event.clientY };
    const touch = event.pointerType !== 'mouse';
    if (touch) setFingered(true);
    let to: readonly XY[] | null = null;
    follow(event, {
      of: [],
      move: (e) => {
        const bounds = area.getBoundingClientRect();
        to = moved(put, at, {
          x: (e.clientX - press.x) / bounds.width,
          y: (e.clientY - press.y) / bounds.height,
        });
        setDragged(to);
        if (!touch) return;
        const { x, y } = to[at];
        setUnder({ x, y, left: e.clientX, top: e.clientY, finger: true });
      },
      end: (finished) => {
        setDragged(null);
        setUnder(null);
        if (finished && to) drop(to);
      },
    });
  };
  const onKeyDown = (at: number) => (event: React.KeyboardEvent) => {
    const way = ARROWS[event.key];
    const box = root.current?.getBoundingClientRect();
    if (!way || !box) return;
    event.preventDefault();
    event.stopPropagation();
    // A pixel of the screen, or one of the photo when that is larger.
    const step = event.shiftKey ? 10 : 1;
    drop(
      moved(put, at, {
        x: way.x * step * Math.max(1 / box.width, 1 / frame.width),
        y: way.y * step * Math.max(1 / box.height, 1 / frame.height),
      }),
    );
  };

  const hit = finger ? 44 : 24;
  return (
    <div
      ref={root}
      data-plane-corners
      className={cn(
        'pointer-events-none absolute inset-0 select-none',
        still && 'opacity-40',
      )}
    >
      <OnPicture frame={frame}>
        {(['stroke-black/50 stroke-3', 'stroke-white'] as const).map(
          (line, i) => (
            <path
              key={line}
              d={`${pathOf(corners, frame)}${i ? gridOf(corners, frame) : ''}`}
              className={cn(
                'fill-none [vector-effect:non-scaling-stroke]',
                line,
                i && makesNone && 'stroke-destructive',
              )}
            />
          ),
        )}
      </OnPicture>
      {CORNERS.map((name, at) => {
        const { x, y } = corners[at];
        return (
          <button
            key={name}
            type="button"
            data-plane-corner={at}
            aria-label={t('{name}. Arrow keys move it.', { name: t(name) })}
            aria-roledescription={t('movable corner')}
            onPointerDown={onDown(at)}
            onKeyDown={onKeyDown(at)}
            style={{
              left: `${x * 100}%`,
              top: `${y * 100}%`,
              width: hit,
              height: hit,
            }}
            className={cn(
              'group absolute grid -translate-1/2 cursor-move touch-none place-items-center outline-none',
              !still && 'pointer-events-auto',
            )}
          >
            <span
              aria-hidden="true"
              className="block size-3 rounded-xs border border-black/40 bg-white shadow-sm group-focus-visible:ring-3 group-focus-visible:ring-brand"
            />
          </button>
        );
      })}
      {under && picture ? (
        <LineLoupe
          picture={picture}
          at={under}
          line={{ d: pathOf(corners, frame), frame }}
        />
      ) : null}
    </div>
  );
}
