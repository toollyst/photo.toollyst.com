import { fieldRemappedPicture } from '../../render/gpu/field';
import { closePicture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { smoothedSkinPicture } from '../../render/gpu/skin';
import { faceField } from './field';
import { faceParts } from './points';
import { skinArea } from './skin-mask';
import type { face } from './spec';

/*
 * Worker only. Face on the GPU (`render.ts`): the skin smoothed in floats
 * where the face's points say it is skin (`smoothSkin`'s steps on
 * unrounded levels, the box's pixels on the GPU: `smoothedSkinPicture`),
 * then the face moved by its field, read as `displacePixels` reads it, the
 * field itself read on the GPU (`fieldRemappedPicture`).
 */

export const gpuFace: GpuRenderer<typeof face.props> = async (
  input,
  props,
  { device },
) => {
  const {
    points,
    skin,
    texture,
    background: _,
    person: _who,
    ...shape
  } = props;
  const { width, height } = input;
  const field = faceField(points, shape, width, height);
  const parts = skin > 0 ? faceParts(points, width, height) : null;
  const area = parts && skinArea(parts, width, height);
  if (!field && !area) return input;
  const picture = area
    ? await smoothedSkinPicture(device, input, area, {
        smooth: skin / 100,
        texture: texture / 100,
      })
    : input;
  if (!field) return picture;
  const out = fieldRemappedPicture(device, picture, field);
  if (picture !== input) closePicture(device, picture);
  return out;
};
