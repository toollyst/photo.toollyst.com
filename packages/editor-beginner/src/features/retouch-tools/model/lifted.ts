import { jobsOf, type PatchMode, type Step } from '@photo/doc';
import {
  type CoverOf,
  layerFrame,
  type Photo,
  pictureWithSoon,
  usePhotoStore,
} from '@photo/editor';
import {
  type Cover,
  hashString,
  previewScaleOf,
  stableStringify,
} from '@photo/engine';
import { useEffect, useMemo, useState } from 'react';

import { useMoving } from '../../../shared/model/moving';
import { modeOf, type Without } from './lift';
import { patchIn, usePatches } from './patch';

/*
 * The photo without what is lifted off it, for a layer taken up again: what
 * it is lifted off, and what is there once it is gone. Drawn as the tool
 * has it, so it is there as the hand comes.
 */

/** What the patch tool does with what it is on now. */
export function usePatchMode(photo: Photo | undefined): PatchMode {
  const mode = useMoving((s) => s.mode);
  const up = usePatches((s) => (photo ? s.up[photo.id] : undefined));
  return photo ? modeOf(patchIn(photo, up), mode) : mode;
}

type Doc = Pick<Photo, 'steps' | 'groups'>;

const withStep = (
  { steps, groups }: Doc,
  id: string,
  change: (step: Step) => Step,
): Doc => ({
  steps: steps.map((step) => (step.id === id ? change(step) : step)),
  groups,
});

/** Put down no larger than nothing: only what fills where it was is there. */
const NOWHERE = { byX: 0, byY: 0, scaleX: 0, scaleY: 0, turn: 0 };

const saidOf = (photo: Photo, doc: Doc) =>
  `${photo.id} ${hashString(stableStringify(jobsOf({ ...photo, ...doc })))}`;

/** The part of a picture of the photo round what a cover is of, as its own pixels. */
function partOf(picture: ImageBitmap, { box }: Cover): Cover {
  const { width, height } = picture;
  const x = Math.max(0, Math.floor(box.x * width) - 2);
  const y = Math.max(0, Math.floor(box.y * height) - 2);
  const right = Math.min(width, Math.ceil((box.x + box.width) * width) + 2);
  const bottom = Math.min(height, Math.ceil((box.y + box.height) * height) + 2);
  const canvas = new OffscreenCanvas(right - x, bottom - y);
  canvas.getContext('2d')?.drawImage(picture, -x, -y);
  return {
    canvas,
    box: {
      x: x / width,
      y: y / height,
      width: (right - x) / width,
      height: (bottom - y) / height,
    },
  };
}

/** A picture as a canvas, no larger than a copy of the photo: it stays while a drag or what is laid has it, however many come after it. */
function kept(picture: ImageBitmap): OffscreenCanvas {
  const scale = previewScaleOf(picture);
  const canvas = new OffscreenCanvas(
    Math.round(picture.width * scale),
    Math.round(picture.height * scale),
  );
  if (scale === 1) {
    canvas.getContext('bitmaprenderer')?.transferFromImageBitmap(picture);
    return canvas;
  }
  const context = canvas.getContext('2d');
  if (context) {
    context.imageSmoothingQuality = 'high';
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  }
  picture.close();
  return canvas;
}

type Off = {
  key: string;
  cover: CoverOf;
  off: Cover;
  before: OffscreenCanvas;
};
type Filled = { key: string; picture: OffscreenCanvas };

/**
 * The photo without what `step` lifts; null until it is drawn, and for what
 * isn't on a layer yet (the stage has that). `scale`: how many pixels of the
 * screen one of the photo's is.
 */
export function useWithout(
  photo: Photo,
  step: Step | null,
  cover: CoverOf | null,
  scale: number,
): Without | null {
  const { id, steps, groups } = photo;
  const frame = layerFrame(photo);
  const stepId = step?.id ?? null;
  // As it is before a layer is made of it, it is what that is lifted off.
  // biome-ignore lint/correctness/useExhaustiveDependencies: what it is drawn from
  const asked = useMemo(() => {
    const before = stepId
      ? { steps: steps.filter((each) => each.id !== stepId), groups }
      : { steps, groups };
    const filled = stepId
      ? withStep(photo, stepId, (each) => ({
          ...each,
          values: { ...each.values, ...NOWHERE },
        }))
      : null;
    return {
      before: { doc: before, key: saidOf(photo, before) },
      filled: filled && { doc: filled, key: saidOf(photo, filled) },
    };
  }, [id, steps, groups, stepId]);
  // Its own pixels, where the screen shows more of them than a copy has.
  const copy = previewScaleOf(frame);
  const full = copy < 1 && scale > 1.05 * copy;

  const [off, setOff] = useState<Off | null>(null);
  const beforeKey = `${asked.before.key}${full ? ' full' : ''}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the document is what the key says
  useEffect(() => {
    if (!cover) return;
    let gone = false;
    pictureWithSoon(
      id,
      () => asked.before.doc,
      () => !gone,
      {
        keptOnly: true,
        full,
      },
    ).then(
      (picture) => {
        if (gone || !picture) picture?.close();
        else {
          setOff({
            key: beforeKey,
            cover,
            off: partOf(picture, cover),
            before: kept(picture),
          });
        }
      },
      // Made of what a model drew that isn't kept: it is seen once it is put down.
      () => {},
    );
    return () => {
      gone = true;
    };
  }, [id, beforeKey, cover, full]);

  const [filled, setFilled] = useState<Filled | null>(null);
  const filledKey = asked.filled?.key;
  const computing = usePhotoStore((s) => !!s.computing[id]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the document is what the key says
  useEffect(() => {
    // Once it is filled: the model isn't asked twice.
    if (!asked.filled || computing) return;
    let gone = false;
    const { key, doc } = asked.filled;
    pictureWithSoon(
      id,
      () => doc,
      () => !gone,
      { keptOnly: true },
    ).then(
      (picture) => {
        if (gone || !picture) picture?.close();
        else setFilled({ key, picture: kept(picture) });
      },
      () => {},
    );
    return () => {
      gone = true;
    };
  }, [id, filledKey, computing]);

  if (!stepId || !off || off.key.split(' full')[0] !== asked.before.key) {
    return null;
  }
  return off.cover === cover
    ? {
        off: off.off,
        before: off.before,
        filled: filled && filled.key === filledKey ? filled.picture : null,
      }
    : null;
}
