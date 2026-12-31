import type { GallerySettings } from '../../filters/gallery';
import { cellSeeds } from '../../filters/pixelate';
import { boxBlurPicture } from '../../render/gpu/blur';
import { type GatherPass, runGatherPass } from '../../render/gpu/gather';
import { kuwaharaLevels } from '../../render/gpu/kuwahara';
import { exactBoxBlur, WGSL_EXACT_SUM } from '../../render/gpu/math/exact-box';
import {
  f64Names,
  f64Values,
  WGSL_F64,
  WGSL_GRAY601_D,
  wgslDouble,
} from '../../render/gpu/math/f64';
import { WGSL_HASH } from '../../render/gpu/math/hash';
import { rangeOf } from '../../render/gpu/math/range';
import { closePicture, type Picture } from '../../render/gpu/picture';
import { posterizeTable, smearTable, TAP, textureTable } from './gpu-tables';

/*
 * Worker only. What the Filter Gallery's effects are made of on the GPU
 * (`gpu.ts`), each the same arithmetic as `filters/gallery.ts` on levels
 * (0–255) in floats: the picture's light, its edges, an oil paint, blurs,
 * noise, a relief's shading. Where the CPU decides by a double (which box
 * is flattest, whether light is under a level, where a value rounds) the
 * pass works out that double (`f64.ts`) or looks the answer up
 * (`gpu-tables.ts`), so both pick the same; what is only seen is worked
 * in floats. A `GalleryWork` keeps what it makes and lets it go at the
 * end.
 */

/**
 * WGSL every gallery pass has: input 0 is the picture (0–1), read as
 * levels with `levels_at`; `finish` hands levels back as the picture's
 * floats with its own alpha. Hashes, doubles and Photoshop's gray in
 * doubles are at hand, and sine and cosine to a float's precision
 * however far round (WGSL's own need be close only within one turn).
 */
export const WGSL_GALLERY = /* wgsl */ `
${WGSL_HASH}
${WGSL_F64}
${WGSL_GRAY601_D}
fn levels_at(p: vec2i) -> vec3f { return load0(p).rgb * 255.0; }
fn finish(p: vec2i, c: vec3f) -> vec4f { return vec4f(c / 255.0, load0(p).a); }
fn level(v: f32) -> f32 { return min(255.0, max(0.0, v)); }
fn clamp01(v: f32) -> f32 { return min(1.0, max(0.0, v)); }
fn lifted(v: vec3f, t: f32) -> vec3f { return v + max(vec3f(0.0), 255.0 - v) * t; }
fn gray(c: vec3f) -> f32 { return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b; }
fn two_tone(ink: f32, fg: vec3f, bg: vec3f) -> vec3f { return bg + (fg - bg) * clamp01(ink); }
// Sine and cosine: x brought within an eighth of a turn of a quarter
// (pi/2 in three parts), then the polynomials of Cephes' sinf and cosf.
fn sin_cos(x: f32) -> vec2f {
  let j = round(x * 0.636619772);
  let r = ((x - j * 1.5703125) - j * 4.837512969970703e-4) - j * 7.549789948768648e-8;
  let z = r * r;
  let s = r + r * z * (-1.6666654611e-1 + z * (8.3321608736e-3 + z * -1.9515295891e-4));
  let c = 1.0 - 0.5 * z + z * z * (4.166664568298827e-2 + z * (-1.388731625493765e-3 + z * 2.443315711809948e-5));
  let q = i32(j) & 3;
  if (q == 0) { return vec2f(s, c); }
  if (q == 1) { return vec2f(c, -s); }
  if (q == 2) { return vec2f(-s, -c); }
  return vec2f(-c, s);
}
// A pass's double from its values (\`f64Values\`).
fn d_value(a: f32, b: f32, c: f32, d: f32) -> vec2u { return d_of_parts(vec4f(a, b, c, d)); }
`;

/**
 * WGSL for `edgesOf` read from input `input` (times `gain`, 255 for the
 * picture): `fn <name>(p: vec2i) -> f32`, each channel's Sobel slope as
 * Find Edges draws it (255 − |slope| / 2), the light of those lines
 * within 0–255, turned round so 1 is the strongest edge.
 */
