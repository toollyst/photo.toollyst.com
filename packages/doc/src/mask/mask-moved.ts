import type { Affine, Area, Size } from '@photo/engine';

import { areaBox } from '../area/area-box';
import { drawnArea } from '../area/area-drawn';
import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { isStepLocked } from '../read';
import { shapeMoved } from './linked-mask';
import {
  type MaskNow,
  type MaskRow,
  maskNow,
  rowAt,
  withRow,
} from './mask-parts';

/*
 * A mask moved, sized and turned by itself, what it masks staying where it
 * is (Photoshop: the link off and Free Transform on the mask): all of it, or
 * the part picked in its list. Its parts stay the parts they were.
 */

type At = Pick<MaskRow, 'path' | 'role'>;

/** The part a hand moves alone: one picked that is neither the brush's nor an edge, which are of all of it. */
const aloneRow = (mask: MaskNow, row?: At | null): MaskRow | null => {
  const now = row ? rowAt(mask, row) : null;
  return now?.role === 'part' ? now : null;
};

/** The mask through a map of 0–1 of the picture; `row`, that part alone. Null when there is none to move. */
export function maskMoved(
  mask: MaskNow,
  by: Affine,
  row?: At | null,
): MaskNow | null {
  if (mask.is !== 'parts') return null;
  const alone = aloneRow(mask, row);
  if (alone)
    return withRow(mask, alone, { shape: shapeMoved(alone.shape, by) });
  return {
    ...mask,
    parts: mask.parts.map((part) => ({
      ...part,
      shape: shapeMoved(part.shape, by),
    })),
  };
}

/** What a mask is drawn from, each part of it: what a box is put round. */
export function maskShapes(mask: MaskNow, row?: At | null): Area | null {
  if (mask.is !== 'parts') return null;
  const alone = aloneRow(mask, row);
  const shapes = alone ? [alone.shape] : mask.parts.map(({ shape }) => shape);
  return {
    parts: shapes.map((shape) => ({ op: 'add' as const, shape })),
    feather: 0,
    invert: false,
  };
}

/** The box round what a mask is drawn from, in 0–1 of a picture `frame` big; undefined where only its drawing tells. */
export function maskShapesBox(area: Area, frame: Size) {
  const drawn = drawnArea(area) ?? area;
  return areaBox(drawn, frame);
}

/** Whether a layer's mask stays where it is as the layer moves; null for one without a mask of its own to say it. */
export function maskStays(photo: PhotoDocument, id: string): boolean | null {
  const mask = maskNow(photo, id);
  if (!mask || mask === 'brightness' || mask.is !== 'parts') return null;
  if (mask.place !== 'mask') return null;
  const step = photo.steps.find((each) => each.id === mask.stepId);
  return step ? step.values.maskStays === true : null;
}

/** A layer's mask let go of it, to stay as the layer moves, or to go with it again. */
export function linkMask(
  photo: PhotoDocument,
  id: string,
  stays: boolean,
): Edit<string> | null {
  const mask = maskNow(photo, id);
  const now = maskStays(photo, id);
  if (now === null || now === stays || !mask || mask === 'brightness') {
    return null;
  }
  const step = photo.steps.find((each) => each.id === mask.stepId);
  if (!step || isStepLocked(photo, step)) return null;
  const { maskStays: _, ...values } = step.values;
  return {
    label: stays ? 'Unlink mask' : 'Link mask',
    steps: photo.steps.map((each) =>
      each === step
        ? { ...step, values: stays ? { ...values, maskStays: true } : values }
        : each,
    ),
    selection: photo.selection,
    result: step.id,
  };
}
