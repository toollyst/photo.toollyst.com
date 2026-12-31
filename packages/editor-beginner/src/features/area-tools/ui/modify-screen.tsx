'use client';

import { modifyArea } from '@photo/doc';
import { msg, type Photo, usePhotoStore, useT } from '@photo/editor';
import type { Area, AreaModify } from '@photo/engine';
import { useId, useState } from 'react';

import type { FeatureScreen } from '../../../shared/lib/feature-forms';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { BarChip } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { fromPlace, reachOf, toPlace } from '../model/edge-values';

type Way = 'border' | 'grow' | 'similar';

const WAYS: readonly { way: Way; name: string }[] = [
  { way: 'border', name: msg('A band along its edge') },
  { way: 'grow', name: msg('Like colors joined to it') },
  { way: 'similar', name: msg('Like colors everywhere') },
];

/** Counts the ways taken: each, however its value is set after, is one undo. */
let taken = 0;

type Made = {
  way: Way;
  key: string;
  /** What was selected before it. */
  from: Area;
  /** Its edit: once another is the last, there is nothing to set any more. */
  edit: string;
};

/**
 * What is selected as a band along its edge, or grown to the colors like
 * it: a way pressed does it, and its value changes it where it is, for as
 * long as nothing else changed the selection.
 */
function ModifyScreen({ photo: { id: photoId, area } }: { photo: Photo }) {
  const t = useT();
  const id = useId();
  const frame = useFrame(photoId);
  const short = Math.min(frame.width, frame.height);
  const [width, setWidth] = useState(() => Math.max(1, Math.round(short / 50)));
  const [tolerance, setTolerance] = useState(32);
  const [last, setLast] = useState<Made | null>(null);
  const lastEdit = usePhotoStore((s) => s.undoStack[photoId]?.at(-1)?.id);
  const made = last && last.edit === lastEdit ? last : null;

  const make = (way: Way, amount: number, now: Made | null) => {
    const from = now?.from ?? area;
    if (!from) return;
    const change: AreaModify =
      way === 'border'
        ? { kind: way, amount: (amount / short) * 100 }
        : { kind: way, tolerance: amount };
    if (!now) taken += 1;
    const key = now?.key ?? `modify-selection:${taken}`;
    const did = usePhotoStore.getState().edit(photoId, (doc) => {
      const next = modifyArea({ ...doc, area: from }, change, frame);
      return next && { ...next, key, mergeAnyTime: true };
    });
    const edit = usePhotoStore.getState().undoStack[photoId]?.at(-1)?.id;
    setLast(did && edit ? { way, key, from, edit } : null);
  };

  const band = made?.way !== 'grow' && made?.way !== 'similar';
  const { most, slider } = reachOf('feather', frame);
  return (
    <div className="grid grid-cols-1 gap-3" data-modify-selection>
      <div className="flex flex-wrap gap-1">
        {WAYS.map(({ way, name }) => (
          <BarChip
            key={way}
            data-way={way}
            pressed={made?.way === way}
            disabled={!area}
            onClick={() =>
              make(
                way,
                way === 'border' ? width : tolerance,
                // Another way of the same selection, not of what the last made.
                made,
              )
            }
            className="text-xs whitespace-nowrap"
          >
            {t(name)}
          </BarChip>
        ))}
      </div>
      {band ? (
        <ValueLine
          id={`${id}-width`}
          name={t('Width')}
          value={width}
          unit="px"
          least={1}
          most={most}
          toSlider={(value) => toPlace(value, slider)}
          fromSlider={(at) => Math.max(1, fromPlace(at, slider))}
          disabled={!area}
          onChange={(value) => {
            setWidth(value);
            if (made) make(made.way, value, made);
          }}
        />
      ) : (
        <ValueLine
          id={`${id}-tolerance`}
          name={t('Tolerance')}
          value={tolerance}
          least={0}
          most={255}
          toSlider={(value) => value / 255}
          fromSlider={(at) => Math.round(at * 255)}
          disabled={!area}
          onChange={(value) => {
            setTolerance(value);
            if (made) make(made.way, value, made);
          }}
        />
      )}
    </div>
  );
}

export const modifyScreen: FeatureScreen = {
  id: 'modify-selection',
  Screen: ModifyScreen,
};