export function wgslEdges(name: string, input: number, gain: number): string {
  const at = (x: number, y: number) =>
    `(load${input}(p + vec2i(${x}, ${y})).rgb * ${gain.toFixed(1)})`;
  return /* wgsl */ `
fn ${name}(p: vec2i) -> f32 {
  let gx = ${at(1, -1)} + 2.0 * ${at(1, 0)} + ${at(1, 1)} - ${at(-1, -1)} - 2.0 * ${at(-1, 0)} - ${at(-1, 1)};
  let gy = ${at(-1, 1)} + 2.0 * ${at(0, 1)} + ${at(1, 1)} - ${at(-1, -1)} - 2.0 * ${at(0, -1)} - ${at(1, -1)};
  let lines = 255.0 - sqrt(gx * gx + gy * gy) / 2.0;
  let light = 0.299 * level(lines.r) + 0.587 * level(lines.g) + 0.114 * level(lines.b);
  return 1.0 - light / 255.0;
}
`;
}

/**
 * WGSL for `shade` over a height `fn <height>(p: vec2i) -> f32`: `fn
 * <name>(p: vec2i) -> f32`, 1 flat, more facing the light (`lx`, `ly`),
 * `depth` how steep (the pass's values).
 */
export function wgslShade(name: string, height: string): string {
  return /* wgsl */ `
fn ${name}(p: vec2i) -> f32 {
  let gx = (${height}(p + vec2i(1, 0)) - ${height}(p - vec2i(1, 0))) / 2.0;
  let gy = (${height}(p + vec2i(0, 1)) - ${height}(p - vec2i(0, 1))) / 2.0;
  return 1.0 + ((gx * values.lx + gy * values.ly) / 255.0) * values.depth;
}
`;
}

/** The light's direction for `wgslShade`'s values. */
export const lightFrom = (angle: number) => {
  const rad = (angle * Math.PI) / 180;
  return { lx: Math.cos(rad), ly: -Math.sin(rad) };
};

/**
 * WGSL posterizing a level to `posterizeTable`'s steps, as the CPU
 * rounds it: `fn posterized(v: f32) -> f32` over the pass's `table`
 * (values `step`, `low`, `count`). Past the table it rounds in floats.
 */
export const WGSL_POSTERIZE = /* wgsl */ `
fn posterized(v: f32) -> f32 {
  let n = i32(values.count);
  if (!(v >= table[0] && v < table[n - 1])) {
    return floor(v / values.step + 0.5) * values.step;
  }
  var i = clamp(i32(floor(v / values.step + 0.5) - values.low), 0, n - 2);
  loop {
    if (i > 0 && v < table[i]) { i--; continue; }
    if (v >= table[i + 1]) { i++; continue; }
    break;
  }
  return table[n + i];
}
fn posterized3(c: vec3f) -> vec3f {
  return vec3f(posterized(c.r), posterized(c.g), posterized(c.b));
}
`;

const POSTERIZE_VALUES = ['step', 'low', 'count'];

/** Builds a gallery effect's pictures on the GPU, keeping each to let go at the end. */
export class GalleryWork {
  private readonly made: Picture[] = [];
  private lightPicture: Picture | null = null;

  constructor(
    readonly device: GPUDevice,
    readonly input: Picture,
    readonly s: GallerySettings,
  ) {}

  get width() {
    return this.input.width;
  }
  get height() {
    return this.input.height;
  }
  /** Size, 1 at least. */
  get size() {
    return Math.max(1, this.s.size);
  }
  /** Strength, 0–1. */
  get k() {
    return this.s.strength / 100;
  }

  /** Keeps `picture` to let go at the end; returns it. */
  keep(picture: Picture): Picture {
    if (picture !== this.input && !this.made.includes(picture)) {
      this.made.push(picture);
    }
    return picture;
  }

  /** Lets go of what was made but `out`. */
  done(out: Picture): Picture {
    for (const picture of this.made) {
      if (picture !== out) closePicture(this.device, picture);
    }
    this.made.length = 0;
    return out;
  }

  /** A gather pass over `inputs` (the picture first, as `WGSL_GALLERY` reads it), the picture's size. */
  /** Lets go of `picture` now: what reads it is already queued. */
  letGo(picture: Picture) {
    const at = this.made.indexOf(picture);
    if (at < 0 || picture === this.lightPicture) return;
    this.made.splice(at, 1);
    closePicture(this.device, picture);
  }

  pass(
    pass: GatherPass,
    inputs: Picture[],
    values: Record<string, number> = {},
    table?: Float32Array,
  ): Picture {
    return this.keep(
      runGatherPass(
        this.device,
        pass,
        inputs,
        this.width,
        this.height,
        values,
        table,
      ),
    );
  }

