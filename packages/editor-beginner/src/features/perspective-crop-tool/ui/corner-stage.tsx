'use client';

import {
  cn,
  follow,
  msg,
  type Photo,
  type ToolStageProps,
  translate,
  usePhotoStore,
  useShownPicture,
  useT,
} from '@photo/editor';
import { applyHomography, type Size, squareToQuad } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import { useEffect, useRef, useState } from 'react';

import { type Handle, moved, placeOf } from '../../../shared/lib/stage/corners';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { handleRoom, type Spot } from '../../../shared/lib/stage/handle-room';
import { useBox } from '../../../shared/lib/use/use-box';
import { useFinger } from '../../../shared/lib/use/use-finger';
import { useWholes } from '../../../shared/model/stage/whole';
import { OnPicture } from '../../../shared/ui/stage/drawn-line';
import { LineLoupe, type LoupeAt } from '../../../shared/ui/stage/loupe';
import { done, problemOf, putCorners, useInHand } from '../model/in-hand';

const CORNERS = [
  msg('Top left corner'),
  msg('Top right corner'),
  msg('Bottom right corner'),
  msg('Bottom left corner'),
];
const SIDES = [
  msg('Top edge'),
  msg('Right edge'),
  msg('Bottom edge'),
  msg('Left edge'),
];

const WHY = {
  crossed: msg('The edges would cross. Keep the corners in their order.'),
  flat: msg('The corners would be in one line. Keep them apart.'),
};

const HANDLES: Handle[] = [
  ...SIDES.map((_, at): Handle => ({ kind: 'side', at })),
  ...CORNERS.map((_, at): Handle => ({ kind: 'corner', at })),
];

const nameOf = ({ kind, at }: Handle) =>
  kind === 'corner' ? CORNERS[at] : SIDES[at];

/** How far a press goes before it is a drag, in CSS px. */
const SLOP = 3;
/** Parts of the grid inside, each way. */
const PARTS = 6;

const pathOf = (corners: readonly XY[], { width, height }: Size) =>
  `M${corners.map(({ x, y }) => `${x * width} ${y * height}`).join('L')}Z`;

/** The grid the corners make: where its lines are on the photo. */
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
 * The four corners on the photo, to drag, or to pick and then press where
 * they go; its edges move as one. A finger has what it hides shown large.
 */
export function CornerStage({ photoId, image }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Stage photo={photo} image={image} /> : null;
}

