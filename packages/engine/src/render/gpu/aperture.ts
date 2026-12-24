import {
  CAT_EYE,
  type Iris,
  irisTable,
  MAX_RADIUS,
  shrinkFor,
} from '../../filters/aperture';
import type { DepthGrid } from '../../filters/blur-gallery';
import { highlightGain } from '../../filters/blurs';
import { holding } from '../spill-work';
import { uploadTable } from './asset-tables';
import { type RowWork, runByWork, type WorkPass } from './by-work';
import { isSoftwareDevice } from './device';
import { BUFFER } from './flags';
import { WGSL_COLOR, WORKGROUP } from './pass';
import {
  closePicture,
  newPicture,
  type Picture,
  pictureBytes,
} from './picture';

/*
 * Worker only. A lens blur on the GPU (`filters/blurs.ts`'s `lensBlur`,
 * `filters/aperture.ts`), at full size and in floats, in light and
 * premultiplied: each pixel the mean of the iris round it, whose pixels
 * and their shares are worked out on the CPU (`irisTable`); the cat's eye,
 * another shape at every pixel, is cut from its strips here. An iris at
 * most `MAX_RADIUS` round is gathered from the picture itself, a wider one
 * from a copy shrunk until it is, grown back after. By depth, each pixel
 * lies between two of four such blurs and itself: only those two are
 * worked out, all in one pass at full size.
 *
 * A workgroup first puts every pixel its own reach into shared memory,
 * made light on the way, and gathers from there: 109 ms for 8 px at 24 MP
 * on a Mac runner, where reading them one by one from a copy made light
 * took three times that with the copy. The software adapter, where shared
 * memory costs far more than a read, reads such a copy.
 */

/** What a lens blur is of: sizes in pixels of the picture as given. */
export type Lens = {
  radius: number;
  /** A preview's scale: highlights bloom by the radius at full size. */
  scale: number;
  /** Highlights: how much they bloom (0–100), and from how bright on (0–255). */
  highlights: number;
  highlightLevel: number;
  iris: Iris;
};

/** Which depths stay sharp (`depthBlurMask`). */
export type FocalDepth = { focus: number; range: number; fade: number };

/** The lens blurs a blur by depth is mixed from: a quarter to all of it. */
const LEVELS = 4;
/** A shared tile: a workgroup's pixels and an iris's reach round them. */
const TILE = WORKGROUP + 2 * MAX_RADIUS;
/** A block of at most this many pixels is averaged in one pass, a larger one across, then down. */
const MOST_BLOCK = 256;

/** How a level of a blur by depth is had: 3 × 3 pixels of its own, the pixels all levels share, a copy grown back. */
const NEAR = 0;
const SHARED = 1;
const GROWN = 2;

const WGSL_VALUES = /* wgsl */ `
struct Values {
  // Highlights: from how bright on, their level, how fast they get there, how far.
  lights: vec4f,
  // Each level's first run (or strip) in the table, the one after its last, its radius, its highlights' gain.
  iris: array<vec4f, ${LEVELS}>,
  // How each level is had, and how many times smaller a copy is (across, down, when it is shrunk).
  ways: vec4f,
  by: vec4f,
  // The depth that is sharp, how far round it, how much farther to all of the blur; whether pixels are shared.
  focal: vec4f,
  // The depths' own grid.
  grid: vec4f,
}
@group(0) @binding(2) var input: texture_2d<f32>;
@group(0) @binding(3) var<uniform> values: Values;
${WGSL_COLOR}
// A picture's color in light, premultiplied, a highlight 'gain' times brighter at the most.
fn light_of(c: vec4f, gain: f32) -> vec4f {
  let light = vec3f(linear_of(c.r), linear_of(c.g), linear_of(c.b)) * c.a;
  let y = luma_of(light);
  if (gain <= 1.0 || c.a <= 0.0 || y < values.lights.x) { return vec4f(light, c.a); }
  let over = min(1.0, (y - values.lights.y) * values.lights.z + 0.2);
  return vec4f(light * (1.0 + (gain - 1.0) * over), c.a);
}
fn straight_of(c: vec4f) -> vec4f {
  if (c.a <= 0.0) { return vec4f(0.0); }
  let v = c.rgb / c.a;
  return vec4f(encoded_of(v.r), encoded_of(v.g), encoded_of(v.b), c.a);
}
`;

