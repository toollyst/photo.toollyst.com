'use client';

import type { Step } from '@photo/doc';
import {
  follow,
  type Photo,
  type ToolStageProps,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { turnedBy } from '@photo/engine';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useRef,
} from 'react';

import { pictureUnder, type XY } from '../../../shared/lib/stage/drag-on-stage';
import { useStageFocus } from '../../../shared/lib/stage/stage-places';
import { useFinger } from '../../../shared/lib/use/use-finger';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { ARROWS } from '../../../shared/ui/key-cross';
import {
  placeOfSolid,
  propsOfStep,
  putTurn,
  type SolidPlace,
  solidStep,
  turnOf,
} from '../model/solid';

/** The ring is this much further out than the object reaches. */
const ROOM = 1.3;
/** A ring is at least so wide on the screen. */
const LEAST = 128;
const DEGREES = 180 / Math.PI;
/** With ⇧ the ring goes by so many degrees. */
const NOTCH = 15;

/** The 3D object selected, turned by hand: dragged it rolls, by the ring round it it spins. */
export function TurnStage({ photoId }: Pick<ToolStageProps, 'photoId'>) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const step = photo && solidStep(photo);
  const place = photo && step ? placeOfSolid(photo, step) : null;
  return photo && step && place ? (
    <Turned photo={photo} step={step} place={place} />
  ) : null;
}

function Turned({
  photo,
  step,
  place,
}: {
  photo: Photo;
  step: Step;
  place: SolidPlace;
}) {
  const t = useT();
  const frame = useFrame(photo.id);
  const finger = useFinger();
  const root = useRef<HTMLButtonElement>(null);
  useStageFocus(root);
  const now = turnOf(propsOfStep(step));
  const { center, radius, toBox, mirrored } = place;

  /** The photo on the screen, and how many of its pixels one there is. */
  const shown = () => {
    const box = pictureUnder(
      root.current ?? document.body,
    ).getBoundingClientRect();
    return { box, px: frame.width / (box.width || 1) };
  };

  const roll = (event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const press = { x: event.clientX, y: event.clientY };
    const { px } = shown();
    follow(event, {
      slop: 2,
      move: (e) => {
        const by = { x: e.clientX - press.x, y: e.clientY - press.y };
        // One way at a time.
        if (e.shiftKey) by[Math.abs(by.x) > Math.abs(by.y) ? 'y' : 'x'] = 0;
        const on = toBox({ x: by.x * px, y: by.y * px });
        // What is nearest the eye goes along with the hand.
        putTurn(
          photo.id,
          step.id,
          turnedBy(
            now,
            [-on.y, on.x, 0],
            (Math.hypot(on.x, on.y) / Math.max(radius, 60 * px)) * DEGREES,
          ),
          true,
        );
      },
    });
  };

  const spin = (event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as Element).closest<HTMLElement>('[tabindex]')?.focus({
      preventScroll: true,
    });
    const { box } = shown();
    const middle: XY = {
      x: box.left + (center.x / frame.width) * box.width,
      y: box.top + (center.y / frame.height) * box.height,
    };
    const angleOf = (e: { clientX: number; clientY: number }) =>
      Math.atan2(e.clientY - middle.y, e.clientX - middle.x) * DEGREES;
    let last = angleOf(event);
    let all = 0;
    follow(event, {
      slop: 2,
      move: (e) => {
        const at = angleOf(e);
        // The short way round from where it was.
        all += ((at - last + 540) % 360) - 180;
        last = at;
        const by = e.shiftKey ? Math.round(all / NOTCH) * NOTCH : all;
        putTurn(
          photo.id,
          step.id,
          turnedBy(now, [0, 0, 1], mirrored ? -by : by),
          true,
        );
      },
    });
  };

  const onKey = (ring: boolean) => (event: ReactKeyboardEvent) => {
    const way = ARROWS[event.key];
    if (!way) return;
    event.preventDefault();
    event.stopPropagation();
    const by = event.shiftKey ? 10 : 1;
    if (ring) {
      const round = way.x || -way.y;
      putTurn(
        photo.id,
        step.id,
        turnedBy(now, [0, 0, mirrored ? -round : round], by),
      );
      return;
    }
    const on = toBox(way);
    putTurn(photo.id, step.id, turnedBy(now, [-on.y, on.x, 0], by));
  };

  const hit = finger ? 44 : 22;
  return (
    <>
      <button
        ref={root}
        type="button"
        data-turn-stage
        aria-label={t('Drag to turn it. Arrow keys turn it too.')}
        className="absolute -inset-[100vmax] cursor-grab touch-none appearance-none bg-transparent outline-none select-none active:cursor-grabbing"
        onPointerDown={roll}
        onKeyDown={onKey(false)}
      />
      <div
        role="slider"
        tabIndex={0}
        data-turn-ring
        aria-label={t('Spin it')}
        aria-valuemin={-180}
        aria-valuemax={180}
        aria-valuenow={Math.round(now.z)}
        aria-valuetext={`${Math.round(now.z)}°`}
        onKeyDown={onKey(true)}
        style={{
          left: `${(center.x / frame.width) * 100}%`,
          top: `${(center.y / frame.height) * 100}%`,
          width: `${((2 * radius * ROOM) / frame.width) * 100}%`,
          minWidth: LEAST,
        }}
        className="group pointer-events-none absolute aspect-square -translate-1/2 outline-none"
      >
        <svg
          aria-hidden="true"
          viewBox="-50 -50 100 100"
          className="absolute inset-0 size-full overflow-visible fill-none [&_*]:[vector-effect:non-scaling-stroke]"
        >
          <circle r="50" className="stroke-black/50 stroke-3" />
          <circle
            r="50"
            className="stroke-white group-focus-visible:stroke-brand group-focus-visible:stroke-3"
          />
          {/* How far it is spun. */}
          <g transform={`rotate(${mirrored ? -now.z : now.z})`}>
            <path
              d="M0 -50h0.001"
              className="stroke-black/50 stroke-15 [stroke-linecap:round] pointer-coarse:stroke-23"
            />
            <path
              d="M0 -50h0.001"
              className="stroke-13 stroke-white [stroke-linecap:round] pointer-coarse:stroke-21"
            />
          </g>
          <circle
            r="50"
            data-turn-ring-hit
            onPointerDown={spin}
            style={{ strokeWidth: hit, pointerEvents: 'stroke' }}
            className="cursor-alias touch-none stroke-transparent"
          />
        </svg>
      </div>
    </>
  );
}
