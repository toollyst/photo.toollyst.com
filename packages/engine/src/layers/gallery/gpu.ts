import {
  cutoutOf,
  type GalleryEffect,
  galleryEffect,
} from '../../filters/gallery';
import {
  closePicture,
  floatsOf,
  pictureOfFloats,
} from '../../render/gpu/picture';
import { rankPicture } from '../../render/gpu/rank';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { posterizedPicture } from '../posterize/gpu';
import { gallerySettings } from './settings';
import type { gallery } from './spec';

/*
 * Worker only. The Filter Gallery on the GPU engine (`render.ts`), in
 * floats: nothing rounded, light past white and below black kept
 * (Photoshop's Filter Gallery is 8-bit only). Paper Cutout is passes: the
 * median (`rankPicture`: exact on whole levels, within half a sixteenth
 * of a level on any floats) posterized. The other effects run on the CPU
 * in floats: the picture read off the GPU as levels (0–255), changed by
 * the same function the 8-bit engine uses (`filters/gallery.ts`, which
 * rounds only where it stores into bytes), and put back with the input's
 * own alpha. A bridge until each has passes of its own (the picture
 * crosses twice, and the CPU holds it in floats).
 */

export const gpuGallery: GpuRenderer<typeof gallery.props> = async (
  input,
  props,
  { device, scale },
) => {
  const effect = props.effect as GalleryEffect;
  const settings = gallerySettings(props, scale);
  if (effect === 'cutout') {
    const { radius, levels } = cutoutOf(settings);
    const median = await rankPicture(device, input, radius, 0.5);
    const out = posterizedPicture(device, median, levels);
    closePicture(device, median);
    return out;
  }
  const { width, height } = input;
  const floats = await floatsOf(device, input);
  // Plain loops: `map` is slow on a big picture.
  const levels = new Float32Array(floats.length);
  for (let i = 0; i < floats.length; i++) levels[i] = floats[i] * 255;
  const out = galleryEffect({ data: levels, width, height }, effect, settings);
  for (let i = 0; i < out.length; i++) {
    out[i] = i % 4 === 3 ? floats[i] : out[i] / 255;
  }
  return pictureOfFloats(device, width, height, out);
};
