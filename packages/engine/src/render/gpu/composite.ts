import { type GatherPass, runGatherPass } from './gather';
import type { Picture } from './picture';

/*
 * Worker only. Porter–Duff operations a canvas has besides source-over
 * (`blend.ts` does that, with every blend mode): a source painted only on
 * what is there (source-atop), what is there kept only where the source
 * is (destination-in) or only where it isn't (destination-out). The
 * source at `opacity`, as a canvas's `globalAlpha`; straight color in and
 * out, nothing clipped.
 */

export type Composite = 'source-atop' | 'destination-in' | 'destination-out';

const OPS: readonly Composite[] = [
  'source-atop',
  'destination-in',
  'destination-out',
];

const COMPOSITE: GatherPass = {
  name: 'composite',
  inputs: 2,
  values: ['op', 'opacity'],
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let d = load0(p);
  let s = load1(p);
  let sa = s.a * values.opacity;
  let op = u32(values.op);
  if (op == 0u) {
    if (d.a <= 0.0) { return vec4f(0.0); }
    return vec4f(s.rgb * sa + d.rgb * (1.0 - sa), d.a);
  }
  let a = d.a * select(1.0 - sa, sa, op == 1u);
  if (a <= 0.0) { return vec4f(0.0); }
  return vec4f(d.rgb, a);
}
`,
};

/**
 * `source` drawn onto `dest` with `op` at `opacity` (0–100), as a new
 * picture the size of `dest`; both are left to the caller.
 */
export function compositePictures(
  device: GPUDevice,
  dest: Picture,
  source: Picture,
  op: Composite,
  opacity = 100,
): Picture {
  return runGatherPass(
    device,
    COMPOSITE,
    [dest, source],
    dest.width,
    dest.height,
    { op: OPS.indexOf(op), opacity: opacity / 100 },
  );
}