/** The pixel worked out, and the size of the picture it is gathered from. */
const WGSL_HERE = /* wgsl */ `
@group(0) @binding(4) var<storage, read> table: array<vec4f>;
var<private> at: vec2i;
var<private> size: vec2i;
`;

/** WGSL `fn <name>(iris: vec4f) -> vec4f`: the mean of an iris round the pixel, `taken(d)` the pixel `d` from it. */
const gatherOf = (name: string, taken: string, catEye: boolean) =>
  catEye
    ? /* wgsl */ `
fn ${name}(iris: vec4f) -> vec4f {
  let r = iris.z;
  let middle = vec2f(size) * 0.5;
  // The cut: a circle moved out from the middle, more the farther out.
  let cut = (vec2f(at) + 0.5 - middle) / length(middle) * ${CAT_EYE} * r;
  var sum = vec4f(0.0);
  var weight = 0.0;
  for (var i = u32(iris.x); i < u32(iris.y); i++) {
    let strip = table[i];
    let down = strip.x - cut.y;
    if (abs(down) >= r) { continue; }
    let wide = sqrt(r * r - down * down);
    let a = max(strip.y, cut.x - wide);
    let b = min(strip.z, cut.x + wide);
    if (b <= a) { continue; }
    let dy = i32(floor(strip.x + 0.5));
    let last = i32(round(b));
    for (var dx = i32(round(a)); dx <= last; dx++) {
      let cover = strip.w * max(0.0, min(b, f32(dx) + 0.5) - max(a, f32(dx) - 0.5));
      sum += cover * ${taken}(vec2i(dx, dy));
      weight += cover;
    }
  }
  if (weight <= 0.0) { return ${taken}(vec2i(0)); }
  return sum / weight;
}
`
    : /* wgsl */ `
fn ${name}(iris: vec4f) -> vec4f {
  var sum = vec4f(0.0);
  for (var i = u32(iris.x); i < u32(iris.y); i++) {
    let run = table[i];
    let dy = i32(run.x);
    let last = i32(run.z);
    var row = vec4f(0.0);
    for (var dx = i32(run.y); dx <= last; dx++) { row += ${taken}(vec2i(dx, dy)); }
    sum += run.w * row;
  }
  return sum;
}
`;

/** `taken` and `main` over shared memory: `light_at(p)` the light of a pixel, `result()` what is written; `when` pixels are shared at all. */
const sharedMain = (when = 'true') => /* wgsl */ `
var<workgroup> tile: array<vec4f, ${TILE * TILE}>;
var<private> own: i32;
fn taken(d: vec2i) -> vec4f { return tile[own + d.y * ${TILE} + d.x]; }
@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_id) local: vec3u) {
  size = vec2i(textureDimensions(input));
  at = vec2i(id.xy) + vec2i(0, i32(band.x));
  if (${when}) {
    let corner = at - vec2i(local.xy) - ${MAX_RADIUS};
    for (var k = 0u; k < 4u; k++) {
      let p = local.xy + vec2u(k & 1u, k >> 1u) * ${WORKGROUP}u;
      tile[p.y * ${TILE}u + p.x] = light_at(clamp(corner + vec2i(p), vec2i(0), size - 1));
    }
  }
  workgroupBarrier();
  if (any(at >= size)) { return; }
  own = (i32(local.y) + ${MAX_RADIUS}) * ${TILE} + i32(local.x) + ${MAX_RADIUS};
  textureStore(output, at, result());
}
`;

/** `taken` and `main` reading each pixel as it is taken, from the picture's light in `light`. */
const directMain = (light: string) => /* wgsl */ `
fn taken(d: vec2i) -> vec4f {
  return textureLoad(${light}, clamp(at + d, vec2i(0), size - 1), 0);
}
@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  size = vec2i(textureDimensions(input));
  at = vec2i(id.xy) + vec2i(0, i32(band.x));
  if (any(at >= size)) { return; }
  textureStore(output, at, result());
}
`;

/** The picture's light, for the software adapter to gather from. */
const LIGHT: WorkPass = {
  name: 'lens light',
  code: /* wgsl */ `${WGSL_VALUES}
@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = id.xy + vec2u(0, band.x);
  if (any(p >= textureDimensions(output))) { return; }
  textureStore(output, p, light_of(textureLoad(input, p, 0), values.lights.w));
}
`,
};

