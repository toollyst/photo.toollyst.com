import {
  cutoutOf,
  type GalleryEffect,
  type GallerySettings,
  galleryEffect,
  halftoneInk,
} from '../../filters/gallery';
import type { GatherPass } from '../../render/gpu/gather';
import { doubtsOf } from '../../render/gpu/math/doubts';
import { f64Names, f64Values } from '../../render/gpu/math/f64';
import { rankPicture } from '../../render/gpu/math/rank';
import {
  closePicture,
  floatsOf,
  type Picture,
  pictureOfFloats,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { posterizedPicture } from '../posterize/gpu';
import {
  GalleryWork,
  lightFrom,
  WGSL_GALLERY,
  WGSL_POSTERIZE,
  wgslEdges,
  wgslShade,
} from './gpu-parts';
import { bevelTable } from './gpu-tables';
import { gallerySettings } from './settings';
import type { gallery } from './spec';

/*
 * Worker only. The Filter Gallery on the GPU engine (`render.ts`), in
 * floats: nothing rounded, light past white and below black kept
 * (Photoshop's Filter Gallery is 8-bit only). Each effect is passes over
 * the parts in `gpu-parts.ts`, the same arithmetic as `filters/gallery.ts`
 * on levels, deciding where the CPU decides in doubles as it does. Paper
 * Cutout is the median (`rankPicture`: exact on whole levels, within half
 * a sixteenth of a level on any floats) posterized. An effect without
 * passes yet runs on the CPU in floats: the picture read off the GPU as
 * levels, changed by `galleryEffect`, and put back with its own alpha.
 */

type Recipe = (work: GalleryWork) => Picture | Promise<Picture>;

/** A pass over the picture and `more`, with the gallery's WGSL. */
const effectPass = (
  name: string,
  inputs: number,
  values: readonly string[],
  code: string,
  table = false,
): GatherPass => ({
  name: `gallery ${name}`,
  inputs,
  values,
  table,
  code: `${WGSL_GALLERY}\n${code}`,
});

const FOREGROUND = ['fr', 'fg', 'fb'];
const BACKGROUND = ['br', 'bg', 'bb'];
const WGSL_INKS = /* wgsl */ `
fn fore() -> vec3f { return vec3f(values.fr, values.fg, values.fb); }
fn back() -> vec3f { return vec3f(values.br, values.bg, values.bb); }
`;
const inks = (work: GalleryWork) => {
  const [fr, fg, fb] = work.s.foreground;
  const [br, bg, bb] = work.s.background;
  return { fr, fg, fb, br, bg, bb };
};

/** Paint (levels, input 1) posterized, as the picture's floats. */
const POSTERIZED_PAINT = effectPass(
  'posterized paint',
  2,
  ['step', 'low', 'count'],
  /* wgsl */ `
${WGSL_POSTERIZE}
fn pixel(p: vec2i) -> vec4f { return finish(p, posterized3(load1(p).rgb)); }
`,
  true,
);

/** Paint (levels, input 1) darkened at its edges and by its light (watercolor, fresco). */
const EDGED_PAINT = effectPass(
  'edged paint',
  2,
  ['k', 'edge', 'base', 'lit', 'lit_from'],
  /* wgsl */ `
${wgslEdges('edge', 1, 1)}
fn pixel(p: vec2i) -> vec4f {
  let paint = load1(p).rgb;
  let light = gray(paint);
  let by = (1.0 - clamp01(edge(p) * values.k * values.edge))
    * (values.base + values.lit * (level(light) / 255.0 - values.lit_from));
  return finish(p, paint * max(0.0, by));
}
`,
);

const WATERCOLOR_VALUES = (k: number) => ({
  k,
  edge: 3,
  base: 0.7,
  lit: 0.3,
  lit_from: 0,
});

const FILM_GRAIN = effectPass(
  'film grain',
  1,
  ['k', 'detail'],
  /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let c = levels_at(p);
  let l = level(gray(c)) / 255.0;
  let grain = (hash(u32(p.x), u32(p.y), 31u) - 0.5) * 120.0 * values.k * (1.0 - l * l);
  let glow = l * l * l * l * values.detail * 6.0;
  return finish(p, c + grain + glow);
}
`,
);

/** The picture posterized and darkened at its edges (Poster Edges, Ink Outlines). */
const POSTER_EDGES = effectPass(
  'poster edges',
  1,
  ['step', 'low', 'count', 'by'],
  /* wgsl */ `
${WGSL_POSTERIZE}
${wgslEdges('edge', 0, 255)}
fn pixel(p: vec2i) -> vec4f {
  let by = 1.0 - clamp01(edge(p) * values.by);
  return finish(p, posterized3(levels_at(p)) * max(0.0, by));
}
`,
  true,
);

const NEON_GLOW = effectPass(
  'neon glow',
  2,
  ['k', ...FOREGROUND, ...BACKGROUND],
  /* wgsl */ `
${WGSL_INKS}
fn pixel(p: vec2i) -> vec4f {
  let g = clamp01(load1(p).r * values.k * 8.0);
  return finish(p, levels_at(p) * 0.35 + fore() * g);
}
`,
);

const ACCENTED_EDGES = effectPass(
  'accented edges',
  1,
  ['k', 'detail'],
  /* wgsl */ `
${wgslEdges('edge', 0, 255)}
fn pixel(p: vec2i) -> vec4f {
  let e = clamp01(edge(p) * (1.0 + values.detail));
  return finish(p, lifted(levels_at(p) * (1.0 - values.k * 0.4), e));
}
`,
);

const SUMI_E = effectPass(
  'sumi-e',
  2,
  ['power'],
  /* wgsl */ `
${wgslEdges('edge', 0, 255)}
fn pixel(p: vec2i) -> vec4f {
  let soft = load1(p).rgb;
  let x = level(gray(soft)) / 255.0;
  var lit = 1.0;
  if (values.power > 0.0) { lit = select(pow(x, values.power), 0.0, x == 0.0); }
  let by = lit * (1.0 - clamp01(edge(p) * 2.0));
  return finish(p, soft * max(0.0, by));
}
`,
);

const GLOWING_EDGES = effectPass(
  'glowing edges',
  2,
  ['detail', 'k'],
  /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let g = clamp01((load1(p).r * 4.0 - 0.4) * (1.0 + values.detail / 2.0) * (0.5 + values.k));
  return finish(p, lifted(levels_at(p), 0.3) * g);
}
`,
);