  /** The picture's light (`lumaOf`), as the CPU stores it, in red. */
  light(): Picture {
    if (!this.lightPicture) {
      this.lightPicture = this.pass(LIGHT, [this.input]);
    }
    return this.lightPicture;
  }

  /** The red of `picture` blurred like a Gaussian, to the bit as `boxBlur` (`blurred`). */
  blurred(picture: Picture, sigma: number): Picture {
    return this.keep(exactBoxBlur(this.device, picture, sigma, 1));
  }

  /** Levels blurred, every channel (`boxBlur` on RGBA: what is only seen). */
  blurredColors(levels: Picture, sigma: number): Picture {
    return this.keep(boxBlurPicture(this.device, levels, sigma));
  }

  /** The picture as levels (RGBA, 0–255). */
  levels(): Picture {
    return this.pass(LEVELS, [this.input]);
  }

  /** `oilPaint` of the picture, as levels. */
  oil(radius: number): Picture {
    return this.keep(kuwaharaLevels(this.device, this.input, radius, 255));
  }

  /** Levels posterized as the CPU rounds them (RGB; alpha kept). */
  posterized(levels: Picture, count: number): Picture {
    const t = posterizeTable(count);
    return this.pass(
      POSTERIZE,
      [levels],
      { step: t.step, low: t.low, count: t.count },
      t.table,
    );
  }

  /** Values and table for a pass with `WGSL_POSTERIZE`. */
  static posterize(count: number) {
    const t = posterizeTable(count);
    return {
      values: { step: t.step, low: t.low, count: t.count },
      table: t.table,
    };
  }

  /** The edges' strength (`edgesOf`) of the picture or of `levels`, in red. */
  edges(levels?: Picture): Picture {
    return levels
      ? this.pass(EDGES_OF_LEVELS, [levels])
      : this.pass(EDGES_OF_PICTURE, [this.input]);
  }

  /**
   * `planes` (`toPlanes`' layout) smeared along `angle` by `length`
   * pixels (`motionBlur`); `exact`, red alone to the bit.
   */
  smearPlanes(
    planes: Picture,
    angle: number,
    length: number,
    exact = false,
  ): Picture {
    const { width, height } = this;
    const { steps, table } = smearTable(width, height, angle, length);
    const part = 2 * (width + height) * TAP;
    let out = planes;
    for (let s = 0; s < steps; s++) {
      const last = out;
      out = this.pass(
        exact ? SMEAR_STEP_EXACT : SMEAR_STEP,
        [last],
        { width },
        table.subarray(s * part, (s + 1) * part),
      );
      // A 24 MP step is 384 MB: keep only the one being read.
      if (last !== planes) this.letGo(last);
    }
    return out;
  }

  /** The picture smeared along `angle` by `length` pixels, as straight levels (`smeared`). */
  smeared(angle: number, length: number): Picture {
    const planes = this.pass(PLANES, [this.input]);
    const smeared = this.smearPlanes(planes, angle, length);
    if (smeared === planes) {
      this.letGo(planes);
      return this.levels();
    }
    const out = this.pass(UNPLANES, [smeared]);
    this.letGo(planes);
    this.letGo(smeared);
    return out;
  }

  /**
   * `strokes`: the hash for `salt` as bytes, smeared along `angle` by
   * `length`, rounded to bytes and spread over 0–255. In red.
   */
  async strokes(angle: number, length: number, salt: number): Promise<Picture> {
    const bytes = this.pass(STROKE_BYTES, [this.input], { salt });
    const smeared = this.smearPlanes(bytes, angle, length, true);
    const rounded = this.pass(ROUNDED, [smeared]);
    this.letGo(bytes);
    this.letGo(smeared);
    const { low, high } = await rangeOf(this.device, rounded);
    const span = Math.max(1, high[0] - low[0]);
    const spread = new Float32Array(256);
    for (let b = 0; b < 256; b++) spread[b] = ((b - low[0]) / span) * 255;
    const out = this.pass(STROKE_SPREAD, [rounded], {}, spread);
    this.letGo(rounded);
    return out;
  }

