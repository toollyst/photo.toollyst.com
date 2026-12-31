import type { PathData } from '../../core/path/vector-path';
import { FLOW_GRID, flowField, pathSteps } from '../../filters/path-blur';
import { holding } from '../spill-work';
import { valueKey } from '../strokes/stroke-cache';
import { runByWork, type WorkPass } from './by-work';
import { BUFFER } from './flags';
import { keepDrawing, keptDrawing } from './paint/kept-drawings';
import { WORKGROUP } from './pass';
import {
  closePicture,
  newPicture,
  type Picture,
  pictureBytes,
  pictureOfFloats,
} from './picture';

/*
 * Worker only. A path blur on the GPU (`filters/path-blur.ts`): each pixel
 * the mean of those met following the lines' flow from it. The flow is
 * worked out on the CPU: where two pieces of a line are as near, a 32-bit
 * float's rounding would pick the other's way, and the picture smears off
 * the CPU's by far. It is of the lines and the picture's size alone, so it
 * is kept by them (`kept-drawings.ts`): a drag of the distance follows the
 * one there is. The colors and the flow are read between their pixels by
 * hand: a sampler's weights have 8 bits.
 */

const FOLLOW: WorkPass = {
  name: 'path blur',
  code: /* wgsl */ `
struct Values { steps: f32, step: f32, both: f32, unused: f32 }
@group(0) @binding(2) var input: texture_2d<f32>;
@group(0) @binding(3) var<uniform> values: Values;
@group(0) @binding(4) var ways: texture_2d<f32>;
var<private> last: vec2i;
// The last of the flow's points with one after it, across and down.
var<private> most: vec2i;
var<private> sum: vec4f;

fn color_of(x: i32, y: i32) -> vec4f {
  let c = textureLoad(input, vec2i(x, y), 0);
  return vec4f(c.rgb * c.a, c.a);
}
// The way the flow goes at a pixel and 'part' of one past it, between the flow's points; past its edges, its edge's.
fn way_at(p: vec2i, part: vec2f) -> vec2f {
  let cell = p >> vec2u(${Math.log2(FLOW_GRID)}u);
  let i = clamp(cell, vec2i(0), most);
  var t = (vec2f(p - cell * ${FLOW_GRID}) + part) / ${FLOW_GRID}.0;
  if (any(cell < vec2i(0)) || any(cell >= most)) {
    t = select(t, vec2f(0.0), cell < vec2i(0));
    t = select(t, vec2f(0.999), cell > most);
    t = select(t, min(t, vec2f(0.999)), cell == most);
  }
  let top = mix(textureLoad(ways, i, 0).xy, textureLoad(ways, i + vec2i(1, 0), 0).xy, t.x);
  let bottom = mix(textureLoad(ways, i + vec2i(0, 1), 0).xy, textureLoad(ways, i + 1, 0).xy, t.x);
  return mix(top, bottom, t.y);
}
// Follows the flow from a pixel, or goes against it ('step' below 0), taking in the color at each step. A place is a
// whole pixel and a part of one: a float tells less of a large number, and where lines turn, a
// thousandth of a pixel's difference grows as it is followed.
fn follow(from_pixel: vec2i, step: f32) {
  var p = from_pixel;
  var part = vec2f(0.0);
  for (var k = 0; k < i32(values.steps); k++) {
    part += way_at(p, part) * step;
    let down = floor(part);
    p += vec2i(down);
    part -= down;
    let a = clamp(p, vec2i(0), last);
    let b = clamp(p + 1, vec2i(0), last);
    let top = mix(color_of(a.x, a.y), color_of(b.x, a.y), part.x);
    let bottom = mix(color_of(a.x, b.y), color_of(b.x, b.y), part.x);
    sum += mix(top, bottom, part.y);
  }
}
@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  last = vec2i(textureDimensions(input)) - 1;
  most = vec2i(textureDimensions(ways)) - 2;
  let at = vec2i(id.xy) + vec2i(0, i32(band.x));
  if (any(at > last)) { return; }
  sum = color_of(at.x, at.y);
  follow(at, -values.step);
  if (values.both > 0.0) { follow(at, values.step); }
  if (sum.a <= 0.0) { textureStore(output, at, vec4f(0.0)); return; }
  let taps = 1.0 + values.steps * (1.0 + values.both);
  textureStore(output, at, vec4f(sum.rgb / sum.a, sum.a / taps));
}
`,
};

let worked = 0;

/** How many flows were worked out so far, not used as kept: for a test. */
export const flowsWorked = () => worked;

/** The lines' flow over a picture of this size (its ways in red and green), the caller's: the one kept, or worked out and kept. */
function flowPicture(
  device: GPUDevice,
  { width, height }: Picture,
  paths: PathData,
): Picture {
  const key = valueKey(`path flow ${width}x${height}`, paths);
  const kept = keptDrawing(device, key);
  if (kept) return kept;
  worked++;
  const { dx, dy, columns, rows } = flowField(width, height, paths);
  const ways = new Float32Array(columns * rows * 4);
  for (let i = 0; i < dx.length; i++) {
    ways[i * 4] = dx[i];
    ways[i * 4 + 1] = dy[i];
  }
  const flow = pictureOfFloats(device, columns, rows, ways);
  keepDrawing(device, key, flow);
  return flow;
}

/** `input` smeared `distance` pixels along the paths, as a new picture; itself under a pixel. */
export async function pathBlurPicture(
  device: GPUDevice,
  input: Picture,
  paths: PathData,
  distance: number,
  centered: boolean,
): Promise<Picture> {
  if (distance < 1) return input;
  const { width, height } = input;
  const { steps, step } = pathSteps(distance, centered);
  const flow = flowPicture(device, input, paths);
  try {
    return await holding(pictureBytes(flow) + 32, async () => {
      const values = device.createBuffer({
        size: 16,
        usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
      });
      device.queue.writeBuffer(
        values,
        0,
        Float32Array.of(steps, step, centered ? 1 : 0, 0),
      );
      const out = newPicture(device, width, height);
      try {
        const taps = 1 + steps * (centered ? 2 : 1);
        // Each tap mixes four of the picture's pixels and four of the flow's.
        const work = { reads: width * taps * 8, pixels: width };
        runByWork(device, FOLLOW, out, work, [input, values, flow]);
      } catch (error) {
        closePicture(device, out);
        throw error;
      } finally {
        values.destroy();
      }
      return out;
    });
  } finally {
    closePicture(device, flow);
  }
}
