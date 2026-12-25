import { pixelPng, type TestFile } from '@photo/test-assets';
import type { Page } from '@playwright/test';

import { decode, exported } from './engine/agent';

/*
 * A building as a camera held up sees it, its walls leaning in, and the sea
 * through a fisheye lens (docs/build/items/S-15.md): drawn from where
 * everything stands, so how straight a photo comes out can be measured.
 */

type RGB = [number, number, number];

/** The two walls measured: the only red, and the only blue, in the photo. */
const WALLS: Record<'left' | 'right', RGB> = {
  left: [210, 30, 30],
  right: [30, 40, 210],
};

type Building = {
  width?: number;
  height?: number;
  /** How far up the camera looks, and how far it is rolled, in degrees. */
  lean?: number;
  roll?: number;
  /** Taken with the camera on its side: turned right 90°, it stands. */
  sideways?: boolean;
  /** How much farther out its lens put a place `r` half diagonals from the middle. */
  lens?: (r: number) => number;
  name?: string;
};

/**
 * A front with posts all along it, looked up at: the wall on the left ends
 * in red, the one on the right in blue.
 */
export function buildingPhoto({
  width = 1200,
  height = 900,
  lean = 14,
  roll = 2,
  sideways = false,
  lens = () => 1,
  name = 'building.png',
}: Building = {}): TestFile {
  const f = width * 0.8;
  const [a, r] = [(lean * Math.PI) / 180, (roll * Math.PI) / 180];
  const half = Math.hypot(width, height) / 2;
  const taken: [number, number] = sideways ? [height, width] : [width, height];
  const buffer = pixelPng(...taken, (px, py) => {
    // From the middle of it as it stands, freed of what the lens did.
    const [sx, sy] = sideways ? [width - 1 - py, px] : [px, py];
    const [bentX, bentY] = [sx + 0.5 - width / 2, sy + 0.5 - height / 2];
    const far = Math.hypot(bentX, bentY) / half;
    let straight = far;
    for (let i = 0; i < 12; i++) straight = far / lens(straight);
    const by = far ? straight / far : 1;
    const [u, v] = [bentX * by, bentY * by];
    // The camera's roll, then its tilt.
    const x = u * Math.cos(r) + v * Math.sin(r);
    const y = -u * Math.sin(r) + v * Math.cos(r);
    const up = -y * Math.cos(a) + f * Math.sin(a);
    const ahead = y * Math.sin(a) + f * Math.cos(a);
    // On the front, ten away.
    const across = (x / ahead) * 10;
    const high = (up / ahead) * 10;
    if (across < -4.6 || across > 4.6) return [150, 180, 220];
    if (across < -4.2) return WALLS.left;
    if (across > 4.2) return WALLS.right;
    const post = Math.abs(((across + 100.5) % 1) - 0.5) < 0.12;
    const floor = Math.abs(((high + 100) % 2) - 1) < 0.05;
    return post ? [240, 235, 225] : floor ? [120, 110, 100] : [96, 84, 76];
  });
  return { name, mimeType: 'image/png', buffer };
}

/** Where a wall's outer edge is on a row of the finished photo, 0–1 down it: 0–1 across, between pixels. */
async function edgesOn(
  page: Page,
  rows: readonly number[],
): Promise<{ size: [number, number]; edges: Record<string, number[]> }> {
  const file = await exported(page);
  const { width, height } = await decode(page, file);
  const points = rows.flatMap((row) =>
    Array.from({ length: width }, (_, x): [number, number] => [
      (x + 0.5) / width,
      row,
    ]),
  );
  const { pixels } = await decode(page, file, points);
  const edges: Record<string, number[]> = { left: [], right: [] };
  for (const [k] of rows.entries()) {
    const line = pixels.slice(k * width, (k + 1) * width);
    for (const side of ['left', 'right'] as const) {
      const wall = WALLS[side];
      const is = line.map((pixel) =>
        wall.every((c, i) => Math.abs(pixel[i] - c) < 40),
      );
      const at = side === 'left' ? is.indexOf(true) : is.lastIndexOf(true);
      if (at < 0) throw new Error(`no ${side} wall on row ${rows[k]}`);
      edges[side].push(side === 'left' ? at : at + 1);
    }
  }
  return { size: [width, height], edges };
}

/** How far each wall leans in the finished photo, in degrees. */
export async function leansOf(page: Page) {
  const rows = [0.2, 0.8];
  const { size, edges } = await edgesOn(page, rows);
  const lean = ([top, bottom]: number[]) =>
    (Math.atan2(bottom - top, (rows[1] - rows[0]) * size[1]) * 180) / Math.PI;
  return { left: lean(edges.left), right: lean(edges.right) };
}

/** How many of the finished photo's edge pixels are clear or part so. */
export async function clearEdges(page: Page): Promise<number> {
  const along = Array.from({ length: 101 }, (_, k) => k / 100);
  const { pixels } = await decode(page, await exported(page), [
    ...along.flatMap((t): [number, number][] => [
      [t, 0],
      [t, 0.9999],
      [0, t],
      [0.9999, t],
    ]),
  ]);
  return pixels.filter((pixel) => pixel[3] < 255).length;
}

/** The sea under the sky, its horizon straight and `up` degrees over the middle, as a fisheye of `focal` (35 mm equivalent) takes it. */
export function fisheyeSea({
  width = 1200,
  height = 800,
  focal = 15,
  up = 25,
  name = 'sea.png',
} = {}): { file: TestFile; horizon: (x: number) => number } {
  const radius = Math.hypot(width, height) / 2;
  const f = (focal / Math.hypot(18, 12)) * radius;
  const tilt = (up * Math.PI) / 180;
  /** How far over the horizon a pixel looks, more is up. */
  const over = (px: number, py: number) => {
    const [x, y] = [px - width / 2, py - height / 2];
    const r = Math.hypot(x, y) || 1e-9;
    const angle = r / f;
    const [dy, dz] = [(-Math.sin(angle) * y) / r, Math.cos(angle)];
    return dy * Math.cos(tilt) - dz * Math.sin(tilt);
  };
  const buffer = pixelPng(width, height, (x, y) =>
    over(x + 0.5, y + 0.5) > 0 ? [190, 215, 240] : [20, 60, 110],
  );
  return {
    file: { name, mimeType: 'image/png', buffer },
    /** How far down the photo the horizon is at a place across, 0–1. */
    horizon: (x) => {
      let [top, bottom] = [0, height / 2];
      for (let i = 0; i < 40; i++) {
        const mid = (top + bottom) / 2;
        if (over(x * width, mid) > 0) top = mid;
        else bottom = mid;
      }
      return top / height;
    },
  };
}