  /**
   * `cells`: each pixel's nearest cell point, `cell` pixels apart, as the
   * CPU decides it: the cell's number in red, how far in green. With the
   * grid's columns, for a cell's place in `cellMeans`.
   */
  owners(cell: number) {
    const { width, height } = this;
    const { size, columns, rows, seeds } = cellSeeds(width, height, cell);
    const n = columns * rows;
    const table = new Float32Array(n * 2 + width + height);
    table.set(seeds);
    // Each column's and row's grid cell, as the CPU divides.
    for (let x = 0; x < width; x++) table[n * 2 + x] = Math.floor(x / size);
    for (let y = 0; y < height; y++) {
      table[n * 2 + width + y] = Math.floor(y / size);
    }
    const owners = this.pass(
      CELL_OWNERS,
      [this.input],
      { columns, rows, width },
      table,
    );
    return { owners, columns, rows, size };
  }

  /** `cellColors`: each cell's mean levels by the pixels it owns, a pixel a cell. */
  cellMeans(cells: ReturnType<GalleryWork['owners']>): Picture {
    const { owners, columns, rows, size } = cells;
    return this.keep(
      runGatherPass(
        this.device,
        CELL_MEANS,
        [this.input, owners],
        columns,
        rows,
        {
          columns,
          size,
        },
      ),
    );
  }

  /**
   * `crystallizeSquares`' colors: one pixel a square `tile` pixels across
   * (`tile` whole), its mean levels, summed exactly and divided in doubles.
   */
  squares(tile: number): Picture {
    const picture = runGatherPass(
      this.device,
      SQUARE_MEANS,
      [this.input],
      Math.ceil(this.width / tile),
      Math.ceil(this.height / tile),
      { tile },
    );
    return this.keep(picture);
  }

  /** `textureHeight`: where each pixel sits in the texture `kind`, 0–255 high. In red. */
  async texture(
    kind: GallerySettings['texture'],
    size: number,
  ): Promise<Picture> {
    if (kind === 'sandstone') return this.noise(41, Math.max(2, size) / 4);
    const rough = kind === 'burlap' ? await this.noise(42, 0.8) : this.input;
    const { width, height } = this;
    const table = textureTable(kind, width, height, size);
    const kinds = { canvas: 0, brick: 1, burlap: 2 };
    return this.pass(TEXTURE, [rough], { width, kind: kinds[kind] }, table);
  }

  /**
   * `noise`: 0–255 from the hash for `salt`, the same as the CPU stores
   * it; softened by `sigma` and spread back over 0–255 as it is. In red.
   */
  async noise(salt: number, sigma = 0): Promise<Picture> {
    const raw = this.pass(NOISE, [this.input], { salt });
    if (sigma < 0.3) return raw;
    const soft = this.blurred(raw, sigma);
    const { low, high } = await rangeOf(this.device, soft);
    const span = Math.max(1, high[0] - low[0]);
    return this.pass(SPREAD, [soft], {
      ...f64Values('low', low[0]),
      ...f64Values('span', span),
    });
  }
}

/**
 * One doubling step of a smear (`motionBlur` on planes): the mean of the
 * planes read at the step's two copies, each between pixels as
 * `sampleInto` reads, the places from `smearTable` (this step's part).
 */
const SMEAR_STEP: GatherPass = {
  name: 'gallery smear step',
  inputs: 1,
  values: ['width'],
  table: true,
  code: /* wgsl */ `
fn tap(at: u32) -> vec3f { return vec3f(table[at], table[at + 1u], table[at + 2u]); }
fn copy_at(copy: u32, p: vec2i) -> vec4f {
  let w = u32(values.width);
  let lines = w + textureDimensions(input0).y;
  let c = tap((copy * lines + u32(p.x)) * ${TAP}u);
  let r = tap((copy * lines + w + u32(p.y)) * ${TAP}u);
  let a = load0(vec2i(i32(c.x), i32(r.x)));
  let b = load0(vec2i(i32(c.y), i32(r.x)));
  let d = load0(vec2i(i32(c.x), i32(r.y)));
  let e = load0(vec2i(i32(c.y), i32(r.y)));
  let top = a + (b - a) * c.z;
  let bottom = d + (e - d) * c.z;
  return top + (bottom - top) * r.z;
}
fn pixel(p: vec2i) -> vec4f { return (copy_at(0u, p) + copy_at(1u, p)) / 2.0; }
`,
};

