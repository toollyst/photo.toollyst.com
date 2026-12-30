'use client';

import {
  isTypingTarget,
  type Photo,
  setMaskHold,
  TransformHandles,
  type TurnedBox,
  useT,
} from '@photo/editor';
import type { Placement, Size } from '@photo/engine';
import { useEffect, useRef } from 'react';

import { SettledNumber } from '../../../shared/ui/settled-number';
import {
  type MaskFrom,
  maskFrom,
  putMask,
  useMaskBox,
} from '../model/mask-move';

const toPlacement = (
  { x, y, width, height, angle }: TurnedBox,
  frame: Size,
): Placement => ({
  x: x / frame.width,
  y: y / frame.height,
  width: width / frame.width,
  height: height / frame.height,
  rotation: angle,
});

const toBox = (
  { x, y, width, height, rotation }: Placement,
  frame: Size,
): TurnedBox => ({
  x: x * frame.width,
  y: y * frame.height,
  width: width * frame.width,
  height: height * frame.height,
  angle: rotation,
});

let times = 0;

/** A box round the mask held, to move, size and turn it by: what it masks stays. A drag is one undo. */
export function MovedMask({ photo, frame }: { photo: Photo; frame: Size }) {
  const t = useT();
  const box = useMaskBox(photo);
  const from = useRef<(MaskFrom & { press: string }) | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const ready = !!box;
  useEffect(() => {
    if (ready) {
      root.current?.querySelector('button')?.focus({ preventScroll: true });
    }
  }, [ready]);
  // Escape puts the box away before it puts down the tool.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || from.current) return;
      if (isTypingTarget(event.target)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setMaskHold({ moving: false });
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  return (
    <div
      ref={root}
      data-mask-box={box === undefined ? 'looking' : box ? 'here' : 'none'}
      aria-busy={box === undefined}
      className="absolute inset-0"
    >
      <div
        aria-hidden="true"
        data-mask-idle
        className="absolute -inset-[100vmax] touch-none"
      />
      {box ? (
        <TransformHandles
          placement={toPlacement(box, frame)}
          image={frame}
          label={t('Mask', undefined, 'title')}
          edge
          onChange={(placement) => {
            const start = from.current ?? maskFrom(photo.id, box);
            if (start) {
              putMask(
                photo.id,
                start,
                toBox(placement, frame),
                from.current?.press,
              );
            }
          }}
          onDrag={(on) => {
            const start = on ? maskFrom(photo.id, box) : null;
            times += 1;
            from.current = start && { ...start, press: `move:${times}` };
          }}
        />
      ) : null}
    </div>
  );
}

const NUMBERS = [
  { of: 'x', mark: 'X', name: 'Left' },
  { of: 'y', mark: 'Y', name: 'Top' },
  { of: 'width', mark: 'W', name: 'Width' },
  { of: 'height', mark: 'H', name: 'Height' },
  { of: 'angle', mark: '°', name: 'Angle' },
] as const;

/** The same box in numbers, in the photo's pixels. */
export function MaskPlace({ photo }: { photo: Photo }) {
  const t = useT();
  const box = useMaskBox(photo);
  const set = (to: TurnedBox) => {
    const start = box && maskFrom(photo.id, box);
    if (start) putMask(photo.id, start, to);
  };
  return (
    <fieldset
      aria-label={t('Where the mask is')}
      className="m-0 grid grid-cols-6 gap-1 border-0 p-0"
    >
      {NUMBERS.map(({ of, mark, name }) => (
        <SettledNumber
          key={of}
          label={t(name)}
          mark={mark}
          value={box ? Math.round(box[of] * 10) / 10 : null}
          min={of === 'width' || of === 'height' ? 1 : -100_000}
          max={100_000}
          onChange={(value) => box && set({ ...box, [of]: value })}
          className={of === 'x' || of === 'y' ? 'col-span-3' : 'col-span-2'}
        />
      ))}
    </fieldset>
  );
}
