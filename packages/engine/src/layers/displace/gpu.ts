import { blurPicture } from '../../render/gpu/blur';
import { pictureOfPhoto } from '../../render/gpu/other-photo';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture, floatsOf, type Picture } from '../../render/gpu/picture';
import { remappedPicture } from '../../render/gpu/remap';
import type { GpuContext, GpuRenderer } from '../../render/gpu/renderer';
import { stretchedPicture } from '../../render/gpu/resample';
import type { displace } from './spec';

type GpuProps = Parameters<GpuRenderer<typeof displace.props>>[1];

/*
 * Worker only. Displace on the GPU (`render.ts`, `filters/displace.ts`):
 * the map (the picture under the layer or another photo) smoothed and
 * fitted to the picture, its red sending each pixel across and its green
 * down, read between pixels in floats. The map's light is not rounded,
 * nor clipped when it is centered.
 */

/** The map tiled at its own size (smaller in a preview), `w` × `h` a tile. */
const TILE: PixelPass = {
  name: 'displace tile',
  values: ['w', 'h'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let tile = vec2f(values.w, values.h);
  let p = vec2f(here) + 0.5;
  let local = p - floor(p / tile) * tile;
  let size = vec2f(textureDimensions(input));
  return sample_at(input, local * size / tile - 0.5);
}
`,
};

/**
 * The map's light as floats (straight RGBA, 0–1, `input`'s size): the
 * picture under the layer or another photo, smoothed, then stretched to
 * the picture or tiled at its own size (smaller in a preview).
 */
export async function displaceLights(
  input: Picture,
  props: GpuProps,
  context: GpuContext,
): Promise<Float32Array> {
  const { device, scale } = context;
  // Under a layer, the picture under it; elsewhere the input is it.
  const read =
    props.from === 'under'
      ? (context.under ?? input)
      : await pictureOfPhoto(context.photo, props.photos[0]);
  if (!read) throw new Error('Pick the photo to displace by.');
  const { width, height } = input;
  const made: Picture[] = [];
  const smooth =
    props.smooth > 0 ? blurPicture(device, read, props.smooth * scale) : read;
  if (smooth !== read) made.push(smooth);
  let lights = smooth;
  if (props.fit === 'tile') {
    lights = runPixelPass(
      device,
      TILE,
      smooth,
      {
        w: Math.max(1, smooth.width * scale),
        h: Math.max(1, smooth.height * scale),
      },
      { width, height },
    );
  } else if (smooth.width !== width || smooth.height !== height) {
    lights = stretchedPicture(device, smooth, input);
  }
  if (lights !== smooth) made.push(lights);
  const floats = await floatsOf(device, lights);
  for (const picture of made) closePicture(device, picture);
  return floats;
}

export const gpuDisplace: GpuRenderer<typeof displace.props> = async (
  input,
  props,
  context,
) => {
  const { device, scale } = context;
  const { width, height } = input;
  const floats = await displaceLights(input, props, context);
  // Where the map shows nothing (a byte's alpha of 0) it is black, as a
  // canvas holds it.
  for (let i = 0; i < floats.length; i += 4) {
    if (floats[i + 3] * 255 < 0.5) floats.fill(0, i, i + 3);
  }
  // Centered: the map's red and green moved so their averages are middle gray.
  const shift = [0, 0];
  if (props.centered) {
    const sum = [0, 0];
    let n = 0;
    for (let i = 0; i < floats.length; i += 4) {
      if (floats[i + 3] * 255 < 0.5) continue;
      sum[0] += floats[i] * 255;
      sum[1] += floats[i + 1] * 255;
      n++;
    }
    if (n) {
      shift[0] = 128 - sum[0] / n;
      shift[1] = 128 - sum[1] / n;
    }
  }
  const kx = (props.horizontal / 100) * scale;
  const ky = (props.vertical / 100) * scale;
  const map = new Float32Array(width * height * 2);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      map[p * 2] = x + (floats[p * 4] * 255 + shift[0] - 128) * kx;
      map[p * 2 + 1] = y + (floats[p * 4 + 1] * 255 + shift[1] - 128) * ky;
    }
  }
  return remappedPicture(
    device,
    input,
    map,
    props.edges === 'wrap' ? 'wrap' : 'hold',
  );
};
