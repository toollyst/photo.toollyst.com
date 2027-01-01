'use client';

import { turnOf } from '@photo/doc';
import {
  BRUSH_KEYS,
  boxOn,
  cn,
  flatAt,
  flatKey,
  follow,
  keyCommand,
  msg,
  type Photo,
  type ToolStageProps,
  useFinger,
  usePhotoStore,
  useT,
  useTools,
} from '@photo/editor';
import type { Rect, Size } from '@photo/engine';
import { useEffect, useRef, useState } from 'react';

import { TURN_CURSOR } from '../../../shared/lib/stage/cross-cursor';
import { handleRoom, type Spot } from '../../../shared/lib/stage/handle-room';
import { useBox } from '../../../shared/lib/use/use-box';
import { holdAngle, useFraming } from '../../../shared/model/framing';
import { useSeen } from '../../../shared/model/stage/seen';
import { OnPicture } from '../../../shared/ui/stage/drawn-line';
import { LineStage } from '../../../shared/ui/stage/line-stage';
import { LineLoupe, type LoupeAt } from '../../../shared/ui/stage/loupe';
import {
  HANDLES,
  type Handle,
  isCorner,
  movedBy,
  placeOf,
  resizedTo,
  type XY,
} from '../lib/frame';
import { guidePath, wayOf } from '../lib/guides';
import {
  levelAlong,
  putAngle,
  putFrame,
  turnShape,
  useCropHand,
  useCropped,
} from '../model/crop';
import { CROP_KEYS, nextGuide, nextWay, useGuide } from '../model/guide';

const NAMES = [
  msg('Top left corner'),
  msg('Top edge'),
  msg('Top right corner'),
  msg('Right edge'),
  msg('Bottom right corner'),
  msg('Bottom edge'),
  msg('Bottom left corner'),
  msg('Left edge'),
];

/** How far a press goes before it is a drag, in CSS px. */
const SLOP = 3;
/** A second press this soon after the first is one of a double press, not where to put what was picked. */
const TWICE_MS = 400;

/** What a press picked: the next one says where it goes. */
type Picked = { at: number | 'frame'; when: number };

const ARROWS: Readonly<Record<string, XY>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

const pathOf = (frame: Rect, { width, height }: Size) =>
  `M${frame.x * width} ${frame.y * height}h${frame.width * width}v${frame.height * height}h${-frame.width * width}Z`;

/**
 * The crop's frame on the photo: dragged whole or by its sides and corners,
 * or one of them picked by a press and put where the next one is, or moved
 * by the arrows. Dragged beside it, the photo turns, and a line drawn on it
 * levels the photo. A finger has what it hides shown large.
 */
export function CropStage({ photoId, image }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Stage photo={photo} image={image} /> : null;
}

/** Whether ⌘ or Ctrl is down: a line is drawn while it is. */
function useCommandDown(): boolean {
  const [down, setDown] = useState(false);
  useEffect(() => {
    const look = (event: KeyboardEvent | PointerEvent) =>
      setDown(event.metaKey || event.ctrlKey);
    const up = () => setDown(false);
    for (const type of ['keydown', 'keyup', 'pointermove'] as const) {
      window.addEventListener(type, look);
    }
    window.addEventListener('blur', up);
    return () => {
      for (const type of ['keydown', 'keyup', 'pointermove'] as const) {
        window.removeEventListener(type, look);
      }
      window.removeEventListener('blur', up);
    };
  }, []);
  return down;
}

/** The crop's own keys: its shape on its side, the guide, and which way that lies. */
function useCropKeys(photoId: string) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest('input, textarea, select, [contenteditable="true"]')
      ) {
        return;
      }
      const id = keyCommand(event);
      if (id === BRUSH_KEYS.swap.id) turnShape(photoId);
      else if (id === CROP_KEYS.guide.id) nextGuide();
      else if (id === CROP_KEYS.way.id) nextWay();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [photoId]);
}

