import {
  quadRowCounts,
  warpBacks,
  warpPlanes,
} from '../../filters/perspective-warp';
import { type MapPass, remappedByPass } from '../../render/gpu/remap';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { multiplyH } from '../../stack/homography';
import type { perspectiveWarp } from './spec';

/*
 * Worker only. Perspective Warp on the GPU (`render.ts`): the map
 * `perspectiveWarpMap` gives, worked out here for each pixel rather than
 * on the CPU and sent up, and the picture read through it in floats.
 * Which plane holds a pixel comes from whole-number counts per row
 * (`quadRowCounts`), so a pixel by a plane's edge falls on the side the
 * CPU's doubles put it; the perspectives are moved to the picture's
 * middle, so a float works them out on small numbers.
 */

/** Table entries per plane: its perspective back (9), then its quad's corners (8), both from the middle. */
const PLANE = 17;

const PERSPECTIVE_WARP: MapPass = {
  name: 'perspective-warp',
  values: ['planes', 'ox', 'oy'],
  table: true,
  code: /* wgsl */ `
fn corner(p: u32, k: u32) -> vec2f {
  let at = p * ${PLANE}u + 9u + (k % 4u) * 2u;
  return vec2f(table[at], table[at + 1u]);
}
// How far u is from plane p's edges.
fn edge_distance(p: u32, u: vec2f) -> f32 {
  var best = 3.0e38;
  for (var i = 0u; i < 4u; i++) {
    let a = corner(p, i + 3u);
    let d = corner(p, i) - a;
    let l = dot(d, d);
    let t = clamp(dot(u - a, d) / select(1.0, l, l != 0.0), 0.0, 1.0);
    best = min(best, length(u - a - t * d));
  }
  return best;
}
fn source_of() -> vec2f {
  let n = u32(values.planes);
  let rows = n * ${PLANE}u + here.y * n * 4u;
  let x = f32(here.x);
  var chosen = n;
  for (var p = 0u; p < n && chosen == n; p++) {
    var crossed = 0u;
    for (var e = 0u; e < 4u; e++) {
      if (x < table[rows + p * 4u + e]) { crossed += 1u; }
    }
    if ((crossed & 1u) == 1u) { chosen = p; }
  }
  let u = vec2f(x + 0.5 - values.ox, f32(here.y) + 0.5 - values.oy);
  if (chosen == n) {
    var near = 3.4e38;
    for (var p = 0u; p < n; p++) {
      let d = edge_distance(p, u);
      if (d < near) {
        near = d;
        chosen = p;
      }
    }
  }
  let h = chosen * ${PLANE}u;
  let w = table[h + 6u] * u.x + table[h + 7u] * u.y + table[h + 8u];
  let s = vec2f(
    table[h] * u.x + table[h + 1u] * u.y + table[h + 2u],
    table[h + 3u] * u.x + table[h + 4u] * u.y + table[h + 5u],
  ) / w;
  if (!(abs(s.x) < 1e30 && abs(s.y) < 1e30)) { return vec2f(-1e9); }
  // The map's places are pixels' corners; the reading's, their centers.
  return vec2f(values.ox, values.oy) + s - 0.5;
}
`,
};

export const gpuPerspectiveWarp: GpuRenderer<typeof perspectiveWarp.props> = (
  input,
  props,
  { device },
) => {
  const { width, height } = input;
  const planes = warpBacks(
    warpPlanes(props.planes, props.warped, width, height),
  );
  if (!planes) return input;
  const ox = Math.round(width / 2);
  const oy = Math.round(height / 2);
  const n = planes.length;
  const table = new Float32Array(n * PLANE + height * n * 4);
  planes.forEach(({ quad, back }, p) => {
    // From the middle to the middle: T(−o) · back · T(o), its last entry 1.
    const moved = multiplyH(
      [1, 0, -ox, 0, 1, -oy, 0, 0, 1],
      multiplyH(back, [1, 0, ox, 0, 1, oy, 0, 0, 1]),
    );
    const last = moved[8] || 1;
    table.set(
      [
        ...moved.map((v) => v / last),
        ...quad.flatMap(([x, y]) => [x - ox, y - oy]),
      ],
      p * PLANE,
    );
  });
  for (let y = 0; y < height; y++) {
    planes.forEach(({ quad }, p) => {
      table.set(quadRowCounts(quad, y, width), n * PLANE + (y * n + p) * 4);
    });
  }
  return remappedByPass(
    device,
    input,
    PERSPECTIVE_WARP,
    { planes: n, ox, oy },
    'clear',
    { table },
  );
};
