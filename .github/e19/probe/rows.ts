import { rowBands } from '../../../packages/engine/src/core/picture-tiles';
import {
  BUFFER,
  MAP_READ,
} from '../../../packages/engine/src/render/gpu/flags';
import { computePipeline } from '../../../packages/engine/src/render/gpu/pass';
import {
  closePicture,
  newPicture,
  type Picture,
} from '../../../packages/engine/src/render/gpu/picture';
import { holding } from '../../../packages/engine/src/render/spill-work';

/*
 * Worker only. The rank filter of a large window (`rank.ts`): each channel
 * the value of a given rank in the square `r` pixels round each pixel,
 * edges held. Values are counted in steps, a sixteenth of a level: an
 * order statistic of values in steps is the step of the order statistic,
 * so the result is within half a step (1/8160) of the exact one, and exact
 * on a picture of whole levels (each level is a step).
 *
 * A thread slides a histogram of steps along seven rows at once: the
 * middle row's window whole, and for each other row only how its window
 * differs from that one (the few rows at its ends), so a pixel costs about
 * a seventh of its window's side. Counts are in three tiers (a step, 16
 * and 256 of them), 16 bits each, two to a word: a row's own count is the
 * sum of the middle's and its difference, right whatever sign the
 * difference has, as the words' sum wraps.
 *
 * A histogram holds the steps of ordinary light. A value outside only
 * counts as below or above it, so a bright place costs nothing where no
 * answer is in it; where one is, the thread's rows are gone over again
 * from the lowest answer it found on (`wide`), up or down only, so it ends.
 *
 * The method is the one Weiss gives (Fast Median and Bilateral Filtering,
 * SIGGRAPH 2006), written anew.
 */

/** Steps of a value: 16 a level, so whole levels are whole steps. */
export const STEPS = 255 * 16;
/** Steps a histogram holds at first, and the first of them: −0.25 to 1.63 times white. */
const BINS = 7680;
const FIRST_STEP = -1024;
/** Counts of the values above a histogram's steps: 32 to each doubling of the distance, in 256 steps. */
const ABOVE = 608;
/** Values a run counts into each histogram, about, so none keeps the GPU long. */
const RUN_VALUES = 8192;
const WORKGROUP = 64;
/** No step at all: past the farthest one (±2,000,000,000). */
const NONE = 0x7fffffff;

/** How the rows are gone over. */
export type Sweep = {
  /** Rows that share a histogram, odd. */
  rows: number;
  /** Histograms at once at the most: a multiple of 64, and with `wide` times fewer too. */
  threads: number;
  /** How many times as many steps a histogram holds when rows are gone over again, with as many times fewer at once. */
  wide: 1 | 2 | 4;
  /** The most bytes the histograms may take, and a band of rows' floats. */
  counts: number;
  band: number;
};

/** Chosen on a Mac's GPU (docs/build/items/E-19.md). */
export const SWEEP: Sweep = {
  rows: 7,
  threads: 2048,
  wide: 4,
  counts: 256 * 1024 * 1024,
  band: 96 * 1024 * 1024,
};

/** Words of one histogram of `bins` steps: its three tiers, those above, and a word nothing reads. */
const histogramWords = (bins: number) =>
  (bins + bins / 16 + bins / 256 + ABOVE + 2) >> 1;
/** Words a thread keeps: a histogram for each row, then what it knows of them from run to run. */
const threadWords = (rows: number, bins: number) =>
  rows * histogramWords(bins) + 4 + 2 * rows;