/**
 * `SMEAR_STEP` on red alone, each read the float `sampleInto` keeps from
 * its doubles, as `meanOfTwo` keeps it: to the bit, for what is rounded to
 * bytes after (`strokes`). A read is first worked out in 2^-56s (64 bits,
 * levels 0–256), its parts of the way cut to 2^-48s: that strays from
 * the doubles by under 2^-37, so where no float's halfway point is within
 * 2^-36 of it, it rounds to the doubles' float. Elsewhere (about one read
 * in a million, and any level under 2^-11) the doubles are worked out.
 */
const SMEAR_STEP_EXACT: GatherPass = {
  name: 'gallery smear step exact',
  inputs: 1,
  values: ['width'],
  table: true,
  code: /* wgsl */ `
${WGSL_F64}
fn part_at(at: u32) -> vec2u {
  return d_of_parts(vec4f(table[at + 3u], table[at + 4u], table[at + 5u], table[at + 6u]));
}
fn lerp(a: vec2u, b: vec2u, t: vec2u) -> vec2u {
  // a + (b − a) · t, as JavaScript works it; nothing to add when t is 0.
  if (d_is_zero(t)) { return a; }
  return d_add(a, d_mul(d_sub(b, a), t));
}
// 2^-56s: how far the quick read may be from the doubles' and still round as they do.
const BAND = vec2u(0u, 1048576u);
struct Quick { v: vec2u, ok: bool }
// A level as 2^-56s; not for one under 2^-33, 256 or more, or negative.
fn fixed_of(f: f32) -> Quick {
  let bits = bitcast<u32>(f);
  if (bits == 0u) { return Quick(vec2u(0u), true); }
  let e = i32((bits >> 23u) & 0xffu) - 127;
  if ((bits >> 31u) != 0u || e > 7 || e < -33) { return Quick(vec2u(0u), false); }
  return Quick(u64_shl(vec2u(0u, (bits & 0x7fffffu) | 0x800000u), u32(e + 33)), true);
}
// d · t, d in 2^-56s cut to 2^-40s, t in 2^-48s (under 1): in 2^-56s, cut.
fn times(d: vec2u, t: vec2u) -> vec2u {
  let dc = u64_shr(d, 16u);
  let a = array<u32, 3>(dc.y & 0xffffu, dc.y >> 16u, dc.x & 0xffffu);
  let b = array<u32, 3>(t.y & 0xffffu, t.y >> 16u, t.x & 0xffffu);
  var col: array<u32, 6>;
  for (var i = 0u; i < 3u; i++) {
    for (var j = 0u; j < 3u; j++) {
      let m = a[i] * b[j];
      col[i + j] += m & 0xffffu;
      col[i + j + 1u] += m >> 16u;
    }
  }
  var carry = 0u;
  for (var k = 0u; k < 6u; k++) {
    let v = col[k] + carry;
    col[k] = v & 0xffffu;
    carry = v >> 16u;
  }
  return vec2u((col[5] << 16u) | col[4], (col[3] << 16u) | col[2]);
}
fn lerp_fixed(a: vec2u, b: vec2u, t: vec2u) -> vec2u {
  if (u64_less(b, a)) { return u64_sub(a, times(u64_sub(a, b), t)); }
  return u64_add(a, times(u64_sub(b, a), t));
}
// The float nearest 2^-56s, if no halfway point is within BAND of it.
fn float_of(v: vec2u) -> Quick {
  let top = 63i - i32(u64_clz(v));
  if (top < 45) { return Quick(vec2u(0u), false); }
  let cut = u32(top - 23);
  let kept = u64_shr(v, cut);
  let rest = u64_sub(v, u64_shl(kept, cut));
  let half = u64_shl(vec2u(0u, 1u), cut - 1u);
  let off = select(u64_sub(half, rest), u64_sub(rest, half), u64_less(half, rest));
  if (!u64_less(BAND, off)) { return Quick(vec2u(0u), false); }
  let up = select(0u, 1u, u64_less(half, rest));
  return Quick(vec2u((u32(top + 70) << 23u) + kept.y + up, 0u), true);
}
fn quick_at(at: u32) -> vec2u {
  return vec2u(u32(table[at + 7u]), (u32(table[at + 8u]) << 16u) | u32(table[at + 9u]));
}
fn copy_at(copy: u32, p: vec2i) -> f32 {
  let w = u32(values.width);
  let lines = w + textureDimensions(input0).y;
  let c = (copy * lines + u32(p.x)) * ${TAP}u;
  let r = (copy * lines + w + u32(p.y)) * ${TAP}u;
  let x0 = i32(table[c]);
  let x1 = i32(table[c + 1u]);
  let y0 = i32(table[r]);
  let y1 = i32(table[r + 1u]);
  let v00 = load0(vec2i(x0, y0)).r;
  let v10 = load0(vec2i(x1, y0)).r;
  let v01 = load0(vec2i(x0, y1)).r;
  let v11 = load0(vec2i(x1, y1)).r;
  let a = fixed_of(v00);
  let b = fixed_of(v10);
  let e = fixed_of(v01);
  let f = fixed_of(v11);
  if (a.ok && b.ok && e.ok && f.ok) {
    let qx = quick_at(c);
    let quick = float_of(lerp_fixed(lerp_fixed(a.v, b.v, qx), lerp_fixed(e.v, f.v, qx), quick_at(r)));
    if (quick.ok) { return bitcast<f32>(quick.v.x); }
  }
  let tx = part_at(c);
  let ty = part_at(r);
  let top = lerp(d_of_f32(v00), d_of_f32(v10), tx);
  if (d_is_zero(ty)) { return f32_of_d(top); }
  return f32_of_d(lerp(top, lerp(d_of_f32(v01), d_of_f32(v11), tx), ty));
}
fn pixel(p: vec2i) -> vec4f {
  return vec4f((copy_at(0u, p) + copy_at(1u, p)) / 2.0, 0.0, 0.0, 255.0);
}
`,
};