/** Each pixel the mean of its block of the input's (the last of a side cut short), in light: of a picture, or of light already. */
const shrinkPass = (light: boolean): WorkPass => ({
  name: light ? 'lens shrink' : 'lens shrink down',
  code: /* wgsl */ `${WGSL_VALUES}
@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = id.xy + vec2u(0, band.x);
  if (any(p >= textureDimensions(output))) { return; }
  let by = vec2u(values.by.xy);
  let start = p * by;
  let end = min(start + by, textureDimensions(input));
  var sum = vec4f(0.0);
  for (var y = start.y; y < end.y; y++) {
    var row = vec4f(0.0);
    for (var x = start.x; x < end.x; x++) {
      let c = textureLoad(input, vec2u(x, y), 0);
      row += ${light ? 'light_of(c, values.lights.w)' : 'c'};
    }
    sum += row;
  }
  let count = vec2f(end - start);
  textureStore(output, p, sum / (count.x * count.y));
}
`,
});
const SHRINK = shrinkPass(true);
const SHRINK_DOWN = shrinkPass(false);

/**
 * Each pixel the mean of the iris round it. Of the picture (its light,
 * `direct`), written as a picture; or of a copy in light, left so.
 */
const gatherPass = (
  of: 'picture' | 'copy',
  catEye: boolean,
  direct: boolean,
): WorkPass => ({
  name: `lens gather of a ${of}`,
  code: /* wgsl */ `${WGSL_VALUES}${WGSL_HERE}
${direct ? directMain('input') : sharedMain()}
fn light_at(p: vec2i) -> vec4f {
  let c = textureLoad(input, p, 0);
  return ${of === 'picture' ? 'light_of(c, values.lights.w)' : 'c'};
}
${gatherOf('gathered', 'taken', catEye)}
fn result() -> vec4f {
  let light = gathered(values.iris[0]);
  return ${of === 'picture' ? 'straight_of(light)' : 'light'};
}
`,
});

/** A shrunk copy read between its pixels, their places counted in whole numbers: exact however large the picture is. */
const WGSL_GROWN = /* wgsl */ `
fn grown(copy: texture_2d<f32>, p: vec2i, by: i32) -> vec4f {
  let last = vec2i(textureDimensions(copy)) - 1;
  let n = max(2 * p + 1 - by, vec2i(0));
  let a = min(n / (2 * by), last);
  let b = min(a + 1, last);
  let t = min(vec2f(n - a * 2 * by) / f32(2 * by), vec2f(1.0));
  let top = mix(textureLoad(copy, a, 0), textureLoad(copy, vec2i(b.x, a.y), 0), t.x);
  let bottom = mix(textureLoad(copy, vec2i(a.x, b.y), 0), textureLoad(copy, b, 0), t.x);
  return mix(top, bottom, t.y);
}
`;

/** A blurred copy grown back to the picture's size. */
const GROW: WorkPass = {
  name: 'lens grow',
  code: /* wgsl */ `${WGSL_VALUES}${WGSL_GROWN}
@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = id.xy + vec2u(0, band.x);
  if (any(p >= textureDimensions(output))) { return; }
  textureStore(output, p, straight_of(grown(input, vec2i(p), i32(values.by.x))));
}
`,
};