const PLASTIC_WRAP = effectPass(
  'plastic wrap',
  2,
  ['lx', 'ly', 'depth', 'k'],
  /* wgsl */ `
fn height(p: vec2i) -> f32 { return load1(p).r; }
${wgslShade('relief', 'height')}
fn pixel(p: vec2i) -> vec4f {
  let sheen = clamp01((relief(p) - 1.0) * 4.0 * values.k);
  return finish(p, lifted(levels_at(p), sheen));
}
`,
);

const CHROME = effectPass(
  'chrome',
  2,
  ['turn'],
  /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let v = 128.0 + 127.0 * sin_cos((level(load1(p).r) / 255.0) * 3.14159265358979 * values.turn).y;
  return finish(p, vec3f(v));
}
`,
);

const BAS_RELIEF = effectPass(
  'bas relief',
  2,
  ['lx', 'ly', 'depth', ...FOREGROUND, ...BACKGROUND],
  /* wgsl */ `
${WGSL_INKS}
fn height(p: vec2i) -> f32 { return load1(p).r; }
${wgslShade('relief', 'height')}
fn pixel(p: vec2i) -> vec4f {
  return finish(p, two_tone(0.5 - (relief(p) - 1.0) * 2.0, fore(), back()));
}
`,
);

const PHOTOCOPY = effectPass(
  'photocopy',
  3,
  ['detail', 'k', ...FOREGROUND, ...BACKGROUND],
  /* wgsl */ `
${WGSL_INKS}
fn pixel(p: vec2i) -> vec4f {
  let ink = clamp01(((load2(p).r - load1(p).r) / 255.0) * (4.0 + values.detail * 2.0) + (values.k - 0.5) * 0.3);
  return finish(p, two_tone(ink, fore(), back()));
}
`,
);

const GRAIN = effectPass(
  'grain',
  1,
  ['kind', 'by', 'hi_a', 'hi_b', 'lo_a', 'lo_b'],
  /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let x = u32(p.x);
  let y = u32(p.y);
  var n: f32;
  if (values.kind == 1.0) { n = hash(0u, y, 39u) - 0.5; }
  else if (values.kind == 2.0) { n = hash(x, 0u, 39u) - 0.5; }
  else if (values.kind == 3.0) {
    // The hash's own bits against 0.97 and 0.03, as the CPU's double compares.
    let h = hash_bits(x, y, 39u);
    let hi = (u32(values.hi_a) << 16u) | u32(values.hi_b);
    let lo = (u32(values.lo_a) << 16u) | u32(values.lo_b);
    n = select(select(0.0, -1.0, h < lo), 1.0, h >= hi);
  } else { n = hash(x, y, 39u) - 0.5; }
  return finish(p, levels_at(p) + n * 255.0 * values.by);
}
`,
);

/** The smallest 32 bits whose hash (bits / 2³²) passes `holds`, as two 16-bit halves. */
function firstBits(holds: (hash: number) => boolean): [number, number] {
  let lo = -1;
  let hi = 2 ** 32;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (holds(mid / 4294967296)) hi = mid;
    else lo = mid;
  }
  return [Math.floor(hi / 65536), hi % 65536];
}

const DIFFUSE_GLOW_BRIGHT = effectPass(
  'diffuse glow bright',
  1,
  ['t0', 't1', 't2', 't3'],
  /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let bright = d_less(d_value(values.t0, values.t1, values.t2, values.t3), d_of_f32(gray601_f32(levels_at(p))));
  return vec4f(select(0.0, 255.0, bright), 0.0, 0.0, 0.0);
}
`,
);

const DIFFUSE_GLOW = effectPass(
  'diffuse glow',
  2,
  ['k', ...FOREGROUND, ...BACKGROUND],
  /* wgsl */ `
${WGSL_INKS}
fn pixel(p: vec2i) -> vec4f {
  let g = (load1(p).r / 255.0) * values.k;
  let grit = (hash(u32(p.x), u32(p.y), 40u) - 0.5) * 20.0 * values.k;
  let v = levels_at(p);
  return finish(p, v + (back() - v) * g + grit);
}
`,
);

/**
 * Stamp, Reticulation, Torn Edges: ink where the softened light (input
 * 1), roughened by grit (input 2) times `rough`, is under the level, in
 * doubles as the CPU compares.
 */
const STAMPED = effectPass(
  'stamped',
  3,
  [
    'rough',
    ...f64Names('level'),
    ...f64Names('by'),
    ...FOREGROUND,
    ...BACKGROUND,
  ],
  /* wgsl */ `
