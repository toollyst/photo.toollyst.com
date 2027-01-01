import { type FlatField, flatTable } from '../../core/flat-field';
import {
  guidedUpright,
  lensPlan,
  type Measured,
  measureLinesOf,
  measureStep,
  type Upright,
} from '../../filters/lens';
import { WGSL_TRIG } from '../../render/gpu/math/trig';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture, levelsOf, type Picture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { evensLight, guideLines, type lensCorrection } from './spec';

/*
 * Worker only. Lens Correction on the GPU (`render.ts`): the lens's
 * distortion, perspective, fringes and vignetting in one pass, each pixel
 * worked out as `filters/lens.ts`'s `lensCorrect` works it out (its
 * numbers from `lensPlan` on the CPU), reading the picture premultiplied
 * in light between its pixels as `sampleInto` reads its planes. Upright
 * reads the 8-bit picture as the 8-bit engine reads it, only the pixels
 * it looks at brought back (`measureStep`). Then purple and green fringes
 * cleared (`defringe`), unrounded.
 */

/** `core/flat-field.ts`'s `flatten`: the surface's control points in the table. */
const FLATTEN: PixelPass = {
  name: 'flat-field',
  values: ['across', 'down', 'knee'],
  table: true,
  code: /* wgsl */ `
fn spline(t: f32) -> vec4f {
  let u = 1.0 - t;
  return vec4f(
    u * u * u,
    3.0 * t * t * t - 6.0 * t * t + 4.0,
    3.0 * u * u * u - 6.0 * u * u + 4.0,
    t * t * t,
  ) / 6.0;
}
fn top_of(c: vec3f) -> f32 { return max(c.r, max(c.g, c.b)); }
fn pixel(color: vec4f) -> vec4f {
  let spans = vec2f(values.across, values.down);
  let at = (vec2f(here) + 0.5) / vec2f(textureDimensions(input)) * spans;
  let span = min(spans - 1.0, floor(at));
  let wx = spline(at.x - span.x);
  let wy = spline(at.y - span.y);
  let cols = u32(values.across) + 3u;
  var up = vec3f(0.0);
  for (var j = 0u; j < 4u; j++) {
    for (var i = 0u; i < 4u; i++) {
      let k = ((u32(span.y) + j) * cols + u32(span.x) + i) * 3u;
      up += wx[i] * wy[j] * vec3f(table[k], table[k + 1u], table[k + 2u]);
    }
  }
  var c = vec3f(linear_of(color.r), linear_of(color.g), linear_of(color.b));
  let knee = values.knee;
  if (knee > 0.0) {
    let top = top_of(c);
    if (top > knee) {
      c *= (knee - (1.0 - knee) *
        log(1.0 - (min(0.9995, top) - knee) / (1.0 - knee))) / top;
    }
  }
  c *= exp2(up);
  if (knee > 0.0) {
    let top = top_of(c);
    if (top > knee) {
      c *= (knee + (1.0 - knee) *
        (1.0 - exp(-(top - knee) / (1.0 - knee)))) / top;
    }
  }
  return vec4f(encoded_of(c.r), encoded_of(c.g), encoded_of(c.b), color.a);
}
`,
};

/** The picture evened by a photo of white paper, as the lens and the sensor left it. */
const evened = (
  device: GPUDevice,
  input: Picture,
  field: FlatField,
  props: { flatLight: number; flatColor: number; flatKnee: number },
): Picture =>
  runPixelPass(
    device,
    FLATTEN,
    input,
    { across: field.across, down: field.down, knee: props.flatKnee },
    { table: flatTable(field, props.flatLight / 100, props.flatColor / 100) },
  );