/** Levels as planes: color times alpha (0–1), alpha as a level (`toPlanes`). */
const PLANES: GatherPass = {
  name: 'gallery planes',
  inputs: 1,
  values: [],
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let c = load0(p);
  return vec4f(c.rgb * 255.0 * c.a, c.a * 255.0);
}
`,
};

/** Planes back to straight levels (`fromPlanes`). */
const UNPLANES: GatherPass = {
  name: 'gallery unplanes',
  inputs: 1,
  values: [],
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let c = load0(p);
  if (c.a <= 0.0) { return vec4f(0.0); }
  return vec4f(c.rgb * 255.0 / c.a, c.a);
}
`,
};

/** `strokes`' noise as the bytes it is stored in: the double rounded to a float, then to a byte (ties to even). */
const STROKE_BYTES: GatherPass = {
  name: 'gallery stroke bytes',
  inputs: 1,
  values: ['salt'],
  code: /* wgsl */ `
${WGSL_HASH}
${WGSL_F64}
fn pixel(p: vec2i) -> vec4f {
  _ = load0(p);
  let h = hash_bits(u32(p.x), u32(p.y), u32(values.salt));
  let times = u64_sub(u64_shl(vec2u(0u, h), 8u), vec2u(0u, h));
  return vec4f(round(f32_of_d(d_of_fixed(i32(times.x), times.y))), 0.0, 0.0, 255.0);
}
`,
};

/** The smeared bytes rounded again, then spread over 0–255 by the table (`strokes`). */
const STROKE_SPREAD: GatherPass = {
  name: 'gallery stroke spread',
  inputs: 1,
  values: [],
  table: true,
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let byte = u32(clamp(round(load0(p).r), 0.0, 255.0));
  return vec4f(table[byte], 0.0, 0.0, 0.0);
}
`,
};

const ROUNDED: GatherPass = {
  name: 'gallery rounded',
  inputs: 1,
  values: [],
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f { return vec4f(round(load0(p).r), 0.0, 0.0, 0.0); }
`,
};

/** The light as the CPU stores it (`lumaOf`: a double kept as a float). */
const LIGHT: GatherPass = {
  name: 'gallery light',
  inputs: 1,
  values: [],
  code: /* wgsl */ `
${WGSL_GALLERY}
fn pixel(p: vec2i) -> vec4f { return vec4f(gray601_f32(levels_at(p)), 0.0, 0.0, 0.0); }
`,
};

