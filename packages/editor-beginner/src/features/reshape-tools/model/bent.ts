import {
  type BendKind,
  bendingLayer,
  type RetouchOn,
  type Step,
  type StraightenWay,
  straightenWarp,
} from '@photo/doc';
import {
  bendPhoto,
  layerFrame,
  msg,
  overBent,
  type Photo,
  usePhotoStore,
} from '@photo/editor';
import type { FormValues, LiveBend } from '@photo/engine';

import { say } from '../../../shared/lib/say';
import { atNow } from '../../../shared/model/stage/aim';
import type { Bending } from '../../../shared/model/tools/bending';
import {
  byHand,
  layBend,
  liftStrokes,
} from '../../../shared/model/tools/strokes';
import { layerOn } from './liquify';

/*
 * The photo bent by what is put on it (pins, planes): the layer that keeps
 * them, and how a hand's changes of them go on the photo.
 */

/** The layer the pins or the planes on the photo are kept by; null: none is there yet. */
export const bentLayer = (
  photo: Photo,
  kind: BendKind,
  on: RetouchOn,
): Step | null => bendingLayer(photo, kind, on);

/** What the photo is bent by, as the stage is told. */
export const bentBy = (
  photo: Photo,
  step: Step | null,
  on: RetouchOn,
  bend: LiveBend,
  hand: Bending['hand'] = null,
): Bending => ({
  stepId: step?.id ?? null,
  layer: layerOn(photo, on),
  within: null,
  over: overBent(photo, step, atNow(photo.id)),
  bend,
  hand,
  marks: false,
});

/** Puts what a hand did with pins or planes on the photo: one undo, or one for all of `key`. */
export function putBent(
  photoId: string,
  kind: BendKind,
  values: FormValues,
  label: string,
  key?: string,
) {
  layBend(photoId);
  const made = byHand(photoId, () =>
    bendPhoto(photoId, { kind, values, label, key, at: atNow(photoId) }),
  );
  if (made) return;
  // With none left the layer goes: the photo without it is what is drawn.
  const holds = Object.values(values).find(Array.isArray);
  if (holds?.length) {
    liftStrokes(photoId);
    say(
      msg('Nothing is moved'),
      msg('The layer it would go on is locked or hidden.'),
    );
  }
}

/** Stands the near upright sides of a layer's planes straight, or lays the near level ones level: one undo, or word that they are. */
export function straightenPlanes(
  photoId: string,
  stepId: string,
  way: StraightenWay,
) {
  layBend(photoId);
  const made = byHand(photoId, () =>
    usePhotoStore.getState().edit(photoId, (now) => {
      const { width, height } = layerFrame(now as Photo);
      return straightenWarp(now, stepId, way, width / height);
    }),
  );
  if (made) return;
  liftStrokes(photoId);
  say(
    msg('Nothing to straighten'),
    msg('No side of a plane leans a little: one far off stays as it is.'),
  );
}
