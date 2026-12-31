import {
  developRawFloats,
  type RawPixels,
  rawDevelopPlan,
  rawGain,
  unpackRawPixels,
} from '../../core/color/raw-develop';
import { assetBytes } from '../../render/assets';
import { assetTable } from '../../render/gpu/asset-tables';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { pictureOfFloats } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { raw } from './spec';

/*
 * Worker only. A camera RAW developed on the GPU from its linear 16-bit
 * values (`core/color/raw-develop.ts` says how): the same gain, white balance and
 * roll-off as the 8-bit develop, in floats, nothing rounded to bytes. The
 * values go up once as a table (`assetTable`: kept per device, let go with
 * the asset and under the memory budget), so a slider moved only runs the
 * pass. A RAW whose values are past the GPU's buffer limit is developed in
 * floats on the CPU (`developRawFloats`) and put up as the picture.
 */

const DEVELOP: PixelPass = {
  name: 'raw develop',
  values: [
    'raw_width',
    'raw_height',
    'sx',
    'sy',
    'across',
    'down',
    'per',
    'wr',
    'wg',
    'wb',
    'knee',
  ],
  table: true,
  code: /* wgsl */ `
fn camera_at(x: u32, y: u32) -> vec3f {
  let i = (y * u32(values.raw_width) + x) * 3u;
  return vec3f(table[i], table[i + 1u], table[i + 2u]);
}
fn pixel(color: vec4f) -> vec4f {
  let last = vec2u(u32(values.raw_width) - 1u, u32(values.raw_height) - 1u);
  var sum = vec3f(0.0);
  for (var j = 0u; j < u32(values.down); j++) {
    let ry = min(last.y, u32(floor((f32(here.y) + (f32(j) + 0.5) / values.down) * values.sy)));
    for (var i = 0u; i < u32(values.across); i++) {
      let rx = min(last.x, u32(floor((f32(here.x) + (f32(i) + 0.5) / values.across) * values.sx)));
      sum += camera_at(rx, ry);
    }
  }
  var c = sum * (values.per * vec3f(values.wr, values.wg, values.wb));
  let top = max(c.r, max(c.g, c.b));
  let knee = values.knee;
  if (top > knee) {
    let rolled = knee + (1.0 - knee) * (1.0 - exp(-(top - knee) / (1.0 - knee)));
    c *= rolled / top;
  }
  return vec4f(encoded_of(c.r), encoded_of(c.g), encoded_of(c.b), 1.0);
}
`,
};

/** The last RAW read, kept for a RAW developed on the CPU. */
let kept: { id: string; pixels: RawPixels } | null = null;

async function pixelsOf(id: string): Promise<RawPixels> {
  if (kept?.id === id) return kept.pixels;
  const bytes = await assetBytes(id);
  const pixels = bytes ? unpackRawPixels(bytes) : null;
  if (!pixels) throw new Error('This RAW’s camera data is missing.');
  kept = { id, pixels };
  return pixels;
}

/** RAWs whose values are past the GPU's buffer limit, by device. */
const tooLarge = new WeakMap<GPUDevice, Set<string>>();

/** Thrown by a table's `make` when the RAW's values won't go up. */
class PastLimit extends Error {}

export const gpuRaw: GpuRenderer<typeof raw.props> = async (
  input,
  props,
  { device, status },
) => {
  // Never the picture passed on as if it were developed.
  if (!props.linear) {
    throw new Error(
      'This Camera RAW layer has no camera data: it develops only a photo opened from a RAW file.',
    );
  }
  const id = props.linear;
  status('Developing the RAW…');
  if (!tooLarge.get(device)?.has(id)) {
    try {
      const { buffer, info } = await assetTable(device, id, async () => {
        const pixels = await pixelsOf(id);
        if (
          pixels.data.length * 4 >
          device.limits.maxStorageBufferBindingSize
        ) {
          throw new PastLimit();
        }
        // On the GPU now: the CPU's copy isn't needed for it.
        if (kept?.id === id) kept = null;
        return {
          table: Float32Array.from(pixels.data),
          info: {
            width: pixels.width,
            height: pixels.height,
            gain: rawGain(pixels),
          },
        };
      });
      const plan = rawDevelopPlan(info, props, input, () => info.gain);
      return runPixelPass(
        device,
        DEVELOP,
        input,
        {
          raw_width: info.width,
          raw_height: info.height,
          sx: plan.sx,
          sy: plan.sy,
          across: plan.across,
          down: plan.down,
          per: plan.per,
          wr: plan.wr,
          wg: plan.wg,
          wb: plan.wb,
          knee: plan.knee,
        },
        { table: buffer, width: plan.width, height: plan.height },
      );
    } catch (error) {
      if (!(error instanceof PastLimit)) throw error;
      let known = tooLarge.get(device);
      if (!known) {
        known = new Set();
        tooLarge.set(device, known);
      }
      known.add(id);
    }
  }
  const pixels = await pixelsOf(id);
  const size = { width: input.width, height: input.height };
  return pictureOfFloats(
    device,
    size.width,
    size.height,
    developRawFloats(pixels, props, size),
  );
};