const LEVELS: GatherPass = {
  name: 'gallery levels',
  inputs: 1,
  values: [],
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f { return load0(p) * 255.0; }
`,
};

const POSTERIZE: GatherPass = {
  name: 'gallery posterize',
  inputs: 1,
  values: POSTERIZE_VALUES,
  table: true,
  code: /* wgsl */ `
${WGSL_POSTERIZE}
fn pixel(p: vec2i) -> vec4f {
  let c = load0(p);
  return vec4f(posterized3(c.rgb), c.a);
}
`,
};

const EDGES_OF_PICTURE: GatherPass = {
  name: 'gallery edges',
  inputs: 1,
  values: [],
  code: /* wgsl */ `
fn level(v: f32) -> f32 { return min(255.0, max(0.0, v)); }
${wgslEdges('edge', 0, 255)}
fn pixel(p: vec2i) -> vec4f { return vec4f(edge(p), 0.0, 0.0, 0.0); }
`,
};

const EDGES_OF_LEVELS: GatherPass = {
  ...EDGES_OF_PICTURE,
  name: 'gallery edges of levels',
  code: /* wgsl */ `
fn level(v: f32) -> f32 { return min(255.0, max(0.0, v)); }
${wgslEdges('edge', 0, 1)}
fn pixel(p: vec2i) -> vec4f { return vec4f(edge(p), 0.0, 0.0, 0.0); }
`,
};

/**
 * Each pixel's nearest of the nine cell points about its grid cell, in
 * the CPU's order, the first nearest kept (`cells`): the squared
 * distances in floats, and where the nearest two are within 2^-18 of each
 * other (floats stray 2^-22 at most) again in doubles as JavaScript works
 * them. The table: the points, then each column's and row's grid cell.
 */
const CELL_OWNERS: GatherPass = {
  name: 'gallery cell owners',
  inputs: 1,
  values: ['columns', 'rows', 'width'],
  table: true,
  code: /* wgsl */ `
${WGSL_F64}
fn seed_at(k: i32) -> vec2f { return vec2f(table[k * 2], table[k * 2 + 1]); }
fn pixel(p: vec2i) -> vec4f {
  _ = load0(p);
  let columns = i32(values.columns);
  let rows = i32(values.rows);
  let n = columns * rows;
  let i0 = i32(table[n * 2 + p.x]);
  let j0 = i32(table[n * 2 + i32(values.width) + p.y]);
  let here = vec2f(f32(p.x) + 0.5, f32(p.y) + 0.5);
  var best = -1;
  var near = 3.4e38;
  var second = 3.4e38;
  for (var j = j0 - 1; j <= j0 + 1; j++) {
    if (j < 0 || j >= rows) { continue; }
    for (var i = i0 - 1; i <= i0 + 1; i++) {
      if (i < 0 || i >= columns) { continue; }
      let k = j * columns + i;
      let d = seed_at(k) - here;
      let dd = d.x * d.x + d.y * d.y;
      if (dd < near) {
        second = near;
        near = dd;
        best = k;
      } else if (dd < second) {
        second = dd;
      }
    }
  }
  if (second - near <= (second + near) * 3.814697265625e-6) {
    var nearest = D_ZERO;
    var found = false;
    for (var j = j0 - 1; j <= j0 + 1; j++) {
      if (j < 0 || j >= rows) { continue; }
      for (var i = i0 - 1; i <= i0 + 1; i++) {
        if (i < 0 || i >= columns) { continue; }
        let k = j * columns + i;
        let s = seed_at(k);
        let dx = d_sub(d_sub(d_of_f32(s.x), d_of_i32(p.x)), ${wgslDouble(0.5)});
        let dy = d_sub(d_sub(d_of_f32(s.y), d_of_i32(p.y)), ${wgslDouble(0.5)});
        let dd = d_add(d_mul(dx, dx), d_mul(dy, dy));
        if (!found || d_less(dd, nearest)) {
          found = true;
          nearest = dd;
          best = k;
        }
      }
    }
    near = f32_of_d(nearest);
  }
  return vec4f(f32(best), sqrt(near), 0.0, 1.0);
}
`,
};

/**
 * Each cell's mean levels by the pixels it owns (input 1's red), summed
 * exactly and divided in doubles: output pixel (i, j) is cell (i, j)'s.
 * A pixel's cell is within one grid cell of its own, so only those read.
 */
const CELL_MEANS: GatherPass = {
  name: 'gallery cell means',
  inputs: 2,
  values: ['columns', 'size'],
  code: /* wgsl */ `
${WGSL_EXACT_SUM}
fn pixel(p: vec2i) -> vec4f {
  let size = vec2i(textureDimensions(input0));
  let k = f32(p.y * i32(values.columns) + p.x);
  let low = max(vec2i(0), vec2i(floor(vec2f(p - 1) * values.size)) - 1);
  let high = min(size, vec2i(ceil(vec2f(p + 2) * values.size)) + 1);
  var sum = Sum(vec4i(0), vec4u(0u), vec4u(0u));
  var n = 0u;
  for (var y = low.y; y < high.y; y++) {
    for (var x = low.x; x < high.x; x++) {
      if (load1(vec2i(x, y)).r == k) {
        sum = plus(sum, sum_of(vec4f(load0(vec2i(x, y)).rgb * 255.0, 0.0)));
        n++;
      }
    }
  }
  var out = vec4f(0.0, 0.0, 0.0, 255.0);
  let count = d_of_u32(max(n, 1u));
  for (var c = 0; c < 3; c++) {
    out[c] = f32_of_d(d_div(d_of_sum(sum.high[c], sum.low[c], sum.fraction[c]), count));
  }
  return out;
}
`,
};

/** Each square's mean levels (`squares`): output pixel (i, j) is square (i, j)'s. */
const SQUARE_MEANS: GatherPass = {
  name: 'gallery square means',
  inputs: 1,
  values: ['tile'],
  code: /* wgsl */ `
${WGSL_EXACT_SUM}
fn pixel(p: vec2i) -> vec4f {
  let t = i32(values.tile);
  let size = vec2i(textureDimensions(input0));
  let first = p * t;
  let end = min(size, first + t);
  var sum = Sum(vec4i(0), vec4u(0u), vec4u(0u));
  for (var y = first.y; y < end.y; y++) {
    for (var x = first.x; x < end.x; x++) {
      sum = plus(sum, sum_of(vec4f(load0(vec2i(x, y)).rgb * 255.0, 0.0)));
    }
  }
  let n = d_of_u32(u32((end.x - first.x) * (end.y - first.y)));
  var out = vec4f(0.0, 0.0, 0.0, 255.0);
  for (var c = 0; c < 3; c++) {
    out[c] = f32_of_d(d_div(d_of_sum(sum.high[c], sum.low[c], sum.fraction[c]), n));
  }
  return out;
}
`,
};

/**
 * A texture from its columns and rows (`textureTable`): the weave of
 * canvas, of burlap mixed with its rough noise (input 0), or brick.
 */
const TEXTURE: GatherPass = {
  name: 'gallery texture',
  inputs: 1,
  values: ['width', 'kind'],
  table: true,
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let rough = load0(p).r;
  let c = vec2f(table[p.x * 2], table[p.x * 2 + 1]);
  let row = (i32(values.width) + p.y) * 2;
  let r = vec2f(table[row], table[row + 1]);
  if (values.kind == 1.0) {
    let across = select(c.x, c.y, r.y == 1.0);
    return vec4f(min(across, r.x), 0.0, 0.0, 255.0);
  }
  let over = c.y * r.y;
  let weave = 128.0 + 64.0 * (c.x * over - r.x * over);
  if (values.kind == 2.0) {
    return vec4f(weave * 0.6 + rough * 0.4, 0.0, 0.0, 255.0);
  }
  return vec4f(weave, 0.0, 0.0, 255.0);
}
`,
};

