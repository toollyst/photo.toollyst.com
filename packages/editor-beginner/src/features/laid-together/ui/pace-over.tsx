'use client';

import {
  blendWay,
  type LiveBlend,
  type Pace,
  paceHandles,
  withPaceHandle,
} from '@photo/doc';
import { follow, msg, type Photo, useT } from '@photo/editor';
import type { PathWalk } from '@photo/engine';
import type { PointerEvent as ReactPointerEvent } from 'react';

import { pressAt } from '../../../shared/lib/stage/reach';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { OnPicture } from '../../../shared/ui/stage/drawn-line';
import { Handle } from '../../../shared/ui/stage/handle';
import { putPace, useBlendShown, usePace } from '../model/pace';

/** How far beside the way its handles are (CSS px): off the things on it. */
const BESIDE = 24;
/** The way is drawn, and looked along, through so many places. */
const PLACES = 128;

const HANDLES = [
  {
    end: 'start',
    side: -1,
    name: msg(
      'How steps gather at the first. Arrow keys move it along the way.',
    ),
  },
  {
    end: 'end',
    side: 1,
    name: msg(
      'How steps gather at the second. Arrow keys move it along the way.',
    ),
  },
] as const;

/** How far along the way (0–1) is the nearest to a place. */
function nearestOn(way: PathWalk, to: { x: number; y: number }): number {
  const off = (share: number) => {
    const at = way.at(share * way.length);
    return Math.hypot(at.x - to.x, at.y - to.y);
  };
  let best = 0;
  for (let step = 1 / PLACES, from = 0, count = PLACES; step > 1e-4; ) {
    let least = Number.POSITIVE_INFINITY;
    for (let i = 0; i <= count; i++) {
      const share = Math.min(1, Math.max(0, from + i * step));
      const far = off(share);
      if (far < least) [least, best] = [far, share];
    }
    from = best - step;
    step /= 8;
    count = 16;
  }
  return best;
}

/**
 * The way a blend selected goes, over the photo, and how its steps gather
 * at each of its ends: a handle for either, nearer its end the closer they
 * are there.
 */
export function PaceOver({ photo }: { photo: Photo }) {
  const blend = useBlendShown(photo);
  const frame = useFrame(photo.id);
  const way = blend && blendWay(photo, blend);
  return way?.length ? (
    <Along photo={photo} blend={blend as LiveBlend} way={way} frame={frame} />
  ) : null;
}

function Along({
  photo,
  blend,
  way,
  frame,
}: {
  photo: Photo;
  blend: LiveBlend;
  way: PathWalk;
  frame: { width: number; height: number };
}) {
  const t = useT();
  const { of, pace } = usePace(blend);
  const places = paceHandles(pace);
  const put = (end: keyof Pace, at: number, live = false) =>
    putPace(photo.id, blend.id, of, withPaceHandle(pace, end, at), live);
  const drag = (end: keyof Pace) => (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.focus({ preventScroll: true });
    const { at, place, slop } = pressAt(event, frame);
    const from = way.at(places[end] * way.length);
    follow(event, {
      slop,
      of: [blend.from, blend.to],
      move: (now) => {
        const to = place(now);
        put(
          end,
          nearestOn(way, {
            x: from.x + to.x - at.x,
            y: from.y + to.y - at.y,
          }),
          true,
        );
      },
    });
  };
  const line = `M${Array.from({ length: PLACES + 1 }, (_, i) => {
    const { x, y } = way.at((i / PLACES) * way.length);
    return `${x} ${y}`;
  }).join('L')}`;
  return (
    <>
      <OnPicture frame={frame}>
        <path
          d={line}
          className="fill-none stroke-white stroke-3 [vector-effect:non-scaling-stroke]"
        />
        <path
          data-blend-way
          d={line}
          className="fill-none stroke-brand stroke-[1.5] [vector-effect:non-scaling-stroke]"
        />
      </OnPicture>
      {HANDLES.map(({ end, side, name }) => {
        const { x, y, angle } = way.at(places[end] * way.length);
        const out = angle + (side * Math.PI) / 2;
        return (
          <Handle
            key={end}
            place={[x, y]}
            frame={frame}
            off={{ x: Math.cos(out) * BESIDE, y: Math.sin(out) * BESIDE }}
            name={t(name)}
            data-pace={end}
            onPointerDown={drag(end)}
            onArrow={(arrow, by) =>
              put(end, places[end] + (arrow.x - arrow.y) * by * 0.01)
            }
            className="z-10 cursor-grab"
          >
            <span
              aria-hidden="true"
              style={{ rotate: `${out + Math.PI}rad` }}
              className="absolute top-1/2 left-1/2 h-0.5 w-6 origin-left -translate-y-1/2 bg-brand outline-1 outline-white"
            />
            <span className="relative block size-3.5 rounded-full border-2 border-white bg-brand shadow-sm group-focus-visible:ring-3 group-focus-visible:ring-brand/60" />
          </Handle>
        );
      })}
    </>
  );
}