function Stage({ photo, image }: { photo: Photo; image: Size }) {
  const t = useT();
  const photoId = photo.id;
  const root = useRef<HTMLDivElement>(null);
  const box = useBox(root);
  const finger = useFinger();
  const { corners: put } = useInHand(photo);
  /** Where a drag has them; nothing is put there until it ends. */
  const [dragged, setDragged] = useState<XY[] | null>(null);
  /** The handle a press picked: the next press says where it goes. */
  const [picked, setPicked] = useState<Handle | null>(null);
  const [under, setUnder] = useState<LoupeAt | null>(null);
  const [fingered, setFingered] = useState(false);
  const whole = useWholes((s) =>
    s.whole?.photoId === photoId ? s.whole.picture : null,
  );
  const shown = useShownPicture(photoId, fingered && !whole);
  const picture = whole ?? shown;
  const corners = dragged ?? put;
  const problem = dragged && problemOf(photoId, dragged);

  // The arrows are its own from the start.
  useEffect(() => {
    root.current
      ?.querySelector<HTMLElement>('[data-corner="0"]')
      ?.focus({ preventScroll: true });
  }, []);

  const drop = (to: XY[], by?: string) => {
    const why = problemOf(photoId, to);
    if (why) toast.add({ type: 'info', title: translate(WHY[why]) });
    else putCorners(photoId, to, by);
  };

  const onDown = (handle: Handle) => (event: React.PointerEvent) => {
    const area = root.current;
    if (!area || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).focus({ preventScroll: true });
    const from = put;
    const press = { x: event.clientX, y: event.clientY };
    const touch = event.pointerType !== 'mouse';
    if (touch) setFingered(true);
    let to: XY[] | null = null;
    follow(event, {
      of: [],
      slop: SLOP,
      move: (e) => {
        const bounds = area.getBoundingClientRect();
        to = moved(from, handle, {
          x: (e.clientX - press.x) / bounds.width,
          y: (e.clientY - press.y) / bounds.height,
        });
        setDragged(to);
        if (!touch) return;
        const { x, y } = placeOf(to, handle);
        setUnder({ x, y, left: e.clientX, top: e.clientY, finger: true });
      },
      end: (finished, went) => {
        setDragged(null);
        setUnder(null);
        if (!finished) return;
        if (went && to) drop(to);
        else setPicked(handle);
      },
    });
  };

  /** A press beside the handles: where the picked one goes. */
  const onPress = (event: React.PointerEvent) => {
    const area = root.current;
    if (!area || !picked || event.button !== 0) return;
    const bounds = area.getBoundingClientRect();
    const at = placeOf(put, picked);
    drop(
      moved(put, picked, {
        x: (event.clientX - bounds.left) / bounds.width - at.x,
        y: (event.clientY - bounds.top) / bounds.height - at.y,
      }),
    );
    setPicked(null);
  };

  const onKeyDown = (handle: Handle) => (event: React.KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      done(photoId);
      return;
    }
    const way = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }[event.key];
    if (!way || !box) return;
    event.preventDefault();
    // A pixel of the screen, or one of the photo when that is larger.
    const step = event.shiftKey ? 10 : 1;
    drop(
      moved(put, handle, {
        x: way[0] * step * Math.max(1 / box.width, 1 / image.width),
        y: way[1] * step * Math.max(1 / box.height, 1 / image.height),
      }),
      `${handle.kind} ${handle.at}`,
    );
  };

  const hit = finger ? 44 : 28;
  const spots: Spot[] = corners.map(({ x, y }) => ({
    x: x * (box?.width ?? 0),
    y: y * (box?.height ?? 0),
  }));
  const { pushed, sides } = handleRoom(
    spots,
    hit,
    (finger && box) || undefined,
  );

  return (
    <div
      ref={root}
      data-corner-stage=""
      className="absolute inset-0 touch-none select-none"
    >
      <div
        aria-hidden="true"
        // Past the photo's edge too: a corner goes as far as the photo does.
        className="absolute -inset-10"
        onPointerDown={onPress}
      />
      <OnPicture frame={image}>
        <path
          d={`M0 0H${image.width}V${image.height}H0Z${pathOf(corners, image)}`}
          fillRule="evenodd"
          className="fill-black/50"
        />
        <path
          d={gridOf(corners, image)}
          className="fill-none stroke-white/45 [vector-effect:non-scaling-stroke]"
        />
        <path
          d={pathOf(corners, image)}
          className={cn(
            'fill-none stroke-2 [vector-effect:non-scaling-stroke]',
            problem ? 'stroke-destructive' : 'stroke-white',
          )}
        />
      </OnPicture>
      {HANDLES.map((handle) => {
        const { kind, at } = handle;
        const { x, y } = placeOf(corners, handle);
        const corner = kind === 'corner';
        const aside = (corner ? pushed[at] : sides[at]) ?? { x: 0, y: 0 };
        const on = picked?.kind === kind && picked.at === at;
        const name = t(nameOf(handle));
        return (
          <button
            key={`${kind} ${at}`}
            type="button"
            data-corner={corner ? at : undefined}
            data-side={corner ? undefined : at}
            aria-pressed={on}
            aria-label={t('{name}. Arrow keys move it.', { name })}
            onPointerDown={onDown(handle)}
            onKeyDown={onKeyDown(handle)}
            onClick={(event) => {
              // Pressed by a key: picked, as a press picks it.
              if (event.detail === 0) setPicked(handle);
            }}
            style={{
              left: `calc(${x * 100}% + ${aside.x}px)`,
              top: `calc(${y * 100}% + ${aside.y}px)`,
              width: hit,
              height: hit,
            }}
            className={cn(
              'group absolute grid -translate-1/2 cursor-move place-items-center outline-none',
              !corner && !sides[at] && 'hidden',
            )}
          >
            <span
              aria-hidden="true"
              style={{ translate: `${-aside.x}px ${-aside.y}px` }}
              className={cn(
                'block rounded-full border border-black/30 bg-white shadow-sm group-focus-visible:ring-3 group-focus-visible:ring-brand group-aria-pressed:bg-brand',
                corner ? 'size-3.5' : 'size-2.5',
              )}
            />
          </button>
        );
      })}
      {under && picture ? (
        <LineLoupe
          picture={picture}
          at={under}
          line={{ d: pathOf(corners, image), frame: image }}
        />
      ) : null}
    </div>
  );
}