/** `hash · 255` as a double, kept as a float: (bits · 255) / 2³², exactly. */
const NOISE: GatherPass = {
  name: 'gallery noise',
  inputs: 1,
  values: ['salt'],
  code: /* wgsl */ `
${WGSL_HASH}
${WGSL_F64}
fn pixel(p: vec2i) -> vec4f {
  // The picture only gives the size.
  _ = load0(p);
  let h = hash_bits(u32(p.x), u32(p.y), u32(values.salt));
  let times = u64_sub(u64_shl(vec2u(0u, h), 8u), vec2u(0u, h));
  return vec4f(f32_of_d(d_of_fixed(i32(times.x), times.y)), 0.0, 0.0, 0.0);
}
`,
};

/** `((v − low) / span) · 255` in doubles, kept as a float. */
const SPREAD: GatherPass = {
  name: 'gallery noise spread',
  inputs: 1,
  values: [...f64Names('low'), ...f64Names('span')],
  code: /* wgsl */ `
${WGSL_F64}
fn pixel(p: vec2i) -> vec4f {
  let low = d_of_parts(vec4f(values.low0, values.low1, values.low2, values.low3));
  let span = d_of_parts(vec4f(values.span0, values.span1, values.span2, values.span3));
  let v = d_sub(d_of_f32(load0(p).r), low);
  return vec4f(f32_of_d(d_mul(d_div(v, span), d_of_u32(255u))), 0.0, 0.0, 0.0);
}
`,
};