${WGSL_INKS}
fn pixel(p: vec2i) -> vec4f {
  var v = d_of_f32(load1(p).r);
  if (values.rough == 1.0) {
    let grit = d_sub(d_of_f32(load2(p).r), d_of_u32(128u));
    v = d_add(v, d_mul(grit, d_value(values.by0, values.by1, values.by2, values.by3)));
  }
  let ink = d_less(v, d_value(values.level0, values.level1, values.level2, values.level3));
  return finish(p, two_tone(select(0.0, 1.0, ink), fore(), back()));
}
`,
);

/** Where the softened light (input 0, not the picture) is under the level: 255 or 0, and 1 or 0. */
const UNDER: GatherPass = {
  name: 'gallery under a level',
  inputs: 1,
  values: f64Names('level'),
  code: /* wgsl */ `
${WGSL_GALLERY}
fn pixel(p: vec2i) -> vec4f {
  let under = d_less(d_of_f32(load0(p).r), d_value(values.level0, values.level1, values.level2, values.level3));
  return vec4f(select(0.0, 255.0, under), select(0.0, 1.0, under), 0.0, 0.0);
}
`,
};

/** Note Paper, Plaster: the ink (input 1's green) raised (input 2), grit (input 3) in it, lit from the side. */
const RAISED = effectPass(
  'raised',
  4,
  ['lx', 'ly', 'depth', 'gritty', ...FOREGROUND, ...BACKGROUND],
  /* wgsl */ `
${WGSL_INKS}
fn height(p: vec2i) -> f32 {
  var h = load2(p).r;
  if (values.gritty == 1.0) { h = h + (load3(p).r - 128.0) * 0.2; }
  return h;
}
${wgslShade('relief', 'height')}
fn pixel(p: vec2i) -> vec4f {
  let flat = two_tone(load1(p).g, fore(), back());
  return finish(p, flat * max(0.0, relief(p)));
}
`,
);

/** Sponge: the paint (input 1) lit by holes (input 2). */
const SPONGE = effectPass(
  'sponge',
  3,
  ['k'],
  /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let by = 1.0 - (load2(p).r / 255.0 - 0.5) * values.k;
  return finish(p, load1(p).rgb * max(0.0, by));
}
`,
);

const PAINT_DAUBS = effectPass(
  'paint daubs',
  3,
  ['sharp'],
  /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let paint = load1(p).rgb;
  return finish(p, paint + (paint - load2(p).rgb) * values.sharp);
}
`,
);

/**
 * Glass, Ocean Ripple: displaced by a height map's slopes (input 1;
 * ripples made of it when `ripples`), as `displacedBy` reads the
 * picture: straight levels between pixels, edges held.
 */
const DISPLACED = effectPass(
  'displaced',
  2,
  ['kx', 'ripples'],
  /* wgsl */ `
fn height(p: vec2i) -> f32 {
  let n = load1(p).r;
  if (values.ripples == 0.0) { return n; }
  return 128.0 + 127.0 * sin_cos((n / 255.0) * 3.14159265358979 * 6.0).x;
}
// One axis of a read at pixel \`b\` and part \`f\` past it, held to the
// picture (\`displace\`'s repeat): the pixel, the next and the part.
fn axis(b: i32, f: f32, size: i32) -> vec3f {
  if (b < 0) { return vec3f(0.0, f32(min(size - 1, 1)), 0.0); }
  if (b > size - 1 || (b == size - 1 && f > 0.0)) { return vec3f(f32(size - 1), f32(size - 1), 0.0); }
  return vec3f(f32(b), f32(min(size - 1, b + 1)), f);
}
fn pixel(p: vec2i) -> vec4f {
  let mx = level(128.0 + (height(p + vec2i(1, 0)) - height(p - vec2i(1, 0))) * 2.0);
  let my = level(128.0 + (height(p + vec2i(0, 1)) - height(p - vec2i(0, 1))) * 2.0);
  // The move in floats, the pixel's place whole: a far place keeps the part.
  let shift = vec2f((mx - 128.0) * values.kx, (my - 128.0) * values.kx);
  let whole = floor(shift);
  let size = vec2i(textureDimensions(input0));
  let ax = axis(p.x + i32(whole.x), shift.x - whole.x, size.x);
  let ay = axis(p.y + i32(whole.y), shift.y - whole.y, size.y);
  let A = load0(vec2i(i32(ax.x), i32(ay.x))).rgb * 255.0;
  let B = load0(vec2i(i32(ax.y), i32(ay.x))).rgb * 255.0;
  let C = load0(vec2i(i32(ax.x), i32(ay.y))).rgb * 255.0;
  let D = load0(vec2i(i32(ax.y), i32(ay.y))).rgb * 255.0;
  let top = A + (B - A) * ax.z;
  let bottom = C + (D - C) * ax.z;
  return finish(p, top + (bottom - top) * ay.z);
}
`,
);

/**
 * Angled Strokes, Crosshatch: the picture smeared two ways (inputs 1, 2)
 * mixed by its light (the CPU's stored light over 128), or half each and
 * hatched by marks (input 3).
 */
const STROKED = effectPass(
  'stroked',
  4,
  ['hatched', 'k'],
  /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  var t = select(1.0, 0.0, gray601_f32(levels_at(p)) > 128.0);
  var hatch = 1.0;
  if (values.hatched == 1.0) {
    t = 0.5;
    hatch = 1.0 - (load3(p).r / 255.0 - 0.5) * values.k * 0.6;
  }
  return finish(p, (load1(p).rgb * (1.0 - t) + load2(p).rgb * t) * hatch);
}
`,
);