const shaderOf = (rows: number, bins: number) => {
  const K = (rows - 1) / 2;
  /** A number for each row on one side of the middle one. */
  const side = `vec${K}i`;
  return /* wgsl */ `
struct Params {
  radius: i32,
  goal: i32,
  width: i32,
  height: i32,
  // The band's first row, and its floats a row.
  top: i32,
  stride: u32,
  // Pixels of a row a thread takes.
  span: i32,
  // This run's jobs.
  first: u32,
  count: u32,
  // Its columns of each window's way along.
  start: i32,
  end: i32,
  padding: i32,
}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> out: array<f32>;
@group(0) @binding(2) var<uniform> params: Params;
@group(0) @binding(3) var<storage, read_write> counts: array<u32>;
// A thread's middle row, first pixel, channel and way, and first step.
@group(0) @binding(4) var<storage, read> jobs: array<vec4i>;
// Where each job is to go on from, up and down.
@group(0) @binding(5) var<storage, read_write> found: array<vec2i>;

const ROWS = ${rows};
const K = ${K};
// The rows of a side, by how far they are from the middle one.
const AWAY = ${side}(${Array.from({ length: K }, (_, i) => i + 1).join(', ')});
const BINS = ${bins}u;
const LAST_TOP = ${bins / 256 - 1}u;
const ABOVE = ${ABOVE}u;
// Where each tier's counts start, two to a word, and one nothing reads.
const SIXTEENS = ${bins}u;
const TOPS = ${bins + bins / 16}u;
const ABOVES = ${bins + bins / 16 + bins / 256}u;
const SPARE = ${bins + bins / 16 + bins / 256 + ABOVE}u;
const WORDS = ${histogramWords(bins)}u;
const NONE = ${NONE};

// Where this thread's words start.
var<private> home: u32;
var<private> channel: u32;
var<private> base: i32;

// How many values of each row's window lie under a place: the middle
// row's, and how many more or fewer those higher and lower have. In
// vectors, not an array: an array a loop reads is kept in memory.
struct Under {
  middle: i32,
  higher: ${side},
  lower: ${side},
}
// The top count the middle row's last answer was in, and what is below it.
var<private> pivot: u32;
var<private> below: Under;
// The lowest count above the steps an answer was in, what lies above the
// steps but under it, and the greatest value under them.
var<private> low: u32;
var<private> under_low: Under;
var<private> most: i32;
var<private> up: bool;
var<private> down: bool;

// Threads side by side see like values: a workgroup's are word by word.
fn word(h: i32, i: u32) -> u32 {
  return home + (u32(h) * WORDS + i) * ${WORKGROUP}u;
}

// Histogram 0 is the middle row's; d and K + d how the rows d above and
// below it differ.
fn row_of(h: i32) -> i32 { return select(-h, h - K, h > K); }
fn under_of(all: Under, h: i32) -> i32 {
  if (h == 0) { return all.middle; }
  return all.middle + select(all.higher[(h - 1) % K], all.lower[(h - 1) % K], h > K);
}

// Which count a distance past the last step is in, and where it starts.
fn above_of(past: u32) -> u32 {
  let q = past / 256u + 32u;
  let k = firstLeadingBit(q) - 5u;
  return (k << 5u) + ((q >> k) & 31u);
}
fn above_from(i: u32) -> u32 {
  return (((32u + (i & 31u)) << (i >> 5u)) - 32u) * 256u;
}

// A value's three counts in a histogram: a word of each tier, and by how much.
struct Place {
  at: vec3u,
  by: vec3u,
}
fn tally(h: i32, p: Place, one: i32) {
  let by = p.by * bitcast<u32>(one);
  counts[word(h, p.at.x)] += by.x;
  counts[word(h, p.at.y)] += by.y;
  counts[word(h, p.at.z)] += by.z;
}

// One column of the windows of the rows round \`y\`, in (1) or out (−1).
fn column(at_x: i32, y: i32, one: i32) {
  let x = clamp(at_x, 0, params.width - 1);
  let r = params.radius;
  for (var dy = -r - K; dy <= r + K; dy++) {
    let v = i32(round(clamp(
      textureLoad(input, vec2i(x, clamp(y + dy, 0, params.height - 1)), 0)[channel] * ${STEPS}.0,
      -2e9, 2e9,
    )));
    // The same three counts for every value, no branch: one outside the
    // steps is counted above them, or in the word nothing reads.
    let less = v < base;
    let s = bitcast<u32>(v) - bitcast<u32>(base);
    let inside = !less && s < BINS;
    let more = !less && s >= BINS;
    let above = above_of(max(s, BINS) - BINS);
    most = max(most, select(-NONE, v, less));
    let i = select(
      vec3u(select(SPARE, ABOVES + above, more), SPARE, SPARE),
      vec3u(s, SIXTEENS + (s >> 4u), TOPS + (s >> 8u)),
      inside,
    );
    let p = Place(i >> vec3u(1u), vec3u(1u) << ((i & vec3u(1u)) * 16u));
    let is_below = select(0, 1, less || s < pivot * 256u);
    let is_under_low = select(0, 1, more && above < low);
    let in_middle = abs(dy) <= r;
    if (in_middle) {
      tally(0, p, one);
      below.middle += one * is_below;
      under_low.middle += one * is_under_low;
    }
    // Only a window's ends tell the rows apart: what the middle row's has
    // there and another's doesn't, and the other way round.
    if (abs(dy) <= r - K) { continue; }
    let by = select(one, -one, in_middle);
    let from_lower = select(select(K + 1, dy - r, dy > r), dy + r + 1, in_middle);
    for (var d = from_lower; d <= K; d++) { tally(K + d, p, by); }
    let from_higher = select(select(K + 1, -dy - r, -dy > r), r - dy + 1, in_middle);
    for (var d = from_higher; d <= K; d++) { tally(d, p, by); }
    let lower = select(${side}(0), ${side}(by), AWAY >= ${side}(from_lower));
    let higher = select(${side}(0), ${side}(by), AWAY >= ${side}(from_higher));
    below.lower += lower * is_below;
    below.higher += higher * is_below;
    under_low.lower += lower * is_under_low;
    under_low.higher += higher * is_under_low;
  }
}

// A row's own two counts in a word.
fn pair(h: i32, i: u32) -> u32 {
  var w = counts[word(0, i)];
  if (h != 0) { w += counts[word(h, i)]; }
  return w;
}
fn count_of(h: i32, i: u32) -> i32 {
  return i32((pair(h, i >> 1u) >> ((i & 1u) * 16u)) & 0xffffu);
}
// Count \`i\` of every row: the middle one's, and by how much the others' differ.
fn counts_of(i: u32) -> Under {
  var all = Under(count_of(0, i), ${side}(0), ${side}(0));
  for (var d = 1; d <= K; d++) {
    let own = AWAY == ${side}(d);
    all.higher += select(${side}(0), ${side}(count_of(d, i) - all.middle), own);
    all.lower += select(${side}(0), ${side}(count_of(K + d, i) - all.middle), own);
  }
  return all;
}
fn moved(all: Under, by: Under, one: i32) -> Under {
  return Under(
    all.middle + by.middle * one,
    all.higher + by.higher * one,
    all.lower + by.lower * one,
  );
}

// The rank's value of row \`h\` at \`x\`, when it is among this go's steps;
// else where the next go is to look.
fn answer(h: i32, x: i32, middle_y: i32, way: i32) {
  let goal = params.goal;
  var under = under_of(below, h);
  var c = pivot;
  while (c > 0u && under > goal) {
    c -= 1u;
    under -= count_of(h, TOPS + c);
  }
  var n = 0;
  loop {
    n = count_of(h, TOPS + c);
    if (under + n > goal || c == LAST_TOP) { break; }
    under += n;
    c += 1u;
  }
  if (h == 0) {
    // The other rows' answers are near: they are looked for from here.
    while (pivot != c) {
      let on = pivot < c;
      if (!on) { pivot -= 1u; }
      below = moved(below, counts_of(TOPS + pivot), select(-1, 1, on));
      if (on) { pivot += 1u; }
    }
  }
  let y = middle_y + row_of(h);
  if (y < 0 || y >= params.height) { return; }
  if (under > goal) {
    if (way <= 0) { down = true; }
    return;
  }
  if (under + n <= goal) {
    if (way < 0) { return; }
    up = true;
    // Of the values above the steps, those that lie under the answer at the most.
    let left = goal - under - n;
    while (low > 0u && under_of(under_low, h) > left) {
      low -= 1u;
      under_low = moved(under_low, counts_of(ABOVES + low), -1);
    }
    return;
  }
  // Which of the 16 counts in it the goal is in, then which of its 16 steps.
  var s = c;
  for (var tier = 0; tier < 2; tier++) {
    let start = select(0u, SIXTEENS, tier == 0) + s * 16u;
    s *= 16u;
    for (var k = 0u; k < 16u; k += 2u) {
      let w = pair(h, (start + k) >> 1u);
      let two = vec2i(vec2u(w & 0xffffu, w >> 16u));
      if (under + two.x > goal) { s += k; break; }
      under += two.x;
      if (under + two.y > goal) { s += k + 1u; break; }
      under += two.y;
    }
  }
  out[u32(y - params.top) * params.stride + u32(x) * 4u + channel] =
    f32(base + i32(s)) / ${STEPS}.0;
}

// What is known of the histograms from run to run, after them.
const KEPT = ${rows * histogramWords(bins)}u;
fn kept(i: i32) -> i32 { return bitcast<i32>(counts[word(0, KEPT + u32(i))]); }
fn keep(i: i32, v: i32) { counts[word(0, KEPT + u32(i))] = bitcast<u32>(v); }
fn kept_under(i: i32) -> Under {
  return Under(
    kept(i),
    ${side}(${Array.from({ length: K }, (_, d) => `kept(i + ${1 + d})`).join(', ')}),
    ${side}(${Array.from({ length: K }, (_, d) => `kept(i + ${1 + K + d})`).join(', ')}),
  );
}
fn keep_under(i: i32, all: Under) {
  keep(i, all.middle);
  for (var d = 0; d < K; d++) {
    keep(i + 1 + d, all.higher[d]);
    keep(i + 1 + K + d, all.lower[d]);
  }
}

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  let me = id.x;
  if (me >= params.count) { return; }
  home = (me / ${WORKGROUP}u) * ${threadWords(rows, bins) * WORKGROUP}u + me % ${WORKGROUP}u;
  let job = jobs[params.first + me];
  let y = job.x;
  let x0 = job.y;
  channel = u32(job.z & 3);
  // 1 only up, −1 only down, 0 both.
  let way = (job.z >> 2u) - 1;
  base = job.w;
  low = ABOVE;
  most = -NONE;
  if (params.start > 0) {
    pivot = u32(kept(0));
    low = u32(kept(1));
    most = kept(2);
    up = (kept(3) & 1) != 0;
    down = (kept(3) & 2) != 0;
    below = kept_under(4);
    under_low = kept_under(4 + ROWS);
  }
  let r = params.radius;
  let columns = min(params.span, params.width - x0) + 2 * r;
  for (var k = params.start; k < min(params.end, columns); k++) {
    for (var one = -1; one <= 1; one += 2) {
      if (one < 0 && k <= 2 * r) { continue; }
      column(x0 + k - select(r, 3 * r + 1, one < 0), y, one);
    }
    if (k < 2 * r) { continue; }
    for (var h = 0; h < ROWS; h++) { answer(h, x0 + k - 2 * r, y, way); }
  }
  keep(0, i32(pivot));
  keep(1, i32(low));
  keep(2, most);
  keep(3, select(0, 1, up) | select(0, 2, down));
  keep_under(4, below);
  keep_under(4 + ROWS, under_low);
  // Up from the lowest count an answer was in, down to the greatest value there is.
  let next = bitcast<i32>(bitcast<u32>(base) + BINS + above_from(low));
  found[params.first + me] = vec2i(
    select(NONE, next, up),
    select(NONE, most - i32(BINS) + 1, down),
  );
}
`;
};

