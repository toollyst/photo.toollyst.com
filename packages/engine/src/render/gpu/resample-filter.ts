import {
  filterTaps,
  halvesFirst,
  preserveAmount,
  type ResampleMethod,
  type Taps,
} from '../../core/resample-filter';
import { type PixelPass, runPixelPass } from './pass';
import { closePicture, type Picture } from './picture';

/*
 * Worker only. Photoshop's Image Size resampling on the GPU
 * (`core/resample-filter.ts`'s `resamplePixels`, the same taps and steps):
 * Nearest Neighbor, or far reductions halved exactly first, then the
 * filter across and down in premultiplied color, and Preserve Details'
 * sharpening; in floats, nothing rounded, colors not clipped.
 */

const NEAREST: PixelPass = {
  name: 'nearest',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let source = textureDimensions(input);
  let k = vec2f(source) / vec2f(textureDimensions(output));
  let at = min(vec2u(floor((vec2f(here) + 0.5) * k)), source - 1u);
  return textureLoad(input, at, 0);
}
`,
};

/** Exactly half each way, the mean of four in premultiplied color (an odd edge left out). */
const HALVE: PixelPass = {
  name: 'halve',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let last = textureDimensions(input) - 1u;
  let a = min(here * 2u, last);
  let b = min(here * 2u + 1u, last);
  var sum = vec4f(0.0);
  for (var k = 0u; k < 4u; k++) {
    let c = textureLoad(input, vec2u(select(a.x, b.x, (k & 1u) == 1u), select(a.y, b.y, k >= 2u)), 0);
    sum += vec4f(c.rgb * c.a, c.a);
  }
  if (sum.a <= 0.0) { return vec4f(0.0); }
  return vec4f(sum.rgb / sum.a, sum.a / 4.0);
}
`,
};

/** The filter across, of the input's rows from `top`: premultiplied out, for `DOWN`. */
const ACROSS: PixelPass = {
  name: 'filter across',
  values: ['to', 'count', 'top'],
  table: true,
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let last = i32(textureDimensions(input).x) - 1;
  let count = u32(values.count);
  let start = i32(table[here.x]);
  let row = here.y + u32(values.top);
  var sum = vec4f(0.0);
  for (var k = 0u; k < count; k++) {
    let w = table[u32(values.to) + here.x * count + k];
    if (w == 0.0) { continue; }
    let c = textureLoad(input, vec2u(u32(clamp(start + i32(k), 0, last)), row), 0);
    sum += vec4f(c.rgb, 1.0) * c.a * w;
  }
  return sum;
}
`,
};

/** The filter down, over `ACROSS`'s premultiplied rows: straight out, alpha within 0–1. */
const DOWN: PixelPass = {
  name: 'filter down',
  values: ['to', 'count'],
  table: true,
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let last = i32(textureDimensions(input).y) - 1;
  let count = u32(values.count);
  let start = i32(table[here.y]);
  var sum = vec4f(0.0);
  for (var k = 0u; k < count; k++) {
    let w = table[u32(values.to) + here.y * count + k];
    if (w == 0.0) { continue; }
    sum += textureLoad(input, vec2u(here.x, u32(clamp(start + i32(k), 0, last))), 0) * w;
  }
  let a = clamp(sum.a, 0.0, 1.0);
  if (a <= 0.0) { return vec4f(0.0); }
  return vec4f(sum.rgb / a, a);
}
`,
};