/** Each pixel between the two of the levels (and itself) its depth falls between, in straight color. */
const depthPass = (catEye: boolean, direct: boolean): WorkPass => ({
  name: 'lens by depth',
  code: /* wgsl */ `${WGSL_VALUES}${WGSL_HERE}${WGSL_GROWN}
@group(0) @binding(5) var<storage, read> depths: array<f32>;
${[1, 2, 3, 4].map((k) => `@group(0) @binding(${5 + k}) var copy${k}: texture_2d<f32>;`).join('\n')}
${
  direct
    ? `@group(0) @binding(${6 + LEVELS}) var lit: texture_2d<f32>;${directMain('lit')}`
    : sharedMain('values.focal.w > 0.0')
}
fn light_at(p: vec2i) -> vec4f { return light_of(textureLoad(input, p, 0), values.lights.w); }
${gatherOf('gathered', 'taken', catEye)}
// A level under a pixel round at full size, whose highlights bloom less than the others': 3 x 3 pixels of its own.
var<private> nine: array<vec4f, 9>;
fn near_by(d: vec2i) -> vec4f { return nine[(d.y + 1) * 3 + d.x + 1]; }
${gatherOf('gathered_near', 'near_by', catEye)}
fn copied(k: i32) -> vec4f {
  let by = i32(values.by[k]);
  switch k {
    case 0: { return grown(copy1, at, by); }
    case 1: { return grown(copy2, at, by); }
    case 2: { return grown(copy3, at, by); }
    default: { return grown(copy4, at, by); }
  }
}
fn level(k: i32) -> vec4f {
  let iris = values.iris[k];
  if (values.ways[k] == ${GROWN}.0) { return copied(k); }
  if (values.ways[k] == ${SHARED}.0) { return gathered(iris); }
  for (var i = 0; i < 9; i++) {
    let p = clamp(at + vec2i(i % 3 - 1, i / 3 - 1), vec2i(0), size - 1);
    nine[i] = light_of(textureLoad(input, p, 0), iris.w);
  }
  return gathered_near(iris);
}
fn depth_at(cell: vec2i) -> f32 {
  let grid = vec2i(values.grid.xy);
  let p = clamp(cell, vec2i(0), grid - 1);
  return depths[p.y * grid.x + p.x];
}
// How blurred the pixel is, 0-1 ('depthBlurMask'), its place in the grid counted in whole numbers.
fn blurred_by() -> f32 {
  let whole = 2 * size;
  let n = (2 * at + 1) * vec2i(values.grid.xy) - size;
  let cell = select(n / whole, vec2i(-1), n < vec2i(0));
  let t = vec2f(n - cell * whole) / vec2f(whole);
  // Written so that where the depths are one, it is that depth: 'a (1 - t) + b t' may round past it.
  let near_left = depth_at(cell);
  let far_left = depth_at(cell + vec2i(0, 1));
  let top = near_left + (depth_at(cell + vec2i(1, 0)) - near_left) * t.x;
  let bottom = far_left + (depth_at(cell + 1) - far_left) * t.x;
  let away = abs(top + (bottom - top) * t.y - values.focal.x) - values.focal.y;
  if (away <= 0.0) { return 0.0; }
  let k = min(1.0, away / values.focal.z);
  return k * k * (3.0 - 2.0 * k);
}
fn result() -> vec4f {
  let by = blurred_by() * ${LEVELS}.0;
  let least = min(${LEVELS - 1}, i32(floor(by)));
  let part = by - f32(least);
  var sum = vec4f(0.0);
  // Level 0 is the picture itself; one that has no part isn't worked out.
  for (var k = least; k <= least + 1; k++) {
    let share = select(part, 1.0 - part, k == least);
    if (share <= 0.0) { continue; }
    if (k == 0) { sum += share * textureLoad(input, at, 0); }
    else { sum += share * straight_of(level(k - 1)); }
  }
  return sum;
}
`,
});

/** How pixels are taken for a gather; null: as the adapter does it faster. */
let taking: 'shared' | 'direct' | null = null;

/** For a test: every gather from shared memory, or none, whatever the adapter; null as it is. */
export function takePixels(by: typeof taking) {
  taking = by;
}

const isDirect = (device: GPUDevice) =>
  taking ? taking === 'direct' : isSoftwareDevice(device);

/** The values a pass takes, by `Values`' fields, what isn't given 0. */
type Values = {
  gain?: number;
  /** Each level's iris in the table. */
  iris?: { first: number; end: number; radius: number; gain: number }[];
  ways?: number[];
  by?: number[];
  focal?: number[];
  grid?: number[];
};

/** One lens blur's work: its passes, and the pictures and buffers they need, let go when it is done or fails. */
class LensWork {
  private readonly pictures = new Set<Picture>();
  private readonly buffers: GPUBuffer[] = [];
  readonly direct: boolean;

  constructor(
    readonly device: GPUDevice,
    readonly input: Picture,
    readonly lens: Lens,
  ) {
    this.direct = isDirect(device);
  }

  picture(width: number, height: number): Picture {
    const picture = newPicture(this.device, width, height);
    this.pictures.add(picture);
    return picture;
  }

  /** Lets a picture made here go before the rest. */
  close(picture: Picture) {
    this.pictures.delete(picture);
    closePicture(this.device, picture);
  }

  /** A picture made here, its keeper's from now on. */
  kept(picture: Picture): Picture {
    this.pictures.delete(picture);
    return picture;
  }

  end() {
    for (const picture of this.pictures) closePicture(this.device, picture);
    for (const buffer of this.buffers) buffer.destroy();
  }

  table(numbers: Float32Array): GPUBuffer {
    const buffer = uploadTable(this.device, numbers);
    this.buffers.push(buffer);
    return buffer;
  }