type Limits = Pick<
  GPUSupportedLimits,
  'maxBufferSize' | 'maxStorageBufferBindingSize'
>;

/** Bytes of the counts of `threads` threads: whole workgroups of them. */
const countsBytes = (threads: number, rows: number, bins: number) =>
  Math.ceil(threads / WORKGROUP) * WORKGROUP * threadWords(rows, bins) * 4;

/** Threads at once over histograms of `bins` steps: whole workgroups, as many as the device gives room for. */
function threadsOf(
  limits: Limits,
  { rows, threads, counts }: Sweep,
  bins: number,
) {
  const most = Math.min(
    counts,
    limits.maxBufferSize,
    limits.maxStorageBufferBindingSize,
  );
  const groups = Math.floor(most / countsBytes(WORKGROUP, rows, bins));
  return Math.min(threads / (bins / BINS), groups * WORKGROUP);
}

/** Bytes a job takes: where it is, and where it goes on (there and read back). */
const JOB_BYTES = 16;
const FOUND_BYTES = 8;

/**
 * How a picture is gone over: `parts` of a row, `span` pixels each, to a
 * thread, and bands of whole groups of rows whose jobs run at once, a
 * band's floats in one buffer. As many parts as keep the threads busy with
 * the fewest columns: a part's first window is slid over too.
 */