/** Each pixel pushed from its 3 × 3 binomial blur by `amount`, every channel, alpha within 0–1. */
const UNSHARP: PixelPass = {
  name: 'preserve details',
  values: ['amount'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let at = vec2i(here);
  var blur = vec4f(0.0);
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let w = f32((2 - abs(i)) * (2 - abs(j)));
      blur += load_at(input, at + vec2i(i, j)) * w;
    }
  }
  let out = color + (color - blur / 16.0) * values.amount;
  return vec4f(out.rgb, clamp(out.a, 0.0, 1.0));
}
`,
};

const tableOf = ({ start, weights }: Taps) => {
  const table = new Float32Array(start.length + weights.length);
  table.set(start);
  table.set(weights, start.length);
  return table;
};

/**
 * `picture` made `width` × `height` by `method`, as `resamplePixels` makes
 * it; Preserve Details keeps less of its sharpening as `reduceNoise`
 * (0–100) rises. A new picture; `picture` is left to the caller.
 */
export function filteredPicture(
  device: GPUDevice,
  picture: Picture,
  width: number,
  height: number,
  method: ResampleMethod,
  reduceNoise = 0,
): Picture {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (method === 'nearest') {
    return runPixelPass(device, NEAREST, picture, {}, { width: w, height: h });
  }
  let source = picture;
  const swap = (next: Picture) => {
    if (source !== picture) closePicture(device, source);
    source = next;
  };
  while (halvesFirst(source.width, source.height, w, h)) {
    swap(
      runPixelPass(
        device,
        HALVE,
        source,
        {},
        {
          width: Math.max(1, Math.floor(source.width / 2)),
          height: Math.max(1, Math.floor(source.height / 2)),
        },
      ),
    );
  }
  const across = filterTaps(source.width, w, method);
  const down = filterTaps(source.height, h, method);
  const enlarged = w * h > source.width * source.height;
  swap(
    runPixelPass(
      device,
      ACROSS,
      source,
      { to: w, count: across.count, top: 0 },
      { table: tableOf(across), width: w, height: source.height },
    ),
  );
  swap(
    runPixelPass(
      device,
      DOWN,
      source,
      { to: h, count: down.count },
      { table: tableOf(down), width: w, height: h },
    ),
  );
  if (method === 'preserve-details') {
    const amount = preserveAmount(enlarged, reduceNoise);
    if (amount !== 0) {
      swap(runPixelPass(device, UNSHARP, source, { amount }));
    }
  }
  return source;
}

/** `taps` for output places `from` to `to` only, their starts still in the whole source. */
const tapsPart = (taps: Taps, from: number, to: number): Taps => ({
  start: taps.start.subarray(from, to),
  count: taps.count,
  weights: taps.weights.subarray(from * taps.count, to * taps.count),
});

/**
 * Parts (`boxes`) of `picture` at `width` × `height` as `sizedPicture`
 * makes it, each handed to `each` (then let go): the same taps for the
 * same pixels, so the parts put together are that picture exactly, and
 * none of them is larger than its box. For a size past what one texture
 * holds (a shot sized up for a panorama).
 */
export async function sizedParts(
  device: GPUDevice,
  picture: Picture,
  width: number,
  height: number,
  boxes: { x: number; y: number; width: number; height: number }[],
  each: (part: Picture, box: (typeof boxes)[number]) => Promise<void>,
) {
  const source = halvedFor(device, picture, width, height);
  const across = filterTaps(source.width, width, 'bicubic');
  const down = filterTaps(source.height, height, 'bicubic');
  try {
    for (const box of boxes) {
      const columns = tapsPart(across, box.x, box.x + box.width);
      const rows = tapsPart(down, box.y, box.y + box.height);
      const wide = runPixelPass(
        device,
        ACROSS,
        source,
        { to: box.width, count: columns.count, top: 0 },
        { table: tableOf(columns), width: box.width, height: source.height },
      );
      const part = runPixelPass(
        device,
        DOWN,
        wide,
        { to: box.height, count: rows.count },
        { table: tableOf(rows), width: box.width, height: box.height },
      );
      closePicture(device, wide);
      try {
        await each(part, box);
      } finally {
        closePicture(device, part);
      }
    }
  } finally {
    if (source !== picture) closePicture(device, source);
  }
}

/**
 * `picture` at `width` × `height` as the 8-bit engine's canvas draws one
 * to a size (its high-quality smoothing, Resize's `SMOOTHING_FILTERS`:
 * Photoshop's bicubic, widened where it shrinks), edges held; the picture
 * itself when it is that size already. The caller closes what comes back
 * unless it is `picture`.
 */
export function sizedPicture(
  device: GPUDevice,
  picture: Picture,
  width: number,
  height: number,
): Picture {
  return picture.width === width && picture.height === height
    ? picture
    : filteredPicture(device, picture, width, height, 'bicubic');
}

/** Halved exactly while `halvesFirst` says, as `filteredPicture` does first: `picture` itself when it isn't. */
function halvedFor(
  device: GPUDevice,
  picture: Picture,
  width: number,
  height: number,
): Picture {
  let source = picture;
  while (halvesFirst(source.width, source.height, width, height)) {
    const half = runPixelPass(
      device,
      HALVE,
      source,
      {},
      {
        width: Math.max(1, Math.floor(source.width / 2)),
        height: Math.max(1, Math.floor(source.height / 2)),
      },
    );
    if (source !== picture) closePicture(device, source);
    source = half;
  }
  return source;
}

/** Rows of `sizedPicture`'s picture, a band at a time (`sizer`). */
export type Sizer = {
  /** Rows `top`–`bottom` (not included) of the sized picture, a new picture of theirs. */
  rows(top: number, bottom: number): Picture;
  /** The rows of the source (whole rows, from 0) rows `top`–`bottom` read. */
  reads(top: number, bottom: number): [number, number];
  close(): void;
};

/**
 * `sizedPicture`'s picture of `picture` at `width` × `height` (not its
 * size), made a band of rows at a time: the same taps for the same
 * pixels, each row across from the source rows it reads only, so the
 * bands put together are that picture exactly and none holds more than
 * its rows. Halved first where it shrinks far, once.
 */
export function sizer(
  device: GPUDevice,
  picture: Picture,
  width: number,
  height: number,
): Sizer {
  const source = halvedFor(device, picture, width, height);
  const across = filterTaps(source.width, width, 'bicubic');
  const down = filterTaps(source.height, height, 'bicubic');
  const last = source.height - 1;
  const reads = (top: number, bottom: number): [number, number] => {
    let first = last;
    let end = 0;
    for (let y = top; y < bottom; y++) {
      const start = down.start[y];
      first = Math.min(first, Math.max(0, Math.min(last, start)));
      end = Math.max(end, Math.max(0, Math.min(last, start + down.count - 1)));
    }
    return [first, end];
  };
  return {
    reads,
    rows(top, bottom) {
      // Down reads source rows within these (clamped to the picture as
      // its taps are), so across works out only them, from row `first`.
      const [first, end] = reads(top, bottom);
      const wide = runPixelPass(
        device,
        ACROSS,
        source,
        { to: width, count: across.count, top: first },
        { table: tableOf(across), width, height: end - first + 1 },
      );
      const part = tapsPart(down, top, bottom);
      const shifted = {
        ...part,
        start: part.start.map((start) => start - first),
      };
      const out = runPixelPass(
        device,
        DOWN,
        wide,
        { to: bottom - top, count: down.count },
        { table: tableOf(shifted), width, height: bottom - top },
      );
      closePicture(device, wide);
      return out;
    },
    close() {
      if (source !== picture) closePicture(device, source);
    },
  };
}