const DARK_STROKES = effectPass(
  'dark strokes',
  3,
  ['k', 'detail'],
  /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  if (gray601_f32(levels_at(p)) < 128.0) {
    return finish(p, load1(p).rgb * (1.0 - values.k * 0.6));
  }
  return finish(p, lifted(load2(p).rgb, values.k * (values.detail / 20.0)));
}
`,
);

const SMUDGE_STICK = effectPass(
  'smudge stick',
  2,
  ['threshold', 'k'],
  /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let drawn = load1(p).rgb;
  let lift = clamp01((gray(drawn) - values.threshold) / 40.0) * values.k;
  return finish(p, lifted(drawn, lift));
}
`,
);

const WATER_PAPER = effectPass(
  'water paper',
  3,
  ['k', 'detail'],
  /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let by = 0.88 + 0.12 * (load2(p).r / 255.0) + values.detail / 100.0;
  return finish(p, lifted(load1(p).rgb, 0.35 * values.k) * by);
}
`,
);

const CHALK_CHARCOAL = effectPass(
  'chalk and charcoal',
  3,
  ['k', ...FOREGROUND, ...BACKGROUND],
  /* wgsl */ `
${WGSL_INKS}
fn pixel(p: vec2i) -> vec4f {
  let t = (level(gray601_f32(levels_at(p))) - 128.0) / 128.0;
  let marks = select(load2(p).r, load1(p).r, t < 0.0);
  return finish(p, two_tone(0.5 - t * (0.5 + values.k) * (marks / 255.0), fore(), back()));
}
`,
);

const CHARCOAL = effectPass(
  'charcoal',
  2,
  ['k', 'detail', ...FOREGROUND, ...BACKGROUND],
  /* wgsl */ `
${WGSL_INKS}
${wgslEdges('edge', 0, 255)}
fn pixel(p: vec2i) -> vec4f {
  let l = gray601_f32(levels_at(p));
  let ink = ((255.0 - level(l)) / 255.0) * (0.4 + values.k) * (0.5 + load1(p).r / 255.0)
    + edge(p) * (values.detail / 5.0);
  return finish(p, two_tone(ink, fore(), back()));
}
`,
);

/** Graphic Pen: ink where the dark, in doubles, is over the marks (input 1). */
const GRAPHIC_PEN = effectPass(
  'graphic pen',
  2,
  [...f64Names('by'), ...FOREGROUND, ...BACKGROUND],
  /* wgsl */ `
${WGSL_INKS}
fn pixel(p: vec2i) -> vec4f {
  let l = d_of_f32(level(gray601_f32(levels_at(p))));
  let dark = d_mul(d_div(d_sub(d_of_u32(255u), l), d_of_u32(255u)), d_value(values.by0, values.by1, values.by2, values.by3));
  let ink = d_less(d_div(d_of_f32(load1(p).r), d_of_u32(255u)), dark);
  return finish(p, two_tone(select(0.0, 1.0, ink), fore(), back()));
}
`,
);

const COLORED_PENCIL = effectPass(
  'colored pencil',
  2,
  ['k', 'paper'],
  /* wgsl */ `
${wgslEdges('edge', 0, 255)}
fn pixel(p: vec2i) -> vec4f {
  let c = levels_at(p);
  let l = gray601_f32(c);
  let ink = clamp01(edge(p) * 2.0 + (1.0 - level(l) / 255.0) * (0.5 + values.k))
    * (0.35 + (0.65 * load1(p).r) / 255.0);
  return finish(p, values.paper + (c - values.paper) * ink);
}
`,
);

/** The CPU's float math for an effect without passes yet (a bridge). */
async function onCpu(work: GalleryWork, effect: GalleryEffect) {
  const { device, input, s } = work;
  const { width, height } = input;
  const floats = await floatsOf(device, input);
  // Plain loops: `map` is slow on a big picture.
  const levels = new Float32Array(floats.length);
  for (let i = 0; i < floats.length; i++) levels[i] = floats[i] * 255;
  const out = galleryEffect({ data: levels, width, height }, effect, s);
  for (let i = 0; i < out.length; i++) {
    out[i] = i % 4 === 3 ? floats[i] : out[i] / 255;
  }
  return pictureOfFloats(device, width, height, out);
}

const posterizedPaint = (work: GalleryWork, radius: number, count: number) => {
  const paint = work.oil(radius);
  const { values, table } = GalleryWork.posterize(count);
  return work.pass(POSTERIZED_PAINT, [work.input, paint], values, table);
};

/** Ink where the softened light is under 255 · strength, roughened (Stamp, Reticulation, Torn Edges). */
async function stamped(work: GalleryWork, grit: Picture | null, by: number) {
  const light = work.blurred(work.light(), work.s.detail / 2);
  return work.pass(STAMPED, [work.input, light, grit ?? light], {
    rough: grit ? 1 : 0,
    ...f64Values('level', 255 * work.k),
    ...f64Values('by', by),
    ...inks(work),
  });
}

async function raised(work: GalleryWork, plaster: boolean) {
  const { s } = work;
  const soft = work.blurred(work.light(), Math.max(1, work.size / 2));
  const ink = work.pass(UNDER, [soft], f64Values('level', 255 * work.k));
  // The ink raised: its 255s blurred, as the CPU blurs `ink · 255`.
  const up = work.blurred(ink, 1 + s.detail / 4);
  const grit = plaster ? up : await work.noise(49, 0.6);
  return work.pass(RAISED, [work.input, ink, up, grit], {
    ...lightFrom(s.angle),
    depth: plaster ? 3 + s.detail : 1 + s.detail / 2,
    gritty: plaster ? 0 : 1,
    ...inks(work),
  });
}

/**
 * Paint (input 1, levels) lit by a texture's relief (input 2, `shade`
 * from `lx`, `ly`, `depth`), thinned toward a middle gray by `thin` first.
 */
const LIT_RELIEF = effectPass(
  'lit relief',
  3,
  ['lx', 'ly', 'depth', 'thin'],
  /* wgsl */ `