  private values(given: Values): GPUBuffer {
    const { highlightLevel } = this.lens;
    const four = (list: number[] = []) =>
      Array.from({ length: 4 }, (_, i) => list[i] ?? 0);
    const numbers = Float32Array.from([
      // A step: white lies just under a level of 255 as the CPU counts it
      // (64-bit weights that sum to a little less than 1), so here too.
      (highlightLevel / 255) * (1 + 6e-7),
      highlightLevel / 255,
      255 / Math.max(1, 255 - highlightLevel),
      given.gain ?? 1,
      ...Array.from({ length: LEVELS }, (_, k) => {
        const iris = given.iris?.[k];
        return four(iris && [iris.first, iris.end, iris.radius, iris.gain]);
      }).flat(),
      ...four(given.ways),
      ...four(given.by),
      ...four(given.focal),
      ...four(given.grid),
    ]);
    const buffer = this.device.createBuffer({
      size: numbers.byteLength,
      usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
    });
    this.device.queue.writeBuffer(buffer, 0, numbers);
    this.buffers.push(buffer);
    return buffer;
  }

  run(
    pass: WorkPass,
    from: Picture,
    to: Picture,
    work: RowWork,
    values: Values,
    more: (Picture | GPUBuffer)[] = [],
  ) {
    runByWork(this.device, pass, to, work, [
      from,
      this.values(values),
      ...more,
    ]);
  }

  /** The picture's light, its highlights `gain` times brighter at the most. */
  light(gain: number): Picture {
    const { input } = this;
    const { width, height } = input;
    const lit = this.picture(width, height);
    this.run(LIGHT, input, lit, { reads: width, pixels: width }, { gain });
    return lit;
  }

  /** The iris `radius` round (at most `MAX_RADIUS`) gathered from `from`, a picture or a copy in light, into `to`. */
  gather(
    from: Picture,
    to: Picture,
    of: 'picture' | 'copy',
    radius: number,
    gain: number,
  ) {
    const { iris } = this.lens;
    const catEye = iris.bokeh === 'cat-eye';
    const numbers = irisTable(iris, radius);
    const end = numbers.length / 4;
    // On the software adapter a picture is made light first.
    const lit = of === 'picture' && this.direct ? this.light(gain) : null;
    this.run(
      gatherPass(of, catEye, this.direct),
      lit ?? from,
      to,
      { reads: from.width * takenBy(numbers), pixels: from.width },
      { gain, iris: [{ first: 0, end, radius, gain }] },
      [this.table(numbers)],
    );
    if (lit) this.close(lit);
  }

  /** The iris `radius` round gathered from a copy `by` times smaller: in light, that small. */
  copy(radius: number, by: number, gain: number): Picture {
    const { input } = this;
    const width = Math.ceil(input.width / by);
    const height = Math.ceil(input.height / by);
    const small = this.picture(width, height);
    const shrink = (
      pass: WorkPass,
      from: Picture,
      to: Picture,
      [x, y]: [number, number],
    ) => {
      const read = from.width * y;
      this.run(
        pass,
        from,
        to,
        { reads: read, pixels: read },
        {
          gain,
          by: [x, y],
        },
      );
    };
    if (by * by <= MOST_BLOCK) shrink(SHRINK, input, small, [by, by]);
    else {
      const across = this.picture(width, input.height);
      shrink(SHRINK, input, across, [by, 1]);
      shrink(SHRINK_DOWN, across, small, [1, by]);
      this.close(across);
    }
    const blurred = this.picture(width, height);
    this.gather(small, blurred, 'copy', radius / by, gain);
    this.close(small);
    return blurred;
  }
}

/** About how many pixels a pixel takes by an iris's table: its runs', or its strips'. */
const takenBy = (table: Float32Array) => {
  let taken = 0;
  for (let i = 0; i < table.length; i += 4) {
    taken += table[i + 2] - table[i + 1] + 1;
  }
  return taken;
};

/** The bytes a copy `by` times smaller takes while it is made and blurred, and after. */
function copyBytes({ width, height }: Picture, by: number) {
  const across = Math.ceil(width / by);
  const kept = across * Math.ceil(height / by) * 16;
  const making = by * by <= MOST_BLOCK ? 0 : across * height * 16;
  return { kept, making: making + kept };
}

/** The most a blur's tables and values take: its irises', in strips of a few pixels. */
const TABLE_BYTES = 64 * 1024;

