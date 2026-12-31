import {
  developRawFloats,
  type RawDevelop,
  type RawPixels,
  rawDevelopPlan,
  rawGain,
  rawWhite,
  unpackRawPixels,
} from '../../core/color/raw-develop';
import type { Size } from '../../core/types';
import { assetBytes } from '../../render/assets';
import { assetTable, uploadTable } from '../../render/gpu/asset-tables';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { type Picture, pictureOfFloats } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { assets } from '../../render/state';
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

async function readPixels(id: string): Promise<RawPixels> {
  if (kept?.id === id) return kept.pixels;
  const bytes = await assetBytes(id);
  const pixels = bytes ? unpackRawPixels(bytes) : null;
  if (!pixels) throw new Error('This RAW’s camera data is missing.');
  return pixels;
}

async function pixelsOf(id: string): Promise<RawPixels> {
  const pixels = await readPixels(id);
  kept = { id, pixels };
  return pixels;
}

/** The size of a RAW's camera data, from the start of its file; null when there is none. */
export async function rawSize(id: string): Promise<Size | null> {
  const head = await assets.get(id)?.blob.slice(0, 12).arrayBuffer();
  if (head?.byteLength !== 12) return null;
  const view = new DataView(head);
  return { width: view.getUint32(4, true), height: view.getUint32(8, true) };
}

/** The automatic gain (`rawGain`) of the RAWs read, by asset: the same file, the same gain. */
const gains = new Map<string, number>();

function gainOf(id: string, pixels: RawPixels): number {
  const gain = gains.get(id) ?? rawGain(pixels);
  gains.set(id, gain);
  return gain;
}

/** The linear light a RAW's channels are clipped at as `develop` develops it (`rawWhite`). */
export async function rawWhiteOf(id: string, develop: RawDevelop) {
  const auto = develop.auto ?? true;
  const known = auto ? gains.get(id) : 1;
  return rawWhite(develop, known ?? gainOf(id, await readPixels(id)));
}

/**
 * The picture of a RAW's camera data as it is (white at 1, nothing rolled
 * off), `size` big, the caller's: its values on the GPU only meanwhile, so
 * RAWs developed one after another hold one's. `input`: any picture.
 */
export async function cameraPicture(
  device: GPUDevice,
  input: Picture,
  id: string,
  size: Size,
): Promise<Picture> {
  const pixels = await readPixels(id);
  const settings = { auto: false, pastWhite: true };
  if (pixels.data.length * 4 > device.limits.maxStorageBufferBindingSize) {
    return pictureOfFloats(
      device,
      size.width,
      size.height,
      developRawFloats(pixels, settings, size),
    );
  }
  const plan = rawDevelopPlan(pixels, settings, size, () => 1);
  const table = uploadTable(device, Float32Array.from(pixels.data));
  try {
    return developed(device, input, table, pixels, plan);
  } finally {
    // What was handed to the GPU keeps it until it is done.
    table.destroy();
  }
}

/** A RAW's values (`table`, `raw` big) developed as `plan` says. */
const developed = (
  device: GPUDevice,
  input: Picture,
  table: GPUBuffer,
  raw: Size,
  plan: ReturnType<typeof rawDevelopPlan>,
) =>
  runPixelPass(
    device,
    DEVELOP,
    input,
    {
      raw_width: raw.width,
      raw_height: raw.height,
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
    { table, width: plan.width, height: plan.height },
  );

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
            gain: gainOf(id, pixels),
          },
        };
      });
      const plan = rawDevelopPlan(info, props, input, () => info.gain);
      return developed(device, input, buffer, info, plan);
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
