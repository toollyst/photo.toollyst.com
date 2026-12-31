import { toLinear } from '../../core/color/color-space';
import type { Planes } from '../../filters/planes';
import { floatsOf, type Picture, pictureOfFloats } from './picture';

/*
 * Worker only. A filter whose passes are not on the GPU yet, run on the
 * CPU in floats: the picture read off the GPU as `filters/planes.ts`'s
 * planes (premultiplied, 0–255, in linear light when asked), changed by
 * the same pure function the 8-bit engine uses, and put back, nothing
 * rounded or clipped on the way. Slow at full size (the picture crosses
 * twice); a bridge until the filter has its own passes.
 */

/** sRGB's curve both ways, odd round 0 (`WGSL_COLOR`'s `linear_of`, `encoded_of`). */
const linearOf = (v: number) => Math.sign(v) * toLinear(Math.abs(v));
const encodedOf = (l: number) => {
  const a = Math.abs(l);
  return (
    Math.sign(l) * (a <= 0.0031308 ? a * 12.92 : 1.055 * a ** (1 / 2.4) - 0.055)
  );
};

/** The picture as planes; a new picture from what `change` makes of them. */
export async function onPlanes(
  device: GPUDevice,
  picture: Picture,
  change: (planes: Planes) => Planes,
  linear = false,
): Promise<Picture> {
  const { width, height } = picture;
  const data = await floatsOf(device, picture);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    for (let c = 0; c < 3; c++) {
      const v = linear ? linearOf(data[i + c]) : data[i + c];
      data[i + c] = v * 255 * a;
    }
    data[i + 3] = a * 255;
  }
  const out = change({ width, height, data }).data;
  const floats = new Float32Array(out.length);
  for (let i = 0; i < out.length; i += 4) {
    const a = out[i + 3];
    floats[i + 3] = a / 255;
    if (a <= 0) continue;
    for (let c = 0; c < 3; c++) {
      const v = out[i + c] / a;
      floats[i + c] = linear ? encodedOf(v) : v;
    }
  }
  return pictureOfFloats(device, width, height, floats);
}