/** `make`'s picture, `bytes` more held for it meanwhile; all it made besides let go, whether it is made or fails. */
async function working(
  device: GPUDevice,
  input: Picture,
  lens: Lens,
  bytes: number,
  make: (work: LensWork, out: Picture) => void,
): Promise<Picture> {
  return holding(bytes + TABLE_BYTES, async () => {
    const work = new LensWork(device, input, lens);
    try {
      const out = work.picture(input.width, input.height);
      make(work, out);
      return work.kept(out);
    } finally {
      work.end();
    }
  });
}

/** `input` out of focus through a lens, as a new picture; itself when there is nothing to blur or to bloom. */
export async function lensPicture(
  device: GPUDevice,
  input: Picture,
  lens: Lens,
): Promise<Picture> {
  const { radius } = lens;
  const gain = highlightGain(lens.highlights, radius / lens.scale);
  if (radius < 0.5 && gain === 1) return input;
  const by = shrinkFor(radius);
  const copy = copyBytes(input, by);
  const lit = isDirect(device) ? pictureBytes(input) : 0;
  const bytes = by > 1 ? copy.kept + copy.making : lit;
  return working(device, input, lens, bytes, (work, out) => {
    if (by === 1) {
      work.gather(input, out, 'picture', radius, gain);
      return;
    }
    const { width } = input;
    const copy = work.copy(radius, by, gain);
    work.run(
      GROW,
      copy,
      out,
      { reads: 4 * width, pixels: width },
      {
        by: [by],
      },
    );
  });
}

/**
 * `input` out of focus through a lens the more the farther its `depth` is
 * from the focal one, as a new picture: each pixel between its lens blurs
 * a quarter, half, three quarters and all of the radius round.
 */
export async function lensByDepthPicture(
  device: GPUDevice,
  input: Picture,
  lens: Lens,
  depth: DepthGrid,
  { focus, range, fade }: FocalDepth,
): Promise<Picture> {
  const { width } = input;
  const all = highlightGain(lens.highlights, 1);
  const levels = Array.from({ length: LEVELS }, (_, k) => {
    const radius = (lens.radius * (k + 1)) / LEVELS;
    const gain = highlightGain(lens.highlights, radius / lens.scale);
    const by = shrinkFor(radius);
    const way = by > 1 ? GROWN : gain === all ? SHARED : NEAR;
    return { radius, gain, by, way };
  });
  const shared = levels.some(({ way }) => way === SHARED);
  const lit = shared && isDirect(device);
  const copies = levels
    .filter(({ way }) => way === GROWN)
    .map(({ by }) => copyBytes(input, by));
  const bytes =
    copies.reduce((sum, { kept }) => sum + kept, 0) +
    Math.max(0, ...copies.map(({ making }) => making)) +
    (lit ? pictureBytes(input) : 0) +
    depth.data.byteLength;
  return working(device, input, lens, bytes, (work, out) => {
    const catEye = lens.iris.bokeh === 'cat-eye';
    const grown = levels.map(({ radius, gain, by, way }) =>
      way === GROWN ? work.copy(radius, by, gain) : null,
    );
    // The levels gathered from the picture, one after another in one table.
    const tables = levels.map(({ radius, way }) =>
      way === GROWN ? new Float32Array() : irisTable(lens.iris, radius),
    );
    const numbers = new Float32Array(
      Math.max(
        4,
        tables.reduce((sum, table) => sum + table.length, 0),
      ),
    );
    let next = 0;
    const iris = tables.map((table, k) => {
      const first = next / 4;
      numbers.set(table, next);
      next += table.length;
      const { radius, gain } = levels[k];
      return { first, end: next / 4, radius, gain };
    });
    // The two next to each other that take the most.
    const taken = tables.map(takenBy);
    const most = Math.max(
      ...taken.map((each, k) => each + (taken[k - 1] ?? 0)),
    );
    work.run(
      depthPass(catEye, work.direct),
      input,
      out,
      { reads: width * (most + 8), pixels: width },
      {
        gain: all,
        iris,
        ways: levels.map(({ way }) => way),
        by: levels.map(({ by }) => by),
        // With no transition, a depth just at the range's end is sharp: past
        // it by no more than floats round.
        focal: [
          focus,
          fade > 0 ? range : range + 2e-5,
          Math.max(1e-6, fade),
          shared ? 1 : 0,
        ],
        grid: [depth.width, depth.height],
      },
      [
        work.table(numbers),
        work.table(depth.data),
        ...grown.map((copy) => copy ?? input),
        ...(work.direct ? [lit ? work.light(all) : input] : []),
      ],
    );
  });
}
