import type { StandInFace } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { exported } from '../engine/agent';
import { expect, pixelPng, type TestFile } from '../fixtures';
import { lensExif, withExif } from '../text/sheet-photo';

/*
 * A group before a wall of boards as a wide lens takes it
 * (docs/build/items/N-13.md): heads are balls, each in a color of its own,
 * so how stretched one is drawn can be measured, and the wall's lines are
 * straight.
 */

/** Metres across, up from the lens's axis, and away. */
type Head = readonly [x: number, y: number, z: number];

const HEAD = 0.13;
const WALL = 3.4;
const COLORS = [
  [210, 60, 50],
  [240, 190, 40],
  [50, 160, 90],
  [40, 110, 210],
  [170, 70, 190],
] as const;

/** Five in a row, the ends as far out as the lens sees. */
const ROW: Head[] = [-1.62, -0.8, 0, 0.8, 1.62].map((x) => [x, 0.25, 2]);
/** One in a corner. */
const CORNER: Head[] = [
  [1.62, 0.95, 2],
  [0, 0, 2],
];
/** One alone in the middle. */
const ALONE: Head[] = [[0, 0.1, 1.6]];

export const GROUPS = { row: ROW, corner: CORNER, alone: ALONE };

export function groupPhoto({
  heads = ROW,
  width = 900,
  height = 600,
  focal = 18,
  says = true,
  name = 'team.png',
}: {
  heads?: readonly Head[];
  width?: number;
  height?: number;
  /** 35 mm equivalent, and whether the file says it. */
  focal?: number;
  says?: boolean;
  name?: string;
} = {}): { file: TestFile; faces: StandInFace[] } {
  const f = (focal / Math.hypot(36, 24)) * Math.hypot(width, height);
  const png = pixelPng(width, height, (px, py) => {
    const ray = [(px + 0.5 - width / 2) / f, (height / 2 - py - 0.5) / f, 1];
    const long = Math.hypot(...ray);
    for (const [i, head] of heads.entries()) {
      const along = (ray[0] * head[0] + ray[1] * head[1] + head[2]) / long;
      const off = head[0] ** 2 + head[1] ** 2 + head[2] ** 2 - along ** 2;
      if (off < HEAD ** 2) {
        const [r, g, b] = COLORS[i % COLORS.length];
        return [r, g, b];
      }
    }
    // Boards upright and level, 40 cm apart, their gaps 3 cm.
    const gap = (at: number) => Math.abs(at - Math.round(at / 0.4) * 0.4);
    return Math.min(gap(ray[0] * WALL + 0.2), gap(ray[1] * WALL + 0.2)) < 0.015
      ? [70, 66, 60]
      : [226, 220, 208];
  });
  return {
    file: {
      name,
      mimeType: 'image/png',
      buffer: says ? withExif(png, lensExif(focal)) : png,
    },
    faces: heads.map(([x, y, z]) => ({
      x: 0.5 + ((x / z) * f) / width,
      y: 0.5 - ((y / z) * f) / height,
      size: (2 * HEAD * f) / z / width,
    })),
  };
}

/** The finished photo's colors at `across` × `down` places of it, read at once. */
async function gridOf(
  page: Page,
  across: number,
  down: number,
): Promise<number[][]> {
  const { base64, mimeType } = await exported(page);
  return page.evaluate(
    async ({ data, type, across, down }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type }));
      const { width, height } = bitmap;
      const context = new OffscreenCanvas(width, height).getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(bitmap, 0, 0);
      const all = context.getImageData(0, 0, width, height).data;
      return Array.from({ length: across * down }, (_, i) => {
        const x = Math.floor((((i % across) + 0.5) / across) * width);
        const y = Math.floor(((Math.floor(i / across) + 0.5) / down) * height);
        const at = (y * width + x) * 4;
        return [all[at], all[at + 1], all[at + 2]];
      });
    },
    { data: base64, type: mimeType, across, down },
  );
}

export const GRID = { across: 450, down: 300 };

/** How stretched each head of the finished photo is: its longest way over its shortest. */
export async function measured(page: Page, heads: number, shape = 3 / 2) {
  const { across, down } = GRID;
  const colors = await gridOf(page, across, down);
  const stretch = COLORS.slice(0, heads).map((color) => {
    const own = colors.flatMap((at, i) =>
      color.every((value, k) => Math.abs(at[k] - value) < 30)
        ? [[((i % across) / across) * shape, Math.floor(i / across) / down]]
        : [],
    );
    const mean = [0, 1].map(
      (k) => own.reduce((sum, at) => sum + at[k], 0) / own.length,
    );
    const spread = (a: number, b: number) =>
      own.reduce((sum, at) => sum + (at[a] - mean[a]) * (at[b] - mean[b]), 0) /
      own.length;
    const [xx, yy, xy] = [spread(0, 0), spread(1, 1), spread(0, 1)];
    const apart = Math.hypot(xx - yy, 2 * xy);
    return Math.sqrt((xx + yy + apart) / (xx + yy - apart));
  });
  return { stretch, colors };
}

/** How far the wall's upright gaps are, along the photo's height, from where they are at its top, in shares of its height. */
export async function uprightsStray(page: Page, shape = 3 / 2) {
  const [across, down] = [900, 60];
  const colors = await gridOf(page, across, down);
  /** The middles of the dark runs of a row of places. */
  const gapsIn = (row: number) => {
    const found: number[] = [];
    let from = -1;
    for (let i = 0; i <= across; i++) {
      const dark =
        i < across && colors[row * across + i].every((value) => value < 130);
      if (dark && from < 0) from = i;
      if (!dark && from >= 0) {
        // One the photo ends in is no gap's middle; a level one is all dark.
        if (i - from < 40 && from > 0 && i < across) found.push((from + i) / 2);
        from = -1;
      }
    }
    return found;
  };
  // Clear of the heads and of the level gaps.
  const rows = [...Array(down).keys()].map(gapsIn);
  const most = Math.max(...rows.map(({ length }) => length));
  const [top, ...others] = rows.filter(({ length }) => length === most);
  expect(others.length).toBeGreaterThan(5);
  return Math.max(
    ...others.flatMap((row) =>
      top.map((at, i) => (Math.abs(row[i] - at) / across) * shape),
    ),
  );
}
