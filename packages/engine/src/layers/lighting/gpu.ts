import { rgbOfHex } from '../../core/color/color-space';
import { type LightKind, lightingParts } from '../../filters/render';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { lighting } from './spec';

/*
 * Worker only. Lighting Effects on the GPU (`filters/render.ts`'s
 * `lighting`, the lamp from `lightingParts`): the surface raised by the
 * picture's brightness, lit with Lambert's law by a spot, point or
 * infinite light over the light everywhere, in floats.
 */

const KINDS: Record<LightKind, number> = { spot: 0, point: 1, infinite: 2 };

const LIGHTING: PixelPass = {
  name: 'lighting',
  values: [
    'kind',
    'bump',
    'lx',
    'ly',
    'lz',
    'ax',
    'ay',
    'az',
    'cone',
    'reach',
    'sx',
    'sy',
    'sz',
    'ambient',
    'power',
    'cr',
    'cg',
    'cb',
  ],
  code: /* wgsl */ `
fn height_at(x: i32, y: i32) -> f32 {
  return gray601_of(load_at(input, vec2i(x, y)).rgb);
}
fn pixel(color: vec4f) -> vec4f {
  let x = i32(here.x);
  let y = i32(here.y);
  // The surface's normal from its slope.
  let sx = (height_at(x + 1, y) - height_at(x - 1, y)) * values.bump;
  let sy = (height_at(x, y + 1) - height_at(x, y - 1)) * values.bump;
  let normal = vec3f(-sx, -sy, 1.0) / length(vec3f(sx, sy, 1.0));
  var lit: f32;
  if (values.kind == 2.0) {
    lit = max(0.0, dot(normal, vec3f(values.sx, values.sy, values.sz)));
  } else {
    let to = vec3f(values.lx - f32(x), values.ly - f32(y), values.lz);
    let d = to / length(to);
    lit = max(0.0, dot(normal, d));
    if (values.kind == 0.0) {
      // Inside the cone, fading over its outer fifth.
      let along = -dot(d, vec3f(values.ax, values.ay, values.az));
      lit *= clamp((along - values.cone) / ((1.0 - values.cone) * 0.2), 0.0, 1.0);
    } else {
      let flat = length(to.xy) / values.reach;
      lit *= max(0.0, 1.0 - flat * flat);
    }
  }
  let gain = values.ambient + lit * values.power * vec3f(values.cr, values.cg, values.cb);
  return vec4f(color.rgb * gain, color.a);
}
`,
};

export const gpuLighting: GpuRenderer<typeof lighting.props> = (
  input,
  props,
  { device },
) => {
  const kind = props.light as LightKind;
  const parts = lightingParts(input.width, input.height, {
    kind,
    x: props.x / 100,
    y: props.y / 100,
    toX: props.toX / 100,
    toY: props.toY / 100,
    spread: props.spread,
    intensity: props.intensity,
    ambience: props.ambience,
    color: rgbOfHex(props.color),
    height: props.height,
  });
  return runPixelPass(device, LIGHTING, input, {
    kind: KINDS[kind] ?? 0,
    bump: parts.bump,
    lx: parts.lx,
    ly: parts.ly,
    lz: parts.lz,
    ax: parts.aim[0],
    ay: parts.aim[1],
    az: parts.aim[2],
    cone: parts.cone,
    reach: parts.reach,
    sx: parts.sun[0],
    sy: parts.sun[1],
    sz: parts.sun[2],
    ambient: parts.ambient,
    power: parts.power,
    cr: parts.color[0],
    cg: parts.color[1],
    cb: parts.color[2],
  });
};