/** Every `step`-th pixel across and down: what Upright reads. */
const EVERY: PixelPass = {
  name: 'lens-upright-grid',
  values: ['step'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  return textureLoad(input, here * u32(values.step), 0);
}
`,
};

async function measured(
  device: GPUDevice,
  input: Picture,
  props: Parameters<typeof gpuLensCorrection>[1],
): Promise<Measured | null> {
  const { width, height } = input;
  const upright = props.upright as Upright;
  if (upright === 'off') return null;
  if (upright === 'guided') {
    return guidedUpright(
      guideLines(props.guides),
      width,
      height,
      props.distortion,
    );
  }
  const step = measureStep(width, height);
  const gw = Math.floor((width - 1) / step) + 1;
  const gh = Math.floor((height - 1) / step) + 1;
  const grid = runPixelPass(
    device,
    EVERY,
    input,
    { step },
    { width: gw, height: gh },
  );
  const data = await levelsOf(device, grid);
  closePicture(device, grid);
  return measureLinesOf(
    (x, y) => {
      const i = ((y / step) * gw + x / step) * 4;
      return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    },
    width,
    height,
  );
}

const PLAN = [
  'cx',
  'cy',
  'radius',
  'hx',
  'hy',
  'zoom',
  'wide',
  'round',
  'fill',
  'offx',
  'offy',
  'stretch',
  'cos',
  'sin',
  'kv',
  'kh',
  'barrel',
  'bend',
  'profiled',
  'd1',
  'd2',
  'd3',
  'd4',
  'd5',
  'd6',
  'vr',
  'cr',
  'br',
  'r3',
  'r4',
  'r5',
  'r6',
  'vb',
  'cb',
  'bb',
  'b3',
  'b4',
  'b5',
  'b6',
  'mx',
  'my',
  'lx',
  'ly',
  'fish',
  'f1',
  'f2',
  'k1',
  'k2',
  'k3',
  'k4',
  'k5',
  'red',
  'blue',
  'fringes',
  'shade',
  'lift',
  'start',
] as const;

/** `lensCorrect`, a pixel at a time. */
const LENS: PixelPass = {
  name: 'lens-correction',
  values: PLAN,
  code: /* wgsl */ `
${WGSL_TRIG}
// A pixel premultiplied in light, as the planes hold it.
fn tap(x: f32, y: f32) -> vec4f {
  let c = textureLoad(input, vec2u(u32(x), u32(y)), 0);
  return vec4f(
    linear_of(c.r) * c.a,
    linear_of(c.g) * c.a,
    linear_of(c.b) * c.a,
    c.a,
  );
}
// \`sampleInto\`: between the four nearest, edges held.
fn planes_at(p: vec2f) -> vec4f {
  let last = vec2f(textureDimensions(input)) - 1.0;
  let f = clamp(p, vec2f(0.0), last);
  let x0 = floor(f.x);
  let y0 = floor(f.y);
  let x1 = min(last.x, x0 + 1.0);
  let y1 = min(last.y, y0 + 1.0);
  let tx = f.x - x0;
  let ty = f.y - y0;
  let a = tap(x0, y0);
  let b = tap(x1, y0);
  let c = tap(x0, y1);
  let d = tap(x1, y1);
  let top = a + (b - a) * tx;
  let bottom = c + (d - c) * tx;
  return top + (bottom - top) * ty;
}
// From a result's point (half diagonals) to the picture's.
fn lens_inverse(u: f32, v: f32) -> vec2f {
  var x = (u - values.offx) / values.zoom;
  var y = (v - values.offy) / values.zoom;
  x /= values.stretch;
  y *= values.stretch;
  if (values.wide > 0.0) {
    x *= values.fill;
    y *= values.fill;
    if (values.round > 0.0) {
      let left = 1.0 - values.wide * values.wide * (x * x + y * y) / 4.0;
      let by = select(1e6, 1.0 / left, left > 1e-6);
      x *= by;
      y *= by;
    } else {
      x = sinh(values.wide * x) / values.wide;
      y = sinh(values.wide * y) / values.wide;
    }
  }
  let rx = x * values.cos - y * values.sin;
  let ry = x * values.sin + y * values.cos;
  let w = 1.0 + values.kv * ry + values.kh * rx;
  x = rx / w;
  y = ry / w;
  let k = 1.0 - values.barrel * (x * x + y * y);
  x *= k;
  y *= k;
  if (values.profiled > 0.0 && values.bend != 0.0) {
    // \`profilePlace\`.
    let middle = vec2f(values.mx, values.my);
    let p = vec2f(x, y) - middle;
    let r = length(p);
    var by = r * (values.d1 + r * (values.d2 + r * (values.d3 +
      r * (values.d4 + r * (values.d5 + r * values.d6)))));
    if (values.fish > 0.0) {
      let angle = precise_atan(r / values.fish);
      let t2 = angle * angle;
      let read = values.fish * angle * (1.0 + t2 * (values.f1 + t2 * values.f2));
      by = select(0.0, read / max(r, 1e-6) - 1.0, r > 1e-6);
    }
    let lean = vec2f(values.lx, values.ly);
    let moved = by * p + 2.0 * dot(lean, p) * p + r * r * lean;
    x += values.bend * moved.x;
    y += values.bend * moved.y;
  }
  return vec2f(x, y);
}
fn pixel(color: vec4f) -> vec4f {
  let radius = values.radius;
  let s = lens_inverse(
    (f32(here.x) - values.cx) / radius,
    (f32(here.y) - values.cy) / radius,
  );
  if (!(abs(s.x) <= values.hx + 1e-6 && abs(s.y) <= values.hy + 1e-6)) {
    return vec4f(0.0);
  }
  let middle = vec2f(values.cx, values.cy);
  var out = planes_at(middle + s * radius);
  // What the lens did is counted from its own middle.
  let lens = vec2f(values.mx, values.my);
  let from_lens = s - lens;
  let q = length(from_lens);
  let r = length(s);
  if (values.fringes > 0.0) {
    var own = vec2f(1.0);
    if (values.profiled > 0.0) {
      own = vec2f(
        values.vr + q * (values.cr + q * (values.br + q * (values.r3 +
          q * (values.r4 + q * (values.r5 + q * values.r6))))),
        values.vb + q * (values.cb + q * (values.bb + q * (values.b3 +
          q * (values.b4 + q * (values.b5 + q * values.b6))))),
      );
    }
    out.r = planes_at(
      middle + (lens + from_lens * own.x) * values.red * radius,
    ).r;
    out.b = planes_at(
      middle + (lens + from_lens * own.y) * values.blue * radius,
    ).b;
  }
  if (values.profiled > 0.0 && values.shade != 0.0) {
    let r2 = q * q;
    let falloff = r2 * (values.k1 + r2 * (values.k2 + r2 * (values.k3 +
      r2 * (values.k4 + r2 * values.k5))));
    out = vec4f(out.rgb / max(0.05, 1.0 + values.shade * falloff), out.a);
  }
  if (values.lift != 0.0) {
    let t = clamp((r - values.start) / (1.0 - values.start), 0.0, 1.0);
    out = vec4f(out.rgb * exp2(values.lift * t * t * (3.0 - 2.0 * t)), out.a);
  }
  if (out.a <= 0.0) { return vec4f(0.0, 0.0, 0.0, out.a); }
  let c = out.rgb / out.a;
  return vec4f(encoded_of(c.r), encoded_of(c.g), encoded_of(c.b), out.a);
}
`,
};

/** `filters/lens.ts`'s `defringe`, in levels of 255. */
const DEFRINGE: PixelPass = {
  name: 'defringe',
  values: ['purple', 'green'],
  code: /* wgsl */ `
fn luma_at(p: vec2i) -> f32 {
  return dot(load_at(input, p).rgb * 255.0, vec3f(0.299, 0.587, 0.114));
}
fn within(hue: f32, low: f32, high: f32) -> f32 {
  let d = select(select(0.0, hue - high, hue > high), low - hue, hue < low);
  return max(0.0, 1.0 - d / 20.0);
}
fn pixel(color: vec4f) -> vec4f {
  let c = color.rgb * 255.0;
  let most = max(c.r, max(c.g, c.b));
  let least = min(c.r, min(c.g, c.b));
  if (most - least < 8.0) { return color; }
  let at = vec2i(here);
  let l = luma_at(at);
  var edge = 0.0;
  for (var dy = -2; dy <= 2; dy++) {
    for (var dx = -2; dx <= 2; dx++) {
      edge = max(edge, abs(luma_at(at + vec2i(dx, dy)) - l));
    }
  }
  let near = min(1.0, edge / 60.0);
  if (near == 0.0) { return color; }
  let d = most - least;
  var hue: f32;
  if (most == c.r) {
    hue = (c.g - c.b) / d * 60.0;
  } else if (most == c.g) {
    hue = ((c.b - c.r) / d + 2.0) * 60.0;
  } else {
    hue = ((c.r - c.g) / d + 4.0) * 60.0;
  }
  if (hue < 0.0) { hue += 360.0; }
  let k = near * max(
    values.purple / 100.0 * within(hue, 260.0, 320.0),
    values.green / 100.0 * within(hue, 80.0, 160.0),
  );
  if (k <= 0.0) { return color; }
  return vec4f((c + (vec3f(l) - c) * k) / 255.0, color.a);
}
`,
};

export const gpuLensCorrection: GpuRenderer<
  typeof lensCorrection.props
> = async (taken, props, { device }) => {
  const input = props.flat ? evened(device, taken, props.flat, props) : taken;
  const { width, height } = input;
  const upright = props.upright as Upright;
  const plan = lensPlan(
    width,
    height,
    {
      ...props,
      upright,
      profileVignetting: evensLight(props) ? 0 : props.profileVignetting,
    },
    await measured(device, input, props),
  );
  const { profile } = plan;
  const corrected = runPixelPass(device, LENS, input, {
    cx: plan.cx,
    cy: plan.cy,
    radius: plan.radius,
    hx: plan.half.x,
    hy: plan.half.y,
    zoom: plan.zoom,
    wide: plan.wide.k,
    round: plan.wide.round ? 1 : 0,
    fill: plan.wide.fill,
    offx: plan.offX,
    offy: plan.offY,
    stretch: plan.stretch,
    cos: plan.cos,
    sin: plan.sin,
    kv: plan.kv,
    kh: plan.kh,
    barrel: plan.barrel,
    bend: plan.bend,
    profiled: profile ? 1 : 0,
    d1: profile?.distortion[0] ?? 0,
    d2: profile?.distortion[1] ?? 0,
    d3: profile?.distortion[2] ?? 0,
    d4: profile?.distortion[3] ?? 0,
    d5: profile?.distortion[4] ?? 0,
    d6: profile?.distortion[5] ?? 0,
    vr: profile?.red[0] ?? 1,
    cr: profile?.red[1] ?? 0,
    br: profile?.red[2] ?? 0,
    r3: profile?.red[3] ?? 0,
    r4: profile?.red[4] ?? 0,
    r5: profile?.red[5] ?? 0,
    r6: profile?.red[6] ?? 0,
    vb: profile?.blue[0] ?? 1,
    cb: profile?.blue[1] ?? 0,
    bb: profile?.blue[2] ?? 0,
    b3: profile?.blue[3] ?? 0,
    b4: profile?.blue[4] ?? 0,
    b5: profile?.blue[5] ?? 0,
    b6: profile?.blue[6] ?? 0,
    mx: profile?.middle?.[0] ?? 0,
    my: profile?.middle?.[1] ?? 0,
    lx: profile?.lean?.[0] ?? 0,
    ly: profile?.lean?.[1] ?? 0,
    fish: profile?.fisheye?.[0] ?? 0,
    f1: profile?.fisheye?.[1] ?? 0,
    f2: profile?.fisheye?.[2] ?? 0,
    k1: profile?.vignetting[0] ?? 0,
    k2: profile?.vignetting[1] ?? 0,
    k3: profile?.vignetting[2] ?? 0,
    k4: profile?.vignetting[3] ?? 0,
    k5: profile?.vignetting[4] ?? 0,
    red: plan.red,
    blue: plan.blue,
    fringes: plan.fringes ? 1 : 0,
    shade: plan.shade,
    lift: plan.lift,
    start: plan.start,
  });
  if (input !== taken) closePicture(device, input);
  if (props.purple <= 0 && props.green <= 0) return corrected;
  const out = runPixelPass(device, DEFRINGE, corrected, {
    purple: props.purple,
    green: props.green,
  });
  closePicture(device, corrected);
  return out;
};