fn relief_height(p: vec2i) -> f32 { return load2(p).r; }
${wgslShade('relief', 'relief_height')}
fn pixel(p: vec2i) -> vec4f {
  var paint = load1(p).rgb;
  if (values.thin != 1.0) { paint = 128.0 + (paint - 128.0) * values.thin; }
  return finish(p, paint * max(0.0, relief(p)));
}
`,
);

/** Conté Crayon: ink by the dark (input 1's light) over a canvas grain (input 2). */
const CONTE_CRAYON = effectPass(
  'conte crayon',
  3,
  ['k', 'detail', ...FOREGROUND, ...BACKGROUND],
  /* wgsl */ `
${WGSL_INKS}
fn pixel(p: vec2i) -> vec4f {
  let ink = ((255.0 - level(load1(p).r)) / 255.0) * (0.5 + values.k)
    * (0.6 + 0.4 * (load2(p).r / 255.0) + values.detail / 50.0);
  return finish(p, two_tone(ink, fore(), back()));
}
`,
);

/**
 * Spatter (`diffuse`, normal): each pixel the color of one up to the
 * reach away, the place `Math.round(x + (hash · 2 − 1) · r)` worked out
 * in doubles as JavaScript works it (the sum rounds at the pixel's own
 * size, so the reach alone could round otherwise). `reach` is r / 2³¹.
 */
const SPATTER = effectPass(
  'spatter',
  1,
  f64Names('reach'),
  /* wgsl */ `
// Math.round: the nearest whole number, a half toward +∞.
fn round_d(v: vec2u) -> i32 {
  let d = d_parts(v);
  if (d.e < -1 || u64_zero(d.m)) { return 0; }
  let cut = u32(52 - d.e);
  let whole = u64_shr(d.m, cut);
  let rest = u64_sub(d.m, u64_shl(whole, cut));
  let half = u64_shl(vec2u(0u, 1u), cut - 1u);
  let n = i32(whole.y);
  if (!d.neg) { return n + select(0, 1, !u64_less(rest, half)); }
  return -(n + select(0, 1, u64_less(half, rest)));
}
fn offset_of(h: u32, at: u32) -> i32 {
  // (h / 2³² · 2 − 1) · r = (h − 2³¹) · (r / 2³¹), the same one rounding.
  let reach = d_value(values.reach0, values.reach1, values.reach2, values.reach3);
  let jitter = d_mul(d_of_i32(bitcast<i32>(h ^ 0x80000000u)), reach);
  return round_d(d_add(d_of_u32(at), jitter)) - i32(at);
}
fn pixel(p: vec2i) -> vec4f {
  let x = u32(p.x);
  let y = u32(p.y);
  let dx = offset_of(hash_bits(x, y, 11u), x);
  let dy = offset_of(hash_bits(x, y, 12u), y);
  return vec4f(load0(p + vec2i(dx, dy)).rgb, load0(p).a);
}
`,
);

/**
 * Mosaic Tiles and Patchwork: the picture's levels, or its squares'
 * (input 1, a pixel a square) for Patchwork, lit by the tiles' bevel
 * (`bevelTable`: the lower of a column's and a row's).
 */
const TILED = effectPass(
  'tiled',
  2,
  ['lx', 'ly', 'depth', 'width', 'tile', 'squared'],
  /* wgsl */ `
fn bevel(p: vec2i) -> f32 {
  let q = clamp(p, vec2i(0), vec2i(textureDimensions(input0)) - 1);
  return min(table[q.x], table[i32(values.width) + q.y]);
}
${wgslShade('relief', 'bevel')}
fn pixel(p: vec2i) -> vec4f {
  var paint = levels_at(p);
  if (values.squared == 1.0) { paint = load1(p / i32(values.tile)).rgb; }
  return finish(p, paint * max(0.0, relief(p)));
}
`,
  true,
);

function tiled(work: GalleryWork, patch: boolean) {
  const { s, width, height } = work;
  const tile = work.size * (patch ? 2 : 3);
  const whole = Math.max(1, Math.round(tile));
  const squares = patch ? work.squares(whole) : work.input;
  return work.pass(
    TILED,
    [work.input, squares],
    {
      ...lightFrom(s.angle),
      depth: 0.5 + s.detail * 0.3 * (0.5 + work.k),
      width,
      tile: whole,
      squared: patch ? 1 : 0,
    },
    bevelTable(width, height, tile),
  );
}

/** Craquelure's cracks: 0 where a pixel's cell (input 0) meets another, rising to the cell's middle. */
const CRACKS = effectPass(
  'cracks',
  1,
  [],
  /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let o = load0(p);
  // Held at the edges: the last column and row meet nothing, as on the CPU.
  if (load0(p + vec2i(1, 0)).r != o.r || load0(p + vec2i(0, 1)).r != o.r) {
    return vec4f(0.0, 0.0, 0.0, 255.0);
  }
  return vec4f(255.0 - min(255.0, o.g * 2.0), 0.0, 0.0, 255.0);
}
`,
);

/**
 * Stained Glass: each cell its mean (input 2, a pixel a cell), the ink
 * where another cell (input 1) is within `border` to the right or below.
 */
