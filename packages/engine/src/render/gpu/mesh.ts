import { triangleLod } from '../resample';

/*
 * The triangles the GPU draws a picture through a mesh with
 * (`resample.ts`), worked out as `render/resample.ts`'s `drawMesh` lays
 * them: each cell two triangles, each read at its own level of detail.
 * `drawMesh` fills a triangle's pixels first, then, in a second round,
 * the pixels within a pixel outside it that no triangle filled (the
 * picture's clear border fades them: a softened edge). Here the second
 * round is each triangle with its sides pushed a pixel out, drawn behind
 * every first-round triangle.
 *
 * The GPU snaps corners to a 256th of a pixel, so which pixels a
 * triangle fills, and where a pixel reads the picture, are not left to
 * it: each triangle is drawn a little larger and carries its sides and
 * its map from pixels to the picture, and each pixel works out whether
 * it is in and where it reads, as `drawMesh` does. Pure: no GPU.
 */

/**
 * Floats per corner: x, y (pixels), depth; then the triangle's own: its
 * level and how far past its sides a pixel may be (`reach`); the box of
 * pixels it may fill (left, top, right, bottom); its map (u, v at the
 * box's top left pixel corner, and how they change a pixel across and
 * down); and each side's distance from a pixel (how it changes across
 * and down, and its value at the box's corner; positive inside).
 */
export const CORNER_FLOATS = 24;

/** Depth of the first round and of the softened edges: the first drawn wins. */
const INSIDE = 0.25;
const FRINGE = 0.75;

/** How much larger than asked a triangle is drawn, in pixels: past the GPU's snapping. */
const SLACK = 1 / 16;

/** How far past its sides a first-round pixel may be (`drawMesh` allows a hair). */
const HAIR = 1e-5;

type Corner = [x: number, y: number, u: number, v: number];

/**
 * The corners of the triangles, `CORNER_FLOATS` each, three a triangle:
 * `points` are where the picture's grid lands in a `size` picture,
 * (columns + 1) × (rows + 1) of them row by row, the grid point (i, j)
 * being (i / columns, j / rows) of the picture; `base` is the picture's
 * size and `top` its smallest half's level.
 */
export function meshCorners(
  points: ArrayLike<number>,
  columns: number,
  rows: number,
  base: { width: number; height: number },
  size: { width: number; height: number },
  top: number,
): Float32Array {
  const out: number[] = [];
  const triangle = (corners: [Corner, Corner, Corner], fringe: boolean) => {
    const [[ax, ay, au, av], [bx, by, bu, bv], [cx, cy, cu, cv]] = corners;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) return;
    const lod = triangleLod(
      area,
      (bu - au) * (cv - av) - (bv - av) * (cu - au),
      base,
      top,
    );
    const pad = fringe ? 1 : 0;
    const left = Math.max(0, Math.floor(Math.min(ax, bx, cx) - pad));
    const upper = Math.max(0, Math.floor(Math.min(ay, by, cy) - pad));
    const right = Math.min(
      size.width - 1,
      Math.ceil(Math.max(ax, bx, cx) + pad),
    );
    const lower = Math.min(
      size.height - 1,
      Math.ceil(Math.max(ay, by, cy) + pad),
    );
    // The map from pixels to the picture, from the box's corner.
    const dux = ((bu - au) * (cy - ay) - (cu - au) * (by - ay)) / area;
    const duy = ((cu - au) * (bx - ax) - (bu - au) * (cx - ax)) / area;
    const dvx = ((bv - av) * (cy - ay) - (cv - av) * (by - ay)) / area;
    const dvy = ((cv - av) * (bx - ax) - (bv - av) * (cx - ax)) / area;
    // Each side's distance from a pixel, positive toward the corner across.
    const sign = Math.sign(area);
    const side = (px: number, py: number, qx: number, qy: number) => {
      const length = Math.hypot(qx - px, qy - py);
      const [x0, y0] = [px - left, py - upper];
      const [x1, y1] = [qx - left, qy - upper];
      return [
        ((py - qy) * sign) / length,
        ((qx - px) * sign) / length,
        ((x0 * y1 - y0 * x1) * sign) / length,
      ];
    };
    const own = [
      lod,
      fringe ? 1 : HAIR,
      left,
      upper,
      right,
      lower,
      au + dux * (left - ax) + duy * (upper - ay),
      av + dvx * (left - ax) + dvy * (upper - ay),
      dux,
      duy,
      dvx,
      dvy,
      ...side(bx, by, cx, cy),
      ...side(cx, cy, ax, ay),
      ...side(ax, ay, bx, by),
    ];
    // Drawn with its sides pushed out: the weight of the corner across
    // from a side is −(how far) / its height there.
    const reach = pad + SLACK;
    const ka = (reach * Math.hypot(cx - bx, cy - by)) / Math.abs(area);
    const kb = (reach * Math.hypot(ax - cx, ay - cy)) / Math.abs(area);
    const kc = (reach * Math.hypot(bx - ax, by - ay)) / Math.abs(area);
    for (const [wa, wb, wc] of [
      [1 + kb + kc, -kb, -kc],
      [-ka, 1 + ka + kc, -kc],
      [-ka, -kb, 1 + ka + kb],
    ]) {
      out.push(
        wa * ax + wb * bx + wc * cx,
        wa * ay + wb * by + wc * cy,
        fringe ? FRINGE : INSIDE,
        ...own,
      );
    }
  };
  const across = columns + 1;
  const at = (i: number, j: number): Corner => {
    const p = (j * across + i) * 2;
    return [points[p], points[p + 1], i / columns, j / rows];
  };
  for (const fringe of [false, true]) {
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < columns; i++) {
        triangle([at(i, j), at(i + 1, j), at(i + 1, j + 1)], fringe);
        triangle([at(i, j), at(i + 1, j + 1), at(i, j + 1)], fringe);
      }
    }
  }
  return new Float32Array(out);
}
