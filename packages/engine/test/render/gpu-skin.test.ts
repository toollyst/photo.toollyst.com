import { describe, expect, it } from 'vitest';

import { skinApplyInputs, skinGridTable } from '../../src/render/gpu/skin';
import type { LevelPixels } from '../../src/retouch/pixels';
import {
  KEPT,
  type SkinArea,
  skinChanges,
  smoothSkin,
} from '../../src/retouch/skin';

/*
 * The GPU smooths skin in three steps (`render/gpu/skin.ts`): the box
 * averaged onto the grid (SKIN_GRID), the grid evened on the CPU
 * (`skinChanges`), each pixel of the box given its cells' change
 * (SKIN_APPLY). The two shaders, here from what their passes are given
 * (`skinGridTable`, `skinApplyInputs`; the grid's sums in f32 as the GPU
 * adds), make what `smoothSkin` makes on levels, and leave the rest.
 */

const f = Math.fround;
const WIDTH = 300;
const HEIGHT = 260;

/** Unit floats (the GPU's picture): skin with pores and a blotch, straight alpha. */
function unitPicture(): Float32Array {
  const data = new Float32Array(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const i = (y * WIDTH + x) * 4;
      const d2 = (x - 130) ** 2 + (y - 120) ** 2;
      const blotch = 30 * Math.exp(-d2 / 50);
      const pore = (x * 7 + y * 13) % 5 === 0 ? 9 : -2;
      data[i] = (190 + blotch + pore) / 255;
      data[i + 1] = (140 + pore) / 255;
      data[i + 2] = (120 + pore + (x % 3)) / 255;
      data[i + 3] = 0.5 + (x % 2) / 2;
    }
  }
  return data;
}

/** Skin in a box not at the corner, on a grid of uneven cells. */
function area(): SkinArea {
  const box = { x: 23, y: 31, width: 200, height: 181 };
  const grid = { width: 87, height: 78 };
  const mask = new Float32Array(grid.width * grid.height);
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const r = Math.hypot(x + 0.5 - 45, y + 0.5 - 38);
      mask[y * grid.width + x] = Math.min(1, Math.max(0, (30 - r) / 6));
    }
  }
  return { box, grid, mask, size: 100 };
}

/** SKIN_GRID: each cell's mean, in levels, summed in f32. */
function gridMirror(unit: Float32Array, skin: SkinArea): Float32Array[] {
  const { box, grid } = skin;
  const table = skinGridTable(skin);
  const rows = grid.width + 1;
  const planes = [0, 1, 2].map(
    () => new Float32Array(grid.width * grid.height),
  );
  for (let j = 0; j < grid.height; j++) {
    for (let i = 0; i < grid.width; i++) {
      const sum = [0, 0, 0];
      const [x0, x1] = [table[i], table[i + 1]];
      const [y0, y1] = [table[rows + j], table[rows + j + 1]];
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const at = ((box.y + y) * WIDTH + box.x + x) * 4;
          for (let c = 0; c < 3; c++)
            sum[c] = f(sum[c] + f(unit[at + c] * 255));
        }
      }
      const n = Math.max(1, (x1 - x0) * (y1 - y0));
      for (let c = 0; c < 3; c++) planes[c][j * grid.width + i] = f(sum[c] / n);
    }
  }
  return planes;
}

/** SKIN_APPLY over the whole picture. */
function applyMirror(
  unit: Float32Array,
  { values, table }: ReturnType<typeof skinApplyInputs>,
): Float32Array {
  const out = unit.slice();
  const { bx, by, bw, bh, gw } = values;
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const cols = values.cols + x;
      const rows = values.rows + y;
      const u = table[cols + 2 * bw];
      const v = table[rows + 2 * bh];
      const top = table[rows] * gw;
      const bottom = table[rows + bh] * gw;
      const a = (top + table[cols]) * KEPT;
      const b = (top + table[cols + bw]) * KEPT;
      const c = (bottom + table[cols]) * KEPT;
      const d = (bottom + table[cols + bw]) * KEPT;
      if (!table[a] && !table[b] && !table[c] && !table[d]) continue;
      const w = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v];
      const mix = (k: number) =>
        table[a + k] * w[0] +
        table[b + k] * w[1] +
        table[c + k] * w[2] +
        table[d + k] * w[3];
      const m = mix(0);
      const at = ((by + y) * WIDTH + bx + x) * 4;
      for (let k = 1; k < 4; k++) {
        const value = unit[at + k - 1] * 255;
        out[at + k - 1] =
          (value + m * (mix(k) + values.lose * (value - mix(k + 3)))) / 255;
      }
    }
  }
  return out;
}

describe("the GPU's skin smoothing", () => {
  it('starts each cell where smoothSkin sums it', () => {
    const skin = area();
    const table = skinGridTable(skin);
    const { box, grid } = skin;
    expect(table.length).toBe(grid.width + grid.height + 2);
    expect(table[0]).toBe(0);
    expect(table[grid.width]).toBe(box.width);
    expect(table[grid.width + 1]).toBe(0);
    expect(table[grid.width + 1 + grid.height]).toBe(box.height);
    for (let i = 0; i < grid.width; i++) {
      for (let x = table[i]; x < table[i + 1]; x++) {
        expect(Math.floor((x * grid.width) / box.width)).toBe(i);
      }
    }
  });

  for (const texture of [1, 0.4, 0]) {
    it(`makes what smoothSkin makes on levels (texture ${texture})`, () => {
      const skin = area();
      const unit = unitPicture();
      const smooth = 0.8;
      const levels: LevelPixels = {
        width: WIDTH,
        height: HEIGHT,
        data: unit.map((v) => v * 255),
      };
      smoothSkin(levels, skin, { smooth, texture });
      const kept = skinChanges(gridMirror(unit, skin), skin, smooth);
      const made = applyMirror(unit, skinApplyInputs(skin, kept, texture));
      let most = 0;
      let changed = 0;
      for (let i = 0; i < made.length; i++) {
        most = Math.max(most, Math.abs(made[i] * 255 - levels.data[i]));
        if (made[i] !== unit[i]) changed++;
        const p = i / 4;
        const x = Math.floor(p) % WIDTH;
        const y = Math.floor(p / WIDTH);
        const inBox =
          x >= skin.box.x &&
          y >= skin.box.y &&
          x < skin.box.x + skin.box.width &&
          y < skin.box.y + skin.box.height;
        if (!inBox || i % 4 === 3) expect(made[i]).toBe(unit[i]);
      }
      expect(changed).toBeGreaterThan(10_000);
      expect(most).toBeLessThan(1e-3);
    });
  }
});
