import { rgbOfHex } from '../../core/color/color-space';
import { type FlareLens, flareParts } from '../../filters/render';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { lensFlare } from './spec';

/*
 * Worker only. A lens flare on the GPU (`filters/render.ts`'s
 * `lensFlare`, its parts from `flareParts`): the glow, the halo split
 * into its colors, the ghosts (and an anamorphic lens's streak), screened
 * onto the picture in linear light, in floats.
 */

const FLARE: PixelPass = {
  name: 'lens flare',
  values: [
    'short',
    'diagonal',
    'lx',
    'ly',
    'power',
    'cr',
    'cg',
    'cb',
    'ghosts',
    'stretch',
    'anamorphic',
    'kr',
    'kg',
    'kb',
    'halo',
    'sr',
    'sg',
    'sb',
  ],
  table: true,
  code: /* wgsl */ `
fn squared(v: f32) -> f32 { return v * v; }
fn pixel(color: vec4f) -> vec4f {
  let x = f32(here.x);
  let y = f32(here.y);
  let dx = x - values.lx;
  let dy = y - values.ly;
  let d = length(vec2f(dx, dy)) / values.short;
  // The hot core and its glow: white light, the same in every channel.
  let glow = 0.9 * exp(-squared(d / 0.02)) + 0.35 * exp(-d / 0.08);
  // Ghosts (and an anamorphic lens's streak) take its cast.
  var spill = 0.0;
  if (values.anamorphic == 1.0) {
    let along = abs(dx) / values.diagonal;
    let across = dy / values.short;
    spill += 0.4 * exp(-squared(across / 0.004)) * exp(-along / 0.25)
      + 0.08 * exp(-squared(across / 0.02)) * exp(-along / 0.35);
  }
  for (var k = 0u; k < u32(values.ghosts); k++) {
    let at = vec2f(table[k * 4u], table[k * 4u + 1u]);
    let radius = table[k * 4u + 2u];
    let g = length(vec2f((x - at.x) / values.stretch, y - at.y)) / values.short;
    // A disc with a soft rim.
    spill += table[k * 4u + 3u] * clamp((radius - g) / (radius * 0.25), 0.0, 1.0);
  }
  let split = vec3f(values.sr, values.sg, values.sb);
  var ring = vec3f(0.0);
  if (values.halo != 0.0) {
    let r = values.halo * (1.0 + split);
    let off = (vec3f(d) - r) / 0.01;
    ring = 0.07 * exp(-(off * off));
  }
  let shown = glow + spill + ring.r + ring.g + ring.b;
  if (shown * values.power < 1e-4) { return color; }
  let light = (vec3f(glow) + ring + spill * vec3f(values.kr, values.kg, values.kb)) * values.power;
  let under = vec3f(linear_of(color.r), linear_of(color.g), linear_of(color.b));
  // Screened on in light, so it brightens without clipping hard.
  let lit = min(vec3f(1.0), light * vec3f(values.cr, values.cg, values.cb));
  let out = 1.0 - (1.0 - under) * (1.0 - lit);
  return vec4f(encoded_of(out.r), encoded_of(out.g), encoded_of(out.b), color.a);
}
`,
};

export const gpuLensFlare: GpuRenderer<typeof lensFlare.props> = (
  input,
  props,
  { device },
) => {
  const parts = flareParts(input.width, input.height, {
    x: props.x / 100,
    y: props.y / 100,
    brightness: props.brightness,
    lens: props.lens as FlareLens,
    color: rgbOfHex(props.color),
  });
  const table = Float32Array.from(
    parts.ghosts.flatMap(({ x, y, radius, strength }) => [
      x,
      y,
      radius,
      strength,
    ]),
  );
  return runPixelPass(
    device,
    FLARE,
    input,
    {
      short: parts.short,
      diagonal: parts.diagonal,
      lx: parts.lx,
      ly: parts.ly,
      power: parts.power,
      cr: parts.color[0],
      cg: parts.color[1],
      cb: parts.color[2],
      ghosts: parts.ghosts.length,
      stretch: parts.stretch,
      anamorphic: parts.anamorphic ? 1 : 0,
      kr: parts.cast[0],
      kg: parts.cast[1],
      kb: parts.cast[2],
      halo: parts.halo,
      sr: parts.haloSplit[0],
      sg: parts.haloSplit[1],
      sb: parts.haloSplit[2],
    },
    table,
  );
};