const STAINED_GLASS = effectPass(
  'stained glass',
  3,
  ['border', 'columns', ...FOREGROUND],
  /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let o = load1(p).r;
  let size = vec2i(textureDimensions(input0));
  for (var d = 1; d <= i32(values.border); d++) {
    if ((p.x + d < size.x && load1(p + vec2i(d, 0)).r != o) ||
        (p.y + d < size.y && load1(p + vec2i(0, d)).r != o)) {
      return finish(p, vec3f(values.fr, values.fg, values.fb));
    }
  }
  let k = i32(o);
  let columns = i32(values.columns);
  return finish(p, load2(vec2i(k % columns, k / columns)).rgb);
}
`,
);

/**
 * Halftone Pattern's ink in floats (`halftoneInk`), the light (input 1)
 * against the pattern: in red 1 or 0 where they are over `bound` apart
 * or both held at 0 or 1, else -1 for the CPU to decide; the light in
 * green. The table: for dots each column's and row's place in its cell,
 * for lines each row's pattern.
 */
const HALFTONE_GUESS = effectPass(
  'halftone guess',
  2,
  ['kind', 'width', 'height', 'cell', 'lift', 'bound'],
  /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  _ = load0(p);
  let l = load1(p).r;
  let raw = (255.0 - level(l)) / 255.0 + values.lift;
  let dark = clamp01(raw);
  let w = i32(values.width);
  var pattern: f32;
  var full = false;
  if (values.kind == 1.0) {
    pattern = table[w + p.y];
  } else if (values.kind == 2.0) {
    let d = vec2f(f32(p.x) - values.width / 2.0, f32(p.y) - values.height / 2.0);
    pattern = 0.5 + 0.5 * sin_cos(6.2831853 * length(d) / values.cell).x;
  } else {
    let h = length(vec2f(table[p.x], table[w + p.y])) * 1.4142135;
    full = h >= 1.0 + values.bound;
    pattern = min(1.0, h);
  }
  var ink = -1.0;
  // Dark held at 0 is over nothing; dark and pattern both held at 1, neither over.
  if (raw <= -values.bound || (full && raw >= 1.0 + values.bound)) { ink = 0.0; }
  else if (dark - pattern > values.bound) { ink = 1.0; }
  else if (pattern - dark > values.bound) { ink = 0.0; }
  return vec4f(ink, l, 0.0, 255.0);
}
`,
  true,
);

/**
 * Halftone Pattern: the paper or the ink by input 1's red, or where it
 * is -1 by the table's answer for that pixel (row, column, ink: in order).
 */
const HALFTONE = effectPass(
  'halftone',
  2,
  ['count', ...FOREGROUND, ...BACKGROUND],
  /* wgsl */ `
${WGSL_INKS}
fn ink_at(p: vec2i) -> f32 {
  let guess = load1(p).r;
  if (guess >= 0.0) { return guess; }
  let y = f32(p.y);
  let x = f32(p.x);
  var low = 0;
  var high = i32(values.count) - 1;
  while (low <= high) {
    let mid = (low + high) / 2;
    let my = table[mid * 3];
    let mx = table[mid * 3 + 1];
    if (my == y && mx == x) { return table[mid * 3 + 2]; }
    if (my < y || (my == y && mx < x)) { low = mid + 1; } else { high = mid - 1; }
  }
  return 0.0;
}
fn pixel(p: vec2i) -> vec4f {
  return finish(p, two_tone(ink_at(p), fore(), back()));
}
`,
  true,
);

/** At most this many pixels left to the CPU, or it draws the whole effect. */
const MOST_DOUBTS = 1 << 18;

async function halftone(work: GalleryWork) {
  const { s, width, height, device } = work;
  const cell = work.size * 2;
  const kind = { dot: 0, line: 1, circle: 2 }[s.halftone];
  const table = new Float32Array(width + height);
  for (let i = 0; i < width + height; i++) {
    const at = i < width ? i : i - width;
    if (kind === 1) {
      if (i >= width)
        table[i] = 0.5 + 0.5 * Math.sin((2 * Math.PI * at) / cell);
    } else {
      table[i] = (at % cell) / cell - 0.5;
    }
  }
  const guess = work.pass(
    HALFTONE_GUESS,
    [work.input, work.light()],
    {
      kind,
      width,
      height,
      cell,
      lift: (work.k - 0.5) * 0.5,
      bound: kind === 2 ? 1e-3 : 4e-6,
    },
    table,
  );
  const doubts = await doubtsOf(device, guess, MOST_DOUBTS);
  if (!doubts) return onCpu(work, 'halftone-pattern');
  doubts.sort((a, b) => a.y - b.y || a.x - b.x);
  const answers = new Float32Array(Math.max(1, doubts.length) * 3);
  doubts.forEach(({ x, y, values }, i) => {
    answers.set([y, x, halftoneInk(s, x, y, width, height, values[1])], i * 3);
  });
  return work.pass(
    HALFTONE,
    [work.input, guess],
    { count: doubts.length, ...inks(work) },
    answers,
  );
}

/** `paint` lit by the texture `kind`'s relief, light from `angle`. */
async function onTexture(
  work: GalleryWork,
  paint: Picture,
  kind: GallerySettings['texture'],
  angle: number,
  depth: number,
  thin = 1,
) {
  const relief = await work.texture(kind, work.size * 4);
  return work.pass(LIT_RELIEF, [work.input, paint, relief], {
    ...lightFrom(angle),
    depth,
    thin,
  });
}

