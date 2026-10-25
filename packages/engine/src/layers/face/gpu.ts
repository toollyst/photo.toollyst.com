import {
  closePicture,
  floatsOf,
  type Picture,
  withPart,
} from '../../render/gpu/picture';
import { KEEP, remappedPicture } from '../../render/gpu/remap';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { fieldMap } from '../../render/liquify';
import { type SkinArea, smoothSkin } from '../../retouch/skin';
import { faceField } from './field';
import { faceParts } from './points';
import { skinArea } from './skin-mask';
import type { face } from './spec';

/*
 * Worker only. Face on the GPU (`render.ts`): the skin smoothed in floats
 * where the face's points say it is skin (`smoothSkin` on unrounded levels
 * of the skin's box, put back), then the face moved by its field, read as
 * `displacePixels` reads it (`fieldMap`), the picture through it in
 * floats, as Liquify's field is.
 */

/** `input` with the skin in `area` smoothed, as a new picture. */
async function smoothed(
  device: GPUDevice,
  input: Picture,
  area: SkinArea,
  settings: { smooth: number; texture: number },
) {
  const { box } = area;
  const floats = await floatsOf(device, input, box);
  const levels = {
    width: box.width,
    height: box.height,
    data: floats.map((v) => v * 255),
  };
  smoothSkin(levels, { ...area, box: { ...box, x: 0, y: 0 } }, settings);
  return withPart(
    device,
    input,
    box,
    levels.data.map((v) => v / 255),
  );
}

export const gpuFace: GpuRenderer<typeof face.props> = async (
  input,
  props,
  { device },
) => {
  const { points, skin, texture, ...shape } = props;
  const { width, height } = input;
  const field = faceField(points, shape, width, height);
  const parts = skin > 0 ? faceParts(points, width, height) : null;
  const area = parts && skinArea(parts, width, height);
  if (!field && !area) return input;
  const picture = area
    ? await smoothed(device, input, area, {
        smooth: skin / 100,
        texture: texture / 100,
      })
    : input;
  if (!field) return picture;
  const out = remappedPicture(
    device,
    picture,
    fieldMap(field, width, height, KEEP),
    'hold',
  );
  if (picture !== input) closePicture(device, picture);
  return out;
};
