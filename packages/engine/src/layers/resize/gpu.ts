import { rgbaOf } from '../../render/gpu/color';
import { framedPicture } from '../../render/gpu/frame';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture, type Picture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { partOfPicture } from '../../render/gpu/resample';
import { filteredPicture } from '../../render/gpu/resample-filter';
import {
  type ResizePlan,
  type resize,
  resizeFilter,
  resizePlan,
  resizeTargetAt,
  SMOOTHING_FILTERS,
} from './spec';

/*
 * Worker only. Resize on the GPU (`render.ts`): Photoshop's filters as
 * `resamplePixels` makes them (`render/gpu/resample-filter.ts`). The
 * canvas's own smoothing, which the 8-bit engine leaves to the browser,
 * is the filter it stands for (`SMOOTHING_FILTERS`), widened where it
 * shrinks so every pixel counts; Pixelated, the nearest pixel.
 */

/** The pixel of `area` (`x`, `y`, `kx` × `ky` pixels a new pixel) nearest each new pixel's middle. */
const PIXELATED: PixelPass = {
  name: 'pixelated',
  values: ['x', 'y', 'kx', 'ky'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let p = vec2f(values.x, values.y) + (vec2f(here) + 0.5) * vec2f(values.kx, values.ky);
  return load_at(input, vec2i(floor(p)));
}
`,
};

function scaled(
  device: GPUDevice,
  input: Picture,
  { area, width, height }: ResizePlan,
  smoothing: string,
  reduceNoise: number,
): Picture {
  const filter =
    resizeFilter(smoothing, area, width, height) ??
    SMOOTHING_FILTERS[smoothing];
  if (filter) {
    const whole =
      area.x === 0 &&
      area.y === 0 &&
      area.width === input.width &&
      area.height === input.height;
    const part = whole
      ? input
      : partOfPicture(device, input, {
          x: area.x / input.width,
          y: area.y / input.height,
          width: area.width / input.width,
          height: area.height / input.height,
        });
    const out = filteredPicture(
      device,
      part,
      width,
      height,
      filter,
      reduceNoise,
    );
    if (part !== input) closePicture(device, part);
    return out;
  }
  return runPixelPass(
    device,
    PIXELATED,
    input,
    {
      x: area.x,
      y: area.y,
      kx: area.width / width,
      ky: area.height / height,
    },
    { width, height },
  );
}

export const gpuResize: GpuRenderer<typeof resize.props> = (
  input,
  props,
  { device, scale },
) => {
  const target = resizeTargetAt(input, props, scale);
  if (!target) return input;
  const plan = resizePlan(input, target, props);
  const out = scaled(device, input, plan, props.smoothing, props.reduceNoise);
  if (!plan.canvas) return out;
  const framed = framedPicture(device, out, plan.canvas, {
    at: plan.canvas,
    background: rgbaOf(props.background),
  });
  closePicture(device, out);
  return framed;
};