function Stage({ photo, image }: { photo: Photo; image: Size }) {
  const t = useT();
  const photoId = photo.id;
  const root = useRef<HTMLDivElement>(null);
  const box = useBox(root);
  const finger = useFinger();
  const { shown: put, ratio, size } = useCropped(photo);
  const { angle } = turnOf(photo);
  /** Where a drag has it; nothing is put there until it ends. */
  const [dragged, setDragged] = useState<Rect | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [under, setUnder] = useState<LoupeAt | null>(null);
  const turning = useFraming((s) => s.angle !== null);
  const drawing = useCropHand((s) => s.drawing);
  const command = useCommandDown();
  const following = useTools((s) => s.following);
  // A line begun with the key down goes on once it is up.
  const [lining, setLining] = useState(false);
  const wanted = drawing || command;
  if (lining !== wanted && !following) setLining(wanted);
  useCropKeys(photoId);
  const frame = dragged ?? put;
  /** Width over height of the ratio in 0–1 of the photo; 0: any. */
  const held = ratio ? (ratio * image.height) / image.width : 0;
  const seen = useSeen(photo, under);
  /** Where the end of a line being drawn is. */
  const [along, setAlong] = useState<XY | null>(null);
  const seenAlong = useSeen(photo, along);

  const placeAt = (event: { clientX: number; clientY: number }): XY => {
    const bounds = root.current && boxOn(root.current);
    if (!bounds) return { x: 0, y: 0 };
    return {
      x: (flatAt(event).x - bounds.left) / bounds.width,
      y: (flatAt(event).y - bounds.top) / bounds.height,
    };
  };
  const putAt = (at: Picked['at'], to: XY, key?: string) => {
    const next =
      at === 'frame'
        ? movedBy(put, {
            x: to.x - put.x - put.width / 2,
            y: to.y - put.y - put.height / 2,
          })
        : resizedTo(put, HANDLES[at], to, held, size);
    putFrame(photoId, next, key);
  };

  const onDown = (at: Picked['at']) => (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).focus({ preventScroll: true });
    const press = placeAt(event);
    const from = put;
    const was = at === 'frame' ? null : placeOf(from, HANDLES[at]);
    const touch = event.pointerType !== 'mouse';
    let to: Rect | null = null;
    follow(event, {
      of: [],
      slop: SLOP,
      move: (e) => {
        const now = placeAt(e);
        const by = { x: now.x - press.x, y: now.y - press.y };
        if (at === 'frame' || !was) {
          to = movedBy(from, by);
          setDragged(to);
          return;
        }
        const handle = HANDLES[at];
        const place = { x: was.x + by.x, y: was.y + by.y };
        to = resizedTo(from, handle, place, held, size);
        setDragged(to);
        if (touch) {
          const { x, y } = placeOf(to, handle);
          setUnder({ x, y, left: e.clientX, top: e.clientY, finger: true });
        }
      },
      end: (finished, went) => {
        setDragged(null);
        setUnder(null);
        if (!finished) return;
        if (went) {
          if (to) putFrame(photoId, to);
          setPicked(null);
        } else if (at === 'frame' && picked) {
          onPlace(press);
        } else setPicked({ at, when: performance.now() });
      },
    });
  };

  /** A press beside what is picked: that goes there. */
  const onPlace = (to: XY) => {
    if (!picked) return;
    if (performance.now() - picked.when < TWICE_MS) return;
    putAt(picked.at, to);
    setPicked(null);
  };

  /** Beside the frame: a drag turns the photo about the frame's middle, a press puts there what is picked. */
  const onBeside = (event: React.PointerEvent) => {
    const bounds = root.current && boxOn(root.current);
    if (event.button !== 0 || !bounds) return;
    const press = placeAt(event);
    const middle = {
      x: bounds.left + (frame.x + frame.width / 2) * bounds.width,
      y: bounds.top + (frame.y + frame.height / 2) * bounds.height,
    };
    const wayTo = (at: { clientX: number; clientY: number }) =>
      (Math.atan2(flatAt(at).y - middle.y, flatAt(at).x - middle.x) * 180) /
      Math.PI;
    let last = wayTo(event);
    /** How far round the pointer has gone, past half a turn too. */
    let gone = 0;
    let to = angle;
    follow(event, {
      of: [],
      slop: SLOP,
      move: (e) => {
        const now = wayTo(e);
        gone += ((now - last + 540) % 360) - 180;
        last = now;
        to = Math.min(45, Math.max(-45, Math.round((angle + gone) * 10) / 10));
        holdAngle(to);
      },
      end: (finished, went) => {
        holdAngle(null);
        if (!finished) return;
        if (went) putAngle(photoId, to);
        else onPlace(press);
      },
    });
  };

  const onArrow = (at: Picked['at']) => (event: React.KeyboardEvent) => {
    const way = ARROWS[flatKey(event.key)];
    if (!way || !box) return;
    event.preventDefault();
    const key = `crop ${at}`;
    if (at === 'frame') {
      const by = event.shiftKey ? 0.1 : 0.01;
      const step = { x: way.x * by, y: way.y * by };
      if (event.altKey) {
        const handle: Handle = way.x ? [1, 0] : [0, 1];
        const { x, y } = placeOf(put, handle);
        putFrame(
          photoId,
          resizedTo(put, handle, { x: x + step.x, y: y + step.y }, held, size),
          key,
        );
      } else putFrame(photoId, movedBy(put, step), key);
      return;
    }
    // A pixel of the screen, or one of the photo when that is larger.
    const by = event.shiftKey ? 10 : 1;
    const { x, y } = placeOf(put, HANDLES[at]);
    putAt(
      at,
      {
        x: x + way.x * by * Math.max(1 / box.width, 1 / image.width),
        y: y + way.y * by * Math.max(1 / box.height, 1 / image.height),
      },
      key,
    );
  };

  const hit = finger ? 44 : 28;
  const across = box?.width ?? 0;
  const down = box?.height ?? 0;
  // The corners alone, clockwise: a side is between two of them.
  const corners: Spot[] = HANDLES.filter(isCorner).map((handle) => {
    const { x, y } = placeOf(frame, handle);
    return { x: x * across, y: y * down };
  });
  const { pushed, sides } = handleRoom(
    corners,
    hit,
    (finger && box) || undefined,
  );

  return (
    <div
      ref={root}
      data-crop-stage=""
      className="absolute inset-0 touch-none select-none"
    >
      <div
        aria-hidden="true"
        data-crop-beside=""
        // Past the photo's edge too, as far as there is room to turn it by.
        className="absolute -inset-[100vmax] touch-none"
        style={{ cursor: TURN_CURSOR }}
        onPointerDown={onBeside}
      />
      <OnPicture frame={image}>
        <path
          d={`M0 0H${image.width}V${image.height}H0Z${pathOf(frame, image)}`}
          fillRule="evenodd"
          className="fill-black/50"
        />
      </OnPicture>
      <button
        type="button"
        data-crop-frame=""
        aria-pressed={picked?.at === 'frame'}
        aria-roledescription={t('movable frame')}
        aria-label={t(
          '{label}. Arrow keys move it, Alt with arrow keys resizes it.',
          { label: t('{name} frame', { name: t('Crop') }) },
        )}
        onKeyDown={onArrow('frame')}
        onPointerDown={onDown('frame')}
        style={{
          left: `${frame.x * 100}%`,
          top: `${frame.y * 100}%`,
          width: `${frame.width * 100}%`,
          height: `${frame.height * 100}%`,
        }}
        className="absolute cursor-move outline-1 outline-white outline-solid focus-visible:outline-2 focus-visible:outline-brand aria-pressed:outline-2 aria-pressed:outline-brand"
      >
        <Guides
          across={(frame.width * image.width) / (frame.height * image.height)}
          turning={turning}
        />
      </button>
      {HANDLES.map((handle, at) => {
        const corner = isCorner(handle);
        // Among the corners, or the sides, alone.
        const k = Math.floor(at / 2);
        const aside = (corner ? pushed[k] : sides[k]) ?? { x: 0, y: 0 };
        const { x, y } = placeOf(frame, handle);
        return (
          <button
            key={NAMES[at]}
            type="button"
            data-crop-handle={at}
            aria-pressed={picked?.at === at}
            aria-label={t('{name}. Arrow keys move it.', {
              name: t(NAMES[at]),
            })}
            onPointerDown={onDown(at)}
            onKeyDown={onArrow(at)}
            onClick={(event) => {
              // Pressed by a key: picked, as a press picks it.
              if (event.detail === 0) setPicked({ at, when: 0 });
            }}
            style={{
              left: `calc(${x * 100}% + ${aside.x}px)`,
              top: `calc(${y * 100}% + ${aside.y}px)`,
              width: hit,
              height: hit,
            }}
            className={cn(
              'group absolute grid -translate-1/2 place-items-center outline-none',
              CURSOR[at % 4],
              !corner && !sides[k] && 'hidden',
            )}
          >
            <span
              aria-hidden="true"
              style={{ translate: `${-aside.x}px ${-aside.y}px` }}
              className={cn(
                'block rounded-full border border-black/30 bg-white shadow-sm group-focus-visible:ring-3 group-focus-visible:ring-brand group-aria-pressed:bg-brand',
                corner ? 'size-3' : 'size-2.5',
              )}
            />
          </button>
        );
      })}
      {under && seen ? (
        <LineLoupe
          picture={seen.picture}
          at={under}
          middle={seen.middle}
          line={{ d: pathOf(frame, image), frame: image }}
        />
      ) : null}
      {lining ? (
        <LineStage
          photoId={photoId}
          image={image}
          lines={[]}
          names={[]}
          seen={seenAlong}
          onUnder={setAlong}
          onDraw={(line) => levelAlong(photoId, line)}
          onMove={() => {}}
          onRemove={() => {}}
        />
      ) : null}
    </div>
  );
}

const CURSOR = [
  'cursor-nwse-resize',
  'cursor-ns-resize',
  'cursor-nesw-resize',
  'cursor-ew-resize',
];

/** What the crop is composed by; a grid while the photo turns, to see what is level by. */
function Guides({ across, turning }: { across: number; turning: boolean }) {
  const { guide, way } = useGuide();
  const shown = turning ? 'grid' : guide;
  const d = guidePath(shown, across);
  if (!d) return null;
  return (
    <svg
      aria-hidden="true"
      data-guide={shown}
      data-way={wayOf(shown, way) ? way : undefined}
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 size-full overflow-visible"
    >
      <path
        d={d}
        transform={wayOf(shown, way)}
        className="fill-none stroke-white/45 [vector-effect:non-scaling-stroke]"
      />
    </svg>
  );
}
