'use client';

import { NotKept, withoutMask } from '@photo/doc';
import {
  layerFrame,
  type Photo,
  pictureWithSoon,
  type StageGround,
  useMaskHeld,
} from '@photo/editor';
import { sameData } from '@photo/engine';
import { useEffect, useRef, useState } from 'react';

import { useMaskCover } from '../../../features/area-tools';
import { Drawn } from '../../../shared/ui/stage/drawn';

type Bare = NonNullable<ReturnType<typeof withoutMask>>;

/** Whether two pictures without the mask are the same: what was painted on it changes neither. */
const isSame = (a: Bare, b: Bare) =>
  (a.groups === b.groups || sameData(a.groups, b.groups)) &&
  a.steps.length === b.steps.length &&
  a.steps.every(
    (step, i) =>
      step === b.steps[i] ||
      (step.id === b.steps[i].id && sameData(step, b.steps[i])),
  );

/**
 * What the stage shows the photo on while a mask covers what it hides: the
 * photo without that mask, so what is hidden is there to be brought back.
 * Drawn once, with no model asked, and not again for a stroke. Null while
 * there is none, or it isn't drawn: the photo as it is.
 */
export function useMaskGround(photo: Photo): StageGround | null {
  const hold = useMaskHeld(photo.id);
  const { covers, hidden } = useMaskCover(photo);
  const on = !!hold && covers && hidden;
  const bare = useRef<Bare | null>(null);
  const next = on && hold ? withoutMask(photo, hold.id) : null;
  if (!next) bare.current = null;
  else if (!bare.current || !isSame(bare.current, next)) bare.current = next;
  const document = bare.current;
  const [drawn, setDrawn] = useState<{
    of: Bare;
    picture: ImageBitmap;
    /** How often it was drawn since it is shown. */
    times: number;
  } | null>(null);

  const photoId = photo.id;
  useEffect(() => {
    if (!document) return;
    let going = true;
    pictureWithSoon(
      photoId,
      () => document,
      () => going,
      { keptOnly: true },
    ).then(
      (picture) => {
        if (!picture) return;
        setDrawn((before) => {
          before?.picture.close();
          return { of: document, picture, times: (before?.times ?? 0) + 1 };
        });
      },
      (error: unknown) => {
        // Only a model could draw it: the photo as it is, covered.
        if (!(error instanceof NotKept)) console.warn(error);
      },
    );
    return () => {
      going = false;
    };
  }, [photoId, document]);

  // Nothing is covered any more: nothing of it is kept.
  useEffect(() => {
    if (on) return;
    setDrawn((before) => {
      before?.picture.close();
      return null;
    });
  }, [on]);

  if (!document || drawn?.of !== document) return null;
  return {
    size: layerFrame(photo),
    picture: (
      <div
        data-mask-ground={drawn.times}
        className="absolute inset-0 bg-checkerboard shadow-lg"
      >
        <Drawn picture={drawn.picture} />
      </div>
    ),
    at: null,
  };
}
