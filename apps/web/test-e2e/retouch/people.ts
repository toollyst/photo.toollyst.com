import {
  bodyAt,
  FACE_RUNTIME_URLS,
  keptItem,
  type StandInFace,
  standInRuntime,
} from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { type Exported, keepModels, modelsKept, start } from '../engine/agent';
import { rgbPng } from '../engine/models/noise';

/*
 * People before a wall of straight lines, drawn where the stand-in models
 * find them (`standInRuntime`), as soft at their edge as a camera has it.
 */

export const SIDE = 1000;
export const FACE: StandInFace = { x: 0.5, y: 0.42, size: 0.3 };

/** What is at a place (0–1), as the stand-in's people are: 0 no one. */
function partAt(faces: readonly StandInFace[], px: number, py: number): number {
  for (const { x, y, size } of faces) {
    const a = size / 2;
    const [dx, dy] = [px - x, py - y];
    if ((dx / a) ** 2 + (dy / (a * 1.3)) ** 2 <= 1) return 3;
    if (dy < 0 && (dx / (a * 1.2)) ** 2 + (dy / (a * 1.5)) ** 2 <= 1) return 1;
    if (Math.abs(dx) <= a * 0.4 && dy > 0 && dy <= a * 1.6) return 2;
    if (Math.abs(dx) <= a * 1.6 && dy > a * 1.6) return 4;
  }
  return 0;
}

const COLORS = [
  null,
  [58, 40, 32],
  [205, 160, 138],
  [226, 182, 158],
  [60, 78, 120],
];

/** The wall: soft bars, one every 25 px, falling a little to the right. */
export const wall = (x: number, y: number) => {
  const n = Math.round(150 + 60 * Math.sin(((y + x / 5) / 25) * 2 * Math.PI));
  return [n - 40, n - 10, n + 20];
};

/** Those people before the wall; and how much of each pixel they are, 0–16. */
export function someone(faces: readonly StandInFace[] = [FACE]) {
  const rows = Buffer.alloc(SIDE * (1 + 3 * SIDE));
  const theirs = new Uint8Array(SIDE * SIDE);
  const parts = 4;
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      const behind = wall(x, y);
      const sum = [0, 0, 0];
      let of = 0;
      for (let j = 0; j < parts; j++) {
        for (let i = 0; i < parts; i++) {
          const color =
            COLORS[
              partAt(
                faces,
                (x + (i + 0.5) / parts) / SIDE,
                (y + (j + 0.5) / parts) / SIDE,
              )
            ];
          if (color) of++;
          for (let c = 0; c < 3; c++) sum[c] += (color ?? behind)[c];
        }
      }
      const at = y * (1 + 3 * SIDE) + 1 + 3 * x;
      for (let c = 0; c < 3; c++) {
        rows[at + c] = Math.round(sum[c] / (parts * parts));
      }
      theirs[y * SIDE + x] = of;
    }
  }
  return { file: rgbPng('someone.png', SIDE, SIDE, rows), theirs };
}

/** A picture's bytes, RGBA. */
export async function pixelsOf(
  page: Page,
  { base64, mimeType }: Pick<Exported, 'base64' | 'mimeType'>,
) {
  const text = await page.evaluate(
    async ({ base64, mimeType }) => {
      const blob = await (
        await fetch(`data:${mimeType};base64,${base64}`)
      ).blob();
      const bitmap = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
      return new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.readAsDataURL(new Blob([data]));
      });
    },
    { base64, mimeType },
  );
  return Buffer.from(text.slice(text.indexOf(',') + 1), 'base64');
}

/** The app where the models find those people, and one body as tall as most of the photo; `items`: whose models are on the device. */
export async function startWithPeople(
  page: Page,
  faces: StandInFace[] = [FACE],
  items: readonly string[] = ['people', 'bodies', 'faces'],
  path = '/',
) {
  await page.context().route(FACE_RUNTIME_URLS, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: standInRuntime(faces, 0, [bodyAt(0.5, 0.2, 0.75)]),
    }),
  );
  if (items.length) await keepModels(page, items.flatMap(keptItem));
  await start(page, path);
  await modelsKept(page);
}