export function sweepPlan(
  limits: Limits,
  width: number,
  height: number,
  r: number,
  sweep: Sweep = SWEEP,
) {
  const threads = threadsOf(limits, sweep, BINS);
  const groups = Math.ceil(height / sweep.rows);
  // Rows padded to 256 bytes, as a copy from and into a texture wants them.
  const strideBytes = Math.ceil((width * 16) / 256) * 256;
  const bandGroups = Math.max(
    1,
    Math.floor(
      Math.min(
        sweep.band,
        limits.maxBufferSize,
        limits.maxStorageBufferBindingSize,
      ) /
        (strideBytes * sweep.rows),
    ),
  );
  let best = { cost: Number.POSITIVE_INFINITY, parts: 1, each: 1 };
  for (
    let parts = 1;
    parts <= Math.min(width, 64, Math.max(1, Math.floor(threads / 3)));
    parts++
  ) {
    const each = Math.min(
      groups,
      bandGroups,
      Math.max(1, Math.floor(threads / (parts * 3))),
    );
    // A band costs half for the time of its longest thread, half for each thread.
    const busy = Math.ceil(groups / each) * threads + groups * parts * 3;
    const cost = busy * (Math.ceil(width / parts) + r);
    if (cost < best.cost) best = { cost, parts, each };
  }
  const { parts, each } = best;
  const jobs = groups * parts * 3;
  const again = BINS * sweep.wide;
  return {
    parts,
    span: Math.ceil(width / parts),
    strideBytes,
    /** Rows of each band but the last: whole groups of rows. */
    bands: rowBands(height, strideBytes, each * sweep.rows * strideBytes),
    jobs,
    bytes: {
      counts: countsBytes(each * parts * 3, sweep.rows, BINS),
      // Gone over again, a band's jobs at the most: up and down.
      again: countsBytes(
        Math.min(each * parts * 6, threadsOf(limits, sweep, again)),
        sweep.rows,
        again,
      ),
      band: Math.min(height, each * sweep.rows) * strideBytes,
      jobs: jobs * 2 * (JOB_BYTES + 2 * FOUND_BYTES),
    },
  };
}

