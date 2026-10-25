import { type GalleryEffect, galleryEffect } from '../../filters/gallery';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import {
  closePicture,
  levelsOf,
  pictureOfFloats,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { gallerySettings } from './settings';
import type { gallery } from './spec';

/*
 * Worker only. The Filter Gallery on the GPU engine (`render.ts`): its
 * forty-odd effects are byte-made (`filters/gallery.ts`, on oil paint,
 * rank filters, edges and displacement that take bytes), so the picture
 * is read in 8 bits, changed by the same function, and put back, its
 * alpha kept in floats. A bridge, as Photoshop's Filter Gallery is 8-bit
 * only: light past white is clipped here until the effects take floats
 * (docs/high-bit-pipeline.md §7).
 */

/** The effect's colors with the input's own alpha, unrounded. */
const WITH_ALPHA: PixelPass = {
  name: 'gallery: alpha',
  values: [],
  pictures: ['made'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  return vec4f(textureLoad(made, here, 0).rgb, color.a);
}
`,
};

export const gpuGallery: GpuRenderer<typeof gallery.props> = async (
  input,
  props,
  { device, scale },
) => {
  const { width, height } = input;
  const bytes = await levelsOf(device, input);
  const out = galleryEffect(
    { data: bytes, width, height },
    props.effect as GalleryEffect,
    gallerySettings(props, scale),
  );
  // A plain loop: `Float32Array.from` with a map is slow on a big picture.
  const floats = new Float32Array(out.length);
  for (let i = 0; i < out.length; i++) floats[i] = out[i] / 255;
  const made = pictureOfFloats(device, width, height, floats);
  const shown = runPixelPass(
    device,
    WITH_ALPHA,
    input,
    {},
    {
      pictures: { made },
    },
  );
  closePicture(device, made);
  return shown;
};
