'use client';

import { boxToImage, imageToBox, type Size } from '@photo/engine';
import { useRef, useState } from 'react';

import type { StepPlace } from '../../../entities/photo';
import { useT } from '../../../shared/i18n';
import { useFinger } from '../../../shared/lib/hooks/use-finger';
import { cn } from '../../../shared/lib/utils';
import { hundredths, type Pixels, reachOf } from '../lib/place-geometry';
import type { StageRoom } from '../lib/use-stage-room';
import { Grip } from './grip';
import { aside, GRIP } from './light-line';
import type { Holding } from './place-handles';

/** How far in from its corner a place stands at the least (CSS px): clear of what sizes the box there. */
const OFF = { mouse: 24, finger: 46 };
/** A press that went no further than this picked it. */
const TAP = 3;

/**
 * A place inside each corner, at the middle of its rounding: pulled in, the
 * corners are rounded alike. One pressed, or pulled with ⌥, is rounded by
 * itself. None on a box too small for them.
 */
export function CornerHandles({
  rounded,
  image,
  at,
  held,
  hold,
  set,
}: {
  rounded: Extract<StepPlace, { type: 'corners' }>;
  image: Size;
  at: StageRoom;
} & Holding) {
  const t = useT();
  const finger = useFinger();
  /** The one that was pressed: it is rounded by itself. */
  const [picked, setPicked] = useState<string | null>(null);
  const went = useRef(false);
  const { size, corners } = rounded.of(image);
  /** CSS pixels to one of the picture's. */
  const scale = at.width / image.width;
  const off = OFF[finger ? 'finger' : 'mouse'];
  const short = Math.min(size.width, size.height);
  if (short * scale < 2 * off) return null;

  const inBox = ({ x, y }: Pixels) => {
    const there = { x: x / at.width, y: y / at.height };
    const place = imageToBox(there, rounded.box, image);
    return { x: place.x * size.width, y: place.y * size.height };
  };
  return corners.map((corner) => {
    const { label, inward, reach, round, most, alone, all } = corner;
    const name = t(label);
    const is = alone && picked === label;
    const radius = (round / 100) * short;
    // Where its rounding's middle is; one that is hardly round stands clear.
    const far = Math.max(radius * reach, off / scale);
    const place = boxToImage(
      {
        x: (corner.at.x + inward.x * far) / size.width,
        y: (corner.at.y + inward.y * far) / size.height,
      },
      rounded.box,
      image,
    );
    const put = (next: number, own: boolean) => {
      const to = hundredths(Math.min(most, Math.max(0, next)));
      set((own && alone ? alone : all)(to));
    };
    const follow = hold(label, (from, now, event) => {
      if (Math.hypot(now.x - from.x, now.y - from.y) > TAP) went.current = true;
      if (!went.current) return;
      const [a, b] = [inBox(from), inBox(now)];
      const by = (b.x - a.x) * inward.x + (b.y - a.y) * inward.y;
      const to = reachOf(Math.max(0, far + by), radius * reach, off / scale);
      put((100 * to) / reach / short, !!is || event.altKey);
    });
    return (
      <Grip
        key={label}
        at={{ x: place.x * at.width, y: place.y * at.height }}
        value={{
          label: name,
          now: Math.round(round),
          min: 0,
          max: most,
          text: `${Math.round(round * 10) / 10}%`,
        }}
        onPress={(event) => {
          went.current = false;
          follow(event);
        }}
        onClick={() => {
          if (!went.current && alone) setPicked(is ? null : label);
        }}
        onStep={(by) => put(round + by, !!is)}
        className={aside(held, label)}
      >
        <span
          data-corner={is ? 'alone' : 'all'}
          className={cn(
            GRIP,
            'size-3 pointer-coarse:size-4',
            is ? 'bg-brand' : 'bg-white/40',
          )}
        />
      </Grip>
    );
  });
}
