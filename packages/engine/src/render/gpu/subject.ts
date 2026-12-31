import { type SubjectGrid, wholePixelsIn } from '../../core/area/subject';
import { type PixelPass, runPixelPass } from './pass';
import type { Picture } from './picture';

/*
 * Worker only. The subject model's grid (`cachedSubjectMask`) over a
 * picture on the GPU, in floats: each pixel's likelihood read between the
 * grid's cells at its middle, as `core/area/subject.ts`'s `subjectAlphas` reads
 * it (the 8-bit engine draws the same grid on a canvas, its cells rounded
 * to bytes: `maskCanvas`). A closer look's finer cells decide over the
 * whole pixels inside its part; past the view the model saw, nothing.
 */

const SUBJECT: PixelPass = {
  name: 'subject',
  values: [
    'width',
    'height',
    'size',
    'rows',
    'vx',
    'vy',
    'vw',
    'vh',
    'detail',
    'dsize',
    'drows',
    'ax',
    'ay',
    'aw',
    'ah',
    'left',
    'top',
    'right',
    'bottom',
  ],
  table: true,
  code: /* wgsl */ `
fn grid_at(start: u32, size: f32, rows: f32, u: f32, v: f32) -> f32 {
  let x = clamp(u * size - 0.5, 0.0, size - 1.0);
  let y = clamp(v * rows - 0.5, 0.0, rows - 1.0);
  let x0 = floor(x);
  let y0 = floor(y);
  let x1 = min(size - 1.0, x0 + 1.0);
  let y1 = min(rows - 1.0, y0 + 1.0);
  let fx = x - x0;
  let fy = y - y0;
  let across = u32(size);
  let upper = start + u32(y0) * across;
  let lower = start + u32(y1) * across;
  let top = table[upper + u32(x0)] * (1.0 - fx) + table[upper + u32(x1)] * fx;
  let bottom = table[lower + u32(x0)] * (1.0 - fx) + table[lower + u32(x1)] * fx;
  return top * (1.0 - fy) + bottom * fy;
}
fn pixel(color: vec4f) -> vec4f {
  let p = vec2f(here);
  let u = (p.x + 0.5) / values.width;
  let v = (p.y + 0.5) / values.height;
  if (values.detail == 1.0 && p.x >= values.left && p.x < values.right &&
      p.y >= values.top && p.y < values.bottom) {
    let first = u32(values.size * values.rows);
    let a = grid_at(first, values.dsize, values.drows, (u - values.ax) / values.aw, (v - values.ay) / values.ah);
    return vec4f(0.0, 0.0, 0.0, a);
  }
  let gx = (u - values.vx) / values.vw;
  let gy = (v - values.vy) / values.vh;
  if (gx < 0.0 || gx > 1.0 || gy < 0.0 || gy > 1.0) { return vec4f(0.0); }
  return vec4f(0.0, 0.0, 0.0, grid_at(0u, values.size, values.rows, gx, gy));
}
`,
};

/**
 * The grid over a `like`-sized picture: clear, its alpha the subject's
 * likelihood (0–1, unrounded). A new picture.
 */
export function subjectPicture(
  device: GPUDevice,
  grid: SubjectGrid,
  like: Picture,
): Picture {
  const { width, height } = like;
  const { size, rows = size, data, detail } = grid;
  const view = grid.view ?? { x: 0, y: 0, width: 1, height: 1 };
  const part = detail && wholePixelsIn(detail.area, width, height);
  const table = new Float32Array(
    size * rows + (detail && part ? detail.size * detail.rows : 0) || 1,
  );
  table.set(data);
  if (detail && part) table.set(detail.data, size * rows);
  return runPixelPass(
    device,
    SUBJECT,
    like,
    {
      width,
      height,
      size,
      rows,
      vx: view.x,
      vy: view.y,
      vw: view.width,
      vh: view.height,
      detail: detail && part ? 1 : 0,
      dsize: detail?.size ?? 1,
      drows: detail?.rows ?? 1,
      ax: detail?.area.x ?? 0,
      ay: detail?.area.y ?? 0,
      aw: detail?.area.width ?? 1,
      ah: detail?.area.height ?? 1,
      left: part?.left ?? 0,
      top: part?.top ?? 0,
      right: part?.right ?? 0,
      bottom: part?.bottom ?? 0,
    },
    table,
  );
}