/** Each effect's passes. */
const RECIPES: Record<GalleryEffect, Recipe> = {
  cutout: ({ device, input, s }) => {
    const { radius, levels } = cutoutOf(s);
    return rankPicture(device, input, radius, 0.5).then((median) => {
      const out = posterizedPicture(device, median, levels);
      closePicture(device, median);
      return out;
    });
  },
  'dry-brush': (work) =>
    posterizedPaint(work, work.size, 4 + Math.round(work.s.detail)),
  'palette-knife': (work) => posterizedPaint(work, work.size * 2, 6),
  watercolor: (work) => {
    const soft = work.blurredColors(work.oil(work.size), 1);
    return work.pass(
      EDGED_PAINT,
      [work.input, soft],
      WATERCOLOR_VALUES(work.k),
    );
  },
  fresco: (work) => {
    const paint = work.posterized(
      work.oil(work.size),
      3 + Math.round(work.s.detail / 2),
    );
    return work.pass(EDGED_PAINT, [work.input, paint], {
      k: work.k,
      edge: 3,
      base: 0.75,
      lit: 0.5,
      lit_from: 0.5,
    });
  },
  'paint-daubs': (work) => {
    const paint = work.oil(work.size);
    const soft = work.blurredColors(paint, Math.max(1, work.size / 2));
    return work.pass(PAINT_DAUBS, [work.input, paint, soft], {
      sharp: (work.s.detail / 5) * work.k * 2,
    });
  },
  sponge: async (work) => {
    const holes = await work.noise(33, work.size / 2);
    return work.pass(SPONGE, [work.input, work.oil(1), holes], { k: work.k });
  },
  'film-grain': (work) =>
    work.pass(FILM_GRAIN, [work.input], { k: work.k, detail: work.s.detail }),
  'poster-edges': (work) => {
    const { values, table } = GalleryWork.posterize(
      2 + Math.round(work.s.detail * 0.6),
    );
    return work.pass(
      POSTER_EDGES,
      [work.input],
      { ...values, by: work.k * 4 },
      table,
    );
  },
  'ink-outlines': (work) => {
    const { values, table } = GalleryWork.posterize(6);
    return work.pass(
      POSTER_EDGES,
      [work.input],
      // e · (2 + detail) · k · 2, as the CPU multiplies it.
      { ...values, by: (2 + work.s.detail) * work.k * 2 },
      table,
    );
  },
  'neon-glow': (work) => {
    const glow = work.blurred(work.edges(), work.size);
    return work.pass(NEON_GLOW, [work.input, glow], {
      k: work.k,
      ...inks(work),
    });
  },
  'accented-edges': (work) =>
    work.pass(ACCENTED_EDGES, [work.input], {
      k: work.k,
      detail: work.s.detail,
    }),
  'sumi-e': (work) => {
    const soft = work.blurredColors(work.levels(), work.size / 2);
    return work.pass(SUMI_E, [work.input, soft], { power: work.k * 1.5 });
  },
  'glowing-edges': (work) => {
    const glow = work.blurred(work.edges(), Math.max(0.5, work.size / 4));
    return work.pass(GLOWING_EDGES, [work.input, glow], {
      detail: work.s.detail,
      k: work.k,
    });
  },
  'plastic-wrap': (work) => {
    const soft = work.blurred(work.light(), work.size);
    return work.pass(PLASTIC_WRAP, [work.input, soft], {
      ...lightFrom(work.s.angle),
      depth: 6 + work.s.detail * 2,
      k: work.k,
    });
  },
  chrome: (work) => {
    const soft = work.blurred(work.light(), work.size);
    return work.pass(CHROME, [work.input, soft], {
      turn: 1 + work.s.detail / 3,
    });
  },
  'bas-relief': (work) => {
    const soft = work.blurred(work.light(), Math.max(1, work.size / 2));
    return work.pass(BAS_RELIEF, [work.input, soft], {
      ...lightFrom(work.s.angle),
      depth: 4 + work.s.detail * 2,
      ...inks(work),
    });
  },
  photocopy: (work) => {
    const light = work.light();
    const soft = work.blurred(light, work.size);
    return work.pass(PHOTOCOPY, [work.input, light, soft], {
      detail: work.s.detail,
      k: work.k,
      ...inks(work),
    });
  },
  grain: (work) => {
    const [hiA, hiB] = firstBits((h) => h > 0.97);
    const [loA, loB] = firstBits((h) => h >= 0.03);
    return work.pass(GRAIN, [work.input], {
      kind: ['regular', 'horizontal', 'vertical', 'speckle'].indexOf(
        work.s.grain,
      ),
      by: work.k * (0.4 + work.s.detail / 20),
      hi_a: hiA,
      hi_b: hiB,
      lo_a: loA,
      lo_b: loB,
    });
  },
  'diffuse-glow': (work) => {
    const bright = work.pass(
      DIFFUSE_GLOW_BRIGHT,
      [work.input],
      f64Values('t', 255 - work.s.detail * 20),
    );
    const glow = work.blurred(bright, work.size);
    return work.pass(DIFFUSE_GLOW, [work.input, glow], {
      k: work.k,
      ...inks(work),
    });
  },
  stamp: (work) => stamped(work, null, 0),
  reticulation: async (work) => stamped(work, await work.noise(37), 0.8),
  'torn-edges': async (work) => stamped(work, await work.noise(38, 1), 0.5),
  'note-paper': (work) => raised(work, false),
  plaster: (work) => raised(work, true),
  'angled-strokes': (work) => stroked(work, false),
  crosshatch: (work) => stroked(work, true),
  spatter: (work) =>
    work.pass(SPATTER, [work.input], f64Values('reach', work.size / 2 ** 31)),
  'mosaic-tiles': (work) => tiled(work, false),
  patchwork: (work) => tiled(work, true),
  craquelure: (work) => {
    const { s } = work;
    const { owners } = work.owners(work.size * 4);
    const cracks = work.blurred(work.pass(CRACKS, [owners]), 1);
    return work.pass(LIT_RELIEF, [work.input, work.levels(), cracks], {
      ...lightFrom(s.angle),
      depth: 1 + s.detail * work.k,
      thin: 1,
    });
  },
  'stained-glass': (work) => {
    const cells = work.owners(work.size * 3);
    const means = work.cellMeans(cells);
    return work.pass(STAINED_GLASS, [work.input, cells.owners, means], {
      border: Math.max(1, Math.round(work.s.detail / 2)),
      columns: cells.columns,
      ...inks(work),
    });
  },
  'halftone-pattern': halftone,
  texturizer: (work) =>
    onTexture(
      work,
      work.levels(),
      work.s.texture,
      work.s.angle,
      (0.5 + work.s.detail * 0.2) * (0.5 + work.k),
    ),
  'rough-pastels': (work) =>
    onTexture(
      work,
      work.smeared(work.s.angle, work.size * 3),
      'canvas',
      work.s.angle + 90,
      (0.5 + work.s.detail * 0.2) * (0.5 + work.k),
    ),
  underpainting: (work) =>
    onTexture(
      work,
      work.blurredColors(work.oil(work.size), Math.max(1, work.size / 2)),
      'canvas',
      work.s.angle,
      (0.3 + work.s.detail * 0.15) * (0.5 + work.k),
      1 - work.k * 0.3,
    ),
  'conte-crayon': async (work) => {
    const grain = await work.texture('canvas', work.size * 4);
    return work.pass(CONTE_CRAYON, [work.input, work.light(), grain], {
      k: work.k,
      detail: work.s.detail,
      ...inks(work),
    });
  },
  'dark-strokes': (work) => {
    const { s } = work;
    const length = work.size * 2;
    const one = work.smeared(s.angle, length);
    const other = work.smeared(s.angle - 90, length);
    return work.pass(DARK_STROKES, [work.input, one, other], {
      k: work.k,
      detail: s.detail,
    });
  },
  'smudge-stick': (work) => {
    const drawn = work.smeared(work.s.angle, work.size * 2);
    return work.pass(SMUDGE_STICK, [work.input, drawn], {
      threshold: 255 - work.s.detail * 15,
      k: work.k,
    });
  },
  'water-paper': async (work) => {
    const run = work.smeared(90, work.size * 2);
    const fibres = await work.strokes(90, work.size * 4, 50);
    return work.pass(WATER_PAPER, [work.input, run, fibres], {
      k: work.k,
      detail: work.s.detail,
    });
  },
  'sprayed-strokes': async (work) => {
    const marks = await work.strokes(work.s.angle, work.size * 3, 46);
    return displaced(work, marks, false, work.size * work.k * 0.6);
  },
  'chalk-charcoal': async (work) => {
    const { s } = work;
    const charcoal = await work.strokes(s.angle, work.size * 3, 47);
    const chalk = await work.strokes(s.angle + 90, work.size * 3, 48);
    return work.pass(CHALK_CHARCOAL, [work.input, charcoal, chalk], {
      k: work.k,
      ...inks(work),
    });
  },
  charcoal: async (work) => {
    const marks = await work.strokes(work.s.angle, work.size * 3, 35);
    return work.pass(CHARCOAL, [work.input, marks], {
      k: work.k,
      detail: work.s.detail,
      ...inks(work),
    });
  },
  'graphic-pen': async (work) => {
    const marks = await work.strokes(work.s.angle, work.size * 4, 36);
    return work.pass(GRAPHIC_PEN, [work.input, marks], {
      ...f64Values('by', 0.5 + work.k),
      ...inks(work),
    });
  },
  'colored-pencil': async (work) => {
    const hatch = await work.strokes(work.s.angle, work.size * 3, 45);
    return work.pass(COLORED_PENCIL, [work.input, hatch], {
      k: work.k,
      paper: (work.s.detail / 10) * 255,
    });
  },
  glass: async (work) => {
    const noise = await work.noise(43, work.size * 2);
    return displaced(work, noise, false, work.size * work.k * 0.5);
  },
  'ocean-ripple': async (work) => {
    const noise = await work.noise(44, work.size);
    return displaced(work, noise, true, work.size * work.k * 0.4);
  },
};

