import { describe, expect, it } from 'vitest';

import {
  type ColorMesh,
  fillMeshFloats,
  flatColorMesh,
  meshTriangles,
} from '../../src/core/paint/gradient-mesh';
import { meshFillInputs } from '../../src/render/gpu/paint/mesh-fill';

/*
 * The GPU fills a gradient mesh from each pixel's tile of triangles
 * (`render/gpu/paint/mesh-fill.ts`): MESH_FILL (the last triangle that covers
 * the pixel, by the same weights) then MESH_EDGE (a pixel past the edge
 * takes its first covered neighbour). The two shaders, here from what the
 * pass is given (`meshFillInputs`), fill what `fillMeshFloats` fills.
 */

type Inputs = NonNullable<ReturnType<typeof meshFillInputs>>;

/** MESH_FILL at (x, y): straight RGBA, alpha −1 where nothing covers it. */
function fillAt({ values, table }: Inputs, x: number, y: number): number[] {
  const t =
    Math.floor(y / values.tile) * values.columns + Math.floor(x / values.tile);
  const px = x + 0.5;
  const py = y + 0.5;
  const corner = (v: number) => [
    table[values.positions + v * 2],
    table[values.positions + v * 2 + 1],
  ];
  const paint = (v: number) =>
    [0, 1, 2, 3].map((k) => table[values.colors + v * 4 + k]);
  for (let k = table[t + 1]; k > table[t]; k--) {
    const at = values.indices + table[values.list + k - 1] * 3;
    const [ia, ib, ic] = [table[at], table[at + 1], table[at + 2]];
    const [ax, ay] = corner(ia);
    const [bx, by] = corner(ib);
    const [cx, cy] = corner(ic);
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const wa = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
    const wb = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
    const wc = 1 - wa - wb;
    if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue;
    const [a, b, c] = [paint(ia), paint(ib), paint(ic)];
    const mixed = [0, 1, 2, 3].map((n) => a[n] * wa + b[n] * wb + c[n] * wc);
    const alpha = mixed[3];
    return alpha > 0
      ? [mixed[0] / alpha, mixed[1] / alpha, mixed[2] / alpha, alpha]
      : [0, 0, 0, alpha];
  }
  return [0, 0, 0, -1];
}

const AROUND = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [-1, -1],
  [1, 1],
  [-1, 1],
  [1, -1],
];

/** Both shaders over the box, into floats as `fillMeshFloats` gives them. */
function shaders(inputs: Inputs, width: number, height: number) {
  const covered: number[][] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) covered.push(fillAt(inputs, x, y));
  }
  const out = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let pixel = covered[y * width + x];
      if (pixel[3] <= -0.5) {
        pixel = [0, 0, 0, 0];
        for (const [dx, dy] of AROUND) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const next = covered[ny * width + nx];
          if (next[3] > -0.5) {
            pixel = next;
            break;
          }
        }
      }
      out.set(pixel, (y * width + x) * 4);
    }
  }
  return out;
}

function meshes(): [string, ColorMesh, number, number][] {
  const highlight = flatColorMesh(3, 3, '#1d4ed8');
  highlight.colors[4] = '#93c5fd';
  const bent = flatColorMesh(5, 4, '#ff0000');
  bent.points = bent.points.map((v, i) => v + Math.sin(i * 1.7) * 0.3 - 0.1);
  bent.colors = bent.colors.map(
    (_, i) =>
      `#${(((i + 1) * 2654435761) >>> 8).toString(16).padStart(6, '0').slice(0, 6)}`,
  );
  bent.opacity = bent.colors.map((_, i) => (i * 37) % 101);
  // Points moved past each other: the mesh folds over itself, and past the box.
  const folded = flatColorMesh(2, 4, '#00ff80');
  folded.colors[3] = '#ff00ff';
  folded.colors[6] = '#0000ff';
  folded.points[5] = 0.9;
  folded.points[2] = 1.4;
  folded.points[13] = 0.2;
  return [
    ['a highlight', highlight, 97, 61],
    ['a bent, see-through mesh', bent, 120, 90],
    ['a folded mesh past its box', folded, 70, 110],
  ];
}

describe('the mesh fill pass', () => {
  for (const [name, mesh, width, height] of meshes()) {
    it(`fills ${name} as fillMeshFloats does`, () => {
      const triangles = meshTriangles(mesh, width, height);
      const inputs = meshFillInputs(triangles, width, height);
      if (!inputs) throw new Error('The pass refused the mesh.');
      const made = shaders(inputs, width, height);
      const expected = fillMeshFloats(triangles, width, height);
      expect(made.some((v) => v > 0)).toBe(true);
      expect(made).toEqual(expected);
    });
  }

  it('lists each tile its triangles in order, once', () => {
    const [, mesh, width, height] = meshes()[1];
    const triangles = meshTriangles(mesh, width, height);
    const inputs = meshFillInputs(triangles, width, height);
    if (!inputs) throw new Error('The pass refused the mesh.');
    const { values, table } = inputs;
    const tiles = values.columns * Math.ceil(height / values.tile);
    expect(values.list).toBe(tiles + 1);
    expect(table[0]).toBe(0);
    for (let t = 0; t < tiles; t++) {
      for (let k = table[t] + 1; k < table[t + 1]; k++) {
        expect(table[values.list + k]).toBeGreaterThan(
          table[values.list + k - 1],
        );
      }
    }
    expect(values.positions).toBe(values.list + table[tiles]);
    expect(table.length).toBe(values.indices + triangles.indices.length);
  });
});