/** Rows gone over by one thread: its middle row, first pixel, channel and way, and first step. */
type Job = { y: number; x: number; channel: number; way: number; base: number };

/**
 * Each channel of `picture` the value at place `target` of its window's
 * put in order (the square `r` px round each pixel); alpha kept. A new
 * picture. `told` hears how many jobs each go takes.
 */
export async function histogramRank(
  device: GPUDevice,
  picture: Picture,
  r: number,
  target: number,
  sweep: Sweep = SWEEP,
  told?: (jobs: number) => void,
): Promise<Picture> {
  const { width, height } = picture;
  const { limits, queue } = device;
  const plan = sweepPlan(limits, width, height, r, sweep);
  const { bands, span, strideBytes, bytes } = plan;
  const bandRows = bands[0].rows;
  const held = Math.max(bytes.counts, bytes.again) + bytes.band + bytes.jobs;
  return holding(held, async () => {
    const buffers: GPUBuffer[] = [];
    const buffer = (size: number, usage: number) => {
      const made = device.createBuffer({ size, usage });
      buffers.push(made);
      return made;
    };
    const { STORAGE, UNIFORM, COPY_SRC, COPY_DST } = BUFFER;
    let counts = buffer(bytes.counts, STORAGE | COPY_DST);
    const out = buffer(bytes.band, STORAGE | COPY_SRC | COPY_DST);
    const uniform = buffer(48, UNIFORM | COPY_DST);
    const list = buffer(plan.jobs * 2 * JOB_BYTES, STORAGE | COPY_DST);
    const found = buffer(plan.jobs * 2 * FOUND_BYTES, STORAGE | COPY_SRC);
    const read = buffer(
      plan.jobs * 2 * FOUND_BYTES,
      BUFFER.MAP_READ | COPY_DST,
    );
    const result = newPicture(device, width, height);
    const length = Math.max(8, Math.round(RUN_VALUES / (2 * r + sweep.rows)));

    /** The jobs (all of one band) gone over at once as many as fit, the band's floats taken from `source` and put into the result. */
    const goOver = (
      source: Picture,
      band: { y: number; rows: number },
      first: number,
      count: number,
      bins: number,
    ) => {
      const { rows } = sweep;
      const pipeline = computePipeline(
        device,
        'rank histogram',
        shaderOf(rows, bins),
      );
      const group = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: picture.texture.createView() },
          ...[out, uniform, counts, list, found].map((each, i) => ({
            binding: i + 1,
            resource: { buffer: each },
          })),
        ],
      });
      const place = { texture: source.texture, origin: [0, band.y] };
      const layout = {
        buffer: out,
        bytesPerRow: strideBytes,
        rowsPerImage: band.rows,
      };
      const size = [width, band.rows];
      const opening = device.createCommandEncoder({ label: 'rank band' });
      opening.copyTextureToBuffer(place, layout, size);
      queue.submit([opening.finish()]);
      const threads = threadsOf(limits, sweep, bins);
      for (let at = 0; at < count; at += threads) {
        const some = Math.min(threads, count - at);
        for (let start = 0; start < span + 2 * r; start += length) {
          queue.writeBuffer(
            uniform,
            0,
            Int32Array.of(
              r,
              target,
              width,
              height,
              band.y,
              strideBytes / 4,
              span,
              first + at,
              some,
              start,
              start + length,
              0,
            ),
          );
          const encoder = device.createCommandEncoder({
            label: 'rank histogram',
          });
          if (start === 0) {
            encoder.clearBuffer(counts, 0, countsBytes(some, rows, bins));
          }
          const compute = encoder.beginComputePass();
          compute.setPipeline(pipeline);
          compute.setBindGroup(0, group);
          compute.dispatchWorkgroups(Math.ceil(some / WORKGROUP));
          compute.end();
          queue.submit([encoder.finish()]);
        }
      }
      const closing = device.createCommandEncoder({ label: 'rank out' });
      closing.copyBufferToTexture(
        layout,
        { texture: result.texture, origin: [0, band.y] },
        size,
      );
      queue.submit([closing.finish()]);
    };

    try {
      const K = (sweep.rows - 1) / 2;
      let jobs: Job[] = [];
      for (const band of bands) {
        for (let channel = 0; channel < 3; channel++) {
          for (let x = 0; x < width; x += span) {
            for (
              let y = band.y + K;
              y - K < band.y + band.rows;
              y += sweep.rows
            ) {
              jobs.push({ y, x, channel, way: 0, base: FIRST_STEP });
            }
          }
        }
      }
      let source = picture;
      let bins = BINS;
      while (jobs.length) {
        told?.(jobs.length);
        queue.writeBuffer(
          list,
          0,
          Int32Array.from(
            jobs.flatMap(({ y, x, channel, way, base }) => [
              y,
              x,
              channel + 4 * (way + 1),
              base,
            ]),
          ),
        );
        // In the order of their rows, so a band's are together.
        let first = 0;
        for (const band of bands) {
          let last = first;
          while (last < jobs.length && jobs[last].y - K < band.y + bandRows) {
            last++;
          }
          if (last > first) {
            goOver(source, band, first, last - first, bins);
          }
          first = last;
        }
        const encoder = device.createCommandEncoder({ label: 'rank found' });
        encoder.copyBufferToBuffer(
          found,
          0,
          read,
          0,
          jobs.length * FOUND_BYTES,
        );
        queue.submit([encoder.finish()]);
        await read.mapAsync(MAP_READ, 0, jobs.length * FOUND_BYTES);
        const next = new Int32Array(
          read.getMappedRange(0, jobs.length * FOUND_BYTES),
        );
        jobs = jobs.flatMap((job, i) =>
          [1, -1].flatMap((way) => {
            const base = next[i * 2 + (way > 0 ? 0 : 1)];
            return base === NONE ? [] : [{ ...job, way, base }];
          }),
        );
        read.unmap();
        if (source === result || !jobs.length) continue;
        // What the first go wrote is kept, and the rest goes on from it, in
        // wider histograms. Most pictures never need theirs.
        source = result;
        bins = BINS * sweep.wide;
        counts.destroy();
        counts = buffer(bytes.again, STORAGE | COPY_DST);
      }
      return result;
    } catch (error) {
      closePicture(device, result);
      throw error;
    } finally {
      for (const each of buffers) each.destroy();
    }
  });
}
