import { GpuTileSink } from '../../gpu/model-tiles';
import { type PixelPass, runPixelPass } from '../../gpu/pass';
import { closePicture, levelsOf, type Picture } from '../../gpu/picture';
import type { GpuRenderer } from '../../gpu/renderer';
import { sizedPicture } from '../../gpu/resample-filter';
import { drawInto } from './pixel-model';
import { type Redraw, smallerBy } from './redrawn';

/*
 * Worker only. A picture drawn again by a model on the GPU (`redrawn.ts`):
 * the model sees it in 8 bits, its tiles are laid unrounded
 * (`GpuTileSink`), and its change is put on the picture in floats. What
 * the model saw clipped away (light past white, colors past sRGB) stays:
 * the model's change is put on the picture as it is.
 */

/** The picture moved toward what the model drew (`drawn`) by `amount`, from what it saw of it. */
const MIX: PixelPass = {
  name: 'redrawn: mix',
  values: ['amount'],
  pictures: ['drawn'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let seen = clamp(color.rgb, vec3f(0.0), vec3f(1.0));
  let clean = textureLoad(drawn, here, 0).rgb;
  return vec4f(color.rgb + (clean - seen) * values.amount, color.a);
}
`,
};

/** What of a picture the model sees: no light past white, no color past sRGB. */
const SEEN: PixelPass = {
  name: 'redrawn: seen',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  return clamp(color, vec4f(0.0), vec4f(1.0));
}
`,
};

/** What the model changed of a smaller one (`seen`, `drawn`), laid back on the picture read between its pixels. */
const LAY_BACK: PixelPass = {
  name: 'redrawn: lay back',
  values: ['across', 'down'],
  pictures: ['drawn', 'seen'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let at = (vec2f(here) + 0.5) * vec2f(values.across, values.down) - 0.5;
  let change = sample_at(drawn, at).rgb - sample_at(seen, at).rgb;
  return vec4f(color.rgb + change, color.a);
}
`,
};

/** The picture as it came and as it is now, the first's change put on by `amount`. */
const TOWARD: PixelPass = {
  name: 'redrawn: toward',
  values: ['amount'],
  pictures: ['now'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  return vec4f(mix(color.rgb, textureLoad(now, here, 0).rgb, values.amount), color.a);
}
`,
};

type Context = Parameters<GpuRenderer<never>>[2];

export async function redrawnOnGpu(
  { model, amount, passes }: Redraw,
  input: Picture,
  { device, status, progress, check }: Context,
): Promise<Picture> {
  if (amount <= 0) return input;
  const drawnOf = async (picture: Picture) => {
    const { width, height } = picture;
    const levels = { width, height, data: await levelsOf(device, picture) };
    const sink = new GpuTileSink(device, width, height);
    try {
      await drawInto(model, levels, sink, { status, progress, check });
      return sink.picture;
    } catch (error) {
      closePicture(device, sink.picture);
      throw error;
    }
  };
  let now = input;
  const made = (next: Picture) => {
    if (now !== input) closePicture(device, now);
    now = next;
  };
  try {
    for (const times of passes) {
      if (times <= 1) {
        const drawn = await drawnOf(now);
        const by = passes.length === 1 ? amount : 1;
        made(
          runPixelPass(
            device,
            MIX,
            now,
            { amount: by },
            { pictures: { drawn } },
          ),
        );
        closePicture(device, drawn);
        continue;
      }
      const { width, height } = smallerBy(input, times);
      const sized = sizedPicture(device, now, width, height);
      const seen = runPixelPass(device, SEEN, sized, {});
      if (sized !== now) closePicture(device, sized);
      try {
        const drawn = await drawnOf(seen);
        made(
          runPixelPass(
            device,
            LAY_BACK,
            now,
            { across: width / input.width, down: height / input.height },
            { pictures: { drawn, seen } },
          ),
        );
        closePicture(device, drawn);
      } finally {
        closePicture(device, seen);
      }
    }
    if (amount >= 1 || (passes.length === 1 && passes[0] <= 1)) return now;
    const mixed = runPixelPass(
      device,
      TOWARD,
      input,
      { amount },
      { pictures: { now } },
    );
    closePicture(device, now);
    return mixed;
  } catch (error) {
    if (now !== input) closePicture(device, now);
    throw error;
  }
}
