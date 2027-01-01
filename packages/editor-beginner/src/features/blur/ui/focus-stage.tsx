'use client';

import {
  boxOn,
  flatAt,
  follow,
  type ToolStageProps,
  useT,
} from '@photo/editor';
import type { Rect } from '@photo/engine';
import { useState } from 'react';

import type { Place } from '../../../shared/lib/stage/stage-places';
import { useDepthOf } from '../../../shared/model/stage/depth-view';
import { usePlaced } from '../lib/use-placed';
import { pickFocus } from '../model/focus';
import { useBlurTools } from '../model/options';
import { PlaceSurface } from './place-surface';

/** A press goes this far (CSS px) before it draws a box. */
const SLOP = { mouse: 4, finger: 10 };

const boxOf = (a: Place, b: Place): Rect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(b.x - a.x),
  height: Math.abs(b.y - a.y),
});
const inside = (value: number) => Math.min(1, Math.max(0, value));

/** What is pressed on is in focus from then on; with ⇧ it too; what is in a box dragged round it. */
export function FocusStage({ photoId }: ToolStageProps) {
  const t = useT();
  const step = usePlaced(photoId, 'depth');
  const depth = useDepthOf(step?.id ?? '');
  const widen = useBlurTools((s) => s.widen);
  const [box, setBox] = useState<Rect | null>(null);
  /** Where it was pressed, marked until the photo has it. */
  const [at, setAt] = useState<Place | null>(null);
  if (!step) return null;
  const pick = async (place: Place, shift: boolean) => {
    setAt(place);
    await pickFocus(photoId, { at: place, widen: shift || widen });
    setAt((now) => (now === place ? null : now));
  };
  return (
    <PlaceSurface
      label={t('Press what should be in focus, or drag a box round it.')}
      busy={depth?.state === 'reading'}
      onPress={(event, from) => {
        const area = boxOn(event.currentTarget);
        const { shiftKey, pointerType } = event;
        let drawn: Rect | null = null;
        follow(event, {
          of: [],
          slop: pointerType === 'mouse' ? SLOP.mouse : SLOP.finger,
          move: (moved) => {
            drawn = boxOf(from, {
              x: inside((flatAt(moved).x - area.left) / area.width),
              y: inside((flatAt(moved).y - area.top) / area.height),
            });
            setBox(drawn);
          },
          end: (done) => {
            setBox(null);
            if (!done) return;
            if (drawn) void pickFocus(photoId, { box: drawn });
            else void pick(from, shiftKey);
          },
        });
      }}
      onEnter={(place, shift) => void pick(place, shift)}
    >
      {box ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute border-[1.5px] border-white shadow-[0_0_0_1px_rgb(0_0_0/0.5),inset_0_0_0_1px_rgb(0_0_0/0.5)]"
          style={{
            left: `${box.x * 100}%`,
            top: `${box.y * 100}%`,
            width: `${box.width * 100}%`,
            height: `${box.height * 100}%`,
          }}
        />
      ) : null}
      {at ? (
        <span
          aria-hidden="true"
          data-focus-mark
          className="pointer-events-none absolute size-7 -translate-1/2 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgb(0_0_0/0.55),inset_0_0_0_1.5px_rgb(0_0_0/0.55)]"
          style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }}
        />
      ) : null}
    </PlaceSurface>
  );
}