/** Angled Strokes or Crosshatch: smeared along the angle and across it. */
async function stroked(work: GalleryWork, hatched: boolean) {
  const { s } = work;
  const length = work.size * 2;
  const one = work.smeared(s.angle, length);
  const other = work.smeared(s.angle - 90, length);
  const marks = hatched ? await work.strokes(s.angle, length, 34) : one;
  return work.pass(STROKED, [work.input, one, other, marks], {
    hatched: hatched ? 1 : 0,
    k: work.k,
  });
}

/** Displaced by `height`'s slopes, `amount` pixels at the steepest (`displacedBy`). */
function displaced(
  work: GalleryWork,
  height: Picture,
  ripples: boolean,
  amount: number,
) {
  // Displace moves 128 levels × scale %: `amount` pixels for a full slope.
  const scale = (amount / 128) * 100;
  return work.pass(DISPLACED, [work.input, height], {
    kx: (scale / 100) * 1,
    ripples: ripples ? 1 : 0,
  });
}

export const gpuGallery: GpuRenderer<typeof gallery.props> = async (
  input,
  props,
  { device, scale },
) => {
  const effect = props.effect as GalleryEffect;
  const work = new GalleryWork(device, input, gallerySettings(props, scale));
  try {
    return work.done(await RECIPES[effect](work));
  } catch (error) {
    work.done(input);
    throw error;
  }
};
