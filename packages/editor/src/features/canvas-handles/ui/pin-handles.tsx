'use client';

import type { FieldPin } from '@photo/engine';
import type { StepPlace } from '../../../entities/photo';
import { useT } from '../../../shared/i18n';
import { flatKey } from '../../../shared/lib/stage-turn';
import { cn } from '../../../shared/lib/utils';
import {
  arcPath,
  heldIn,
  onCircle,
  type Pixels,
  ringTo,
} from '../lib/place-geometry';
import type { StageRoom } from '../lib/use-stage-room';
import { pickPin, usePickedPin } from '../model/picked';
import { Grip } from './grip';
import { aside, GRIP } from './light-line';
import type { Holding } from './place-handles';

/** A pin's ring (CSS px): clear of its point under a finger. */
const RING = 32;
const millionths = (value: number) => Math.round(value * 1e6) / 1e6;

const ARROWS: Record<string, [x: number, y: number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * A field blur's pins: each a place dragged on the photo, and round it a
 * ring that fills with how much is blurred there. Delete takes the focused
 * one away, but not the last: without any there is no blur at all.
 */
export function PinHandles({
  pins: { prop, pins, label },
  stepId,
  at,
  held,
  hold,
  set,
}: {
  pins: Extract<StepPlace, { type: 'pins' }>;
  stepId: string;
  at: StageRoom;
} & Holding) {
  const t = useT();
  const picked = usePickedPin(stepId, pins.length);
  const write = (index: number, change: Partial<FieldPin>) =>
    set([
      [prop, pins.map((pin, i) => (i === index ? { ...pin, ...change } : pin))],
    ]);
  const put = (index: number, to: Pixels) =>
    write(index, {
      x: millionths(to.x / at.width),
      y: millionths(to.y / at.height),
    });

  return pins.map((pin, index) => {
    const place = heldIn(
      { x: pin.x * at.width, y: pin.y * at.height },
      at.room,
    );
    const name = t('{label} {number}', { label: t(label), number: index + 1 });
    const [own, ring] = [`pin ${index}`, `ring ${index}`];
    const amount = pin.blur / 100;
    const end = onCircle(amount, RING);
    return (
      // biome-ignore lint/suspicious/noArrayIndexKey: a pin is its place in the list
      <div key={index} className="contents">
        <svg
          aria-hidden="true"
          className={cn(
            'absolute inset-0 size-full overflow-visible',
            aside(held, own, ring),
          )}
        >
          <g transform={`translate(${place.x} ${place.y})`}>
            <circle
              r={RING}
              fill="none"
              strokeWidth={index === picked ? 7 : 5}
              className="stroke-black/45"
            />
            <circle
              r={RING}
              fill="none"
              strokeWidth={3}
              className="stroke-white/40"
            />
            {pin.blur ? (
              <path
                d={arcPath(0, amount, RING)}
                fill="none"
                strokeWidth={index === picked ? 5 : 3}
                strokeLinecap="round"
                className="stroke-white"
              />
            ) : null}
          </g>
        </svg>
        <Grip
          at={{ x: place.x + end.x, y: place.y + end.y }}
          value={{
            label: t('{name}: blur', { name }),
            now: pin.blur,
            min: 0,
            max: 100,
            text: `${pin.blur}%`,
          }}
          onPress={(event) => {
            pickPin(stepId, index);
            let was = pin.blur;
            hold(ring, (_from, now) => {
              was = ringTo({ x: now.x - place.x, y: now.y - place.y }, was);
              write(index, { blur: Math.round(was) });
            })(event);
          }}
          onStep={(by) =>
            write(index, { blur: Math.min(100, Math.max(0, pin.blur + by)) })
          }
          className={aside(held, own, ring)}
        />
        <button
          type="button"
          data-pin
          aria-roledescription={t('movable point')}
          aria-label={t(
            '{label}: {x}% across, {y}% down, {blur}% blurred. Arrow keys move it, Delete removes it.',
            {
              label: name,
              x: Math.round(pin.x * 100),
              y: Math.round(pin.y * 100),
              blur: pin.blur,
            },
          )}
          title={name}
          onFocus={() => pickPin(stepId, index)}
          onPointerDown={(event) => {
            event.currentTarget.focus({ preventScroll: true });
            hold(own, (from, now) =>
              put(index, {
                x: place.x + now.x - from.x,
                y: place.y + now.y - from.y,
              }),
            )(event);
          }}
          onKeyDown={(event) => {
            if (event.metaKey || event.ctrlKey || event.altKey) return;
            if (event.key === 'Delete' || event.key === 'Backspace') {
              event.preventDefault();
              event.stopPropagation();
              if (pins.length < 2) return;
              set([[prop, pins.filter((_, i) => i !== index)]], true);
              return;
            }
            const way = ARROWS[flatKey(event.key)];
            if (!way) return;
            event.preventDefault();
            event.stopPropagation();
            const by = event.shiftKey ? 0.1 : 0.01;
            write(index, {
              x: millionths(pin.x + way[0] * by),
              y: millionths(pin.y + way[1] * by),
            });
          }}
          className={cn(
            'group pointer-events-auto absolute grid size-8 -translate-1/2 cursor-grab touch-none place-items-center rounded-full outline-none active:cursor-grabbing pointer-coarse:size-11',
            aside(held, own, ring),
          )}
          style={{ left: place.x, top: place.y }}
        >
          <span className={cn(GRIP, 'size-4 bg-brand pointer-coarse:size-5')} />
        </button>
      </div>
    );
  });
}
