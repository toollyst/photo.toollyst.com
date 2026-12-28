import {
  bodyAt,
  FACE_RUNTIME_URLS,
  keptItem,
  type StandInFace,
  standInRuntime,
} from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  call,
  type Exported,
  exported,
  keepModels,
  openImage,
  start,
} from './agent';
import { rgbPng } from './noise';

/*
 * Someone reshaped before a wall of straight lines: they alone move. Past
 * them every pixel is as it was, and where they got narrower the lines go
 * on. The models are stand-ins that find someone where they are drawn.
 */

const SIDE = 1000;
const FACE: StandInFace = { x: 0.5, y: 0.42, size: 0.3 };

/** What is at a place (0–1), as the stand-in's people are: 0 no one. */
function partAt(px: number, py: number): number {
  const a = FACE.size / 2;
  const [dx, dy] = [px - FACE.x, py - FACE.y];
  if ((dx / a) ** 2 + (dy / (a * 1.3)) ** 2 <= 1) return 3;
  if (dy < 0 && (dx / (a * 1.2)) ** 2 + (dy / (a * 1.5)) ** 2 <= 1) return 1;
  if (Math.abs(dx) <= a * 0.4 && dy > 0 && dy <= a * 1.6) return 2;
  if (Math.abs(dx) <= a * 1.6 && dy > a * 1.6) return 4;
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
const wall = (x: number, y: number) => {
  const n = Math.round(150 + 60 * Math.sin(((y + x / 5) / 25) * 2 * Math.PI));
  return [n - 40, n - 10, n + 20];
};

/** Someone before the wall, their edge as soft as a camera has it; and how much of each pixel they are. */
function someone() {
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
async function pixelsOf(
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

async function startWithPeople(page: Page) {
  await page.context().route(FACE_RUNTIME_URLS, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: standInRuntime([FACE], 0, [bodyAt(0.5, 0.2, 0.75)]),
    }),
  );
  await keepModels(page, [
    ...keptItem('people'),
    ...keptItem('bodies'),
    ...keptItem('faces'),
  ]);
  await start(page);
}

/** How far past them a pixel is as it was, in px: their edge is found over two of the 4 px cells they are told on, each side. */
const PAST = 16;

/** Which pixels are farther than `PAST` from anyone. */
function pastThem(theirs: Uint8Array) {
  const near = new Uint8Array(theirs.length);
  // Along the rows, then down the columns: a square round each.
  const spread = (from: Uint8Array, to: Uint8Array, step: number) => {
    for (let i = 0; i < from.length; i++) {
      if (!from[i]) continue;
      for (let k = -PAST; k <= PAST; k++) {
        const at = i + k * step;
        const isIn =
          step === 1
            ? Math.floor(at / SIDE) === Math.floor(i / SIDE)
            : at >= 0 && at < to.length;
        if (isIn) to[at] = 1;
      }
    }
  };
  const across = new Uint8Array(theirs.length);
  spread(theirs, across, 1);
  spread(across, near, SIDE);
  return near.map((each) => 1 - each);
}

const differs = (a: Buffer, b: Buffer, i: number) =>
  Math.max(...[0, 1, 2].map((c) => Math.abs(a[i * 4 + c] - b[i * 4 + c])));

test('a face made slimmer leaves the wall behind it, and its lines go on where the face was', async ({
  page,
}) => {
  await startWithPeople(page);
  const { file, theirs } = someone();
  await openImage(page, file);
  const before = await pixelsOf(page, await exported(page));
  const made = await call(page, 'reshape_face', {
    photoId: null,
    face: 1,
    set: { width: -40, jawline: -40, head: -40 },
  });
  expect(made).toMatchObject({ changed: true });
  // They were told apart: nothing to say about the background.
  expect(String(made.note ?? '')).not.toContain('told apart');
  const after = await pixelsOf(page, await exported(page));
  const past = pastThem(theirs);
  let changed = 0;
  const off: number[] = [];
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      const i = y * SIDE + x;
      if (past[i]) {
        if (differs(before, after, i)) changed++;
        continue;
      }
      // Where they were for sure, over their clothes, and the wall is now.
      if (theirs[i] < 16 || y > 0.65 * SIDE) continue;
      const is = [after[i * 4], after[i * 4 + 1], after[i * 4 + 2]];
      const [r, , b] = is;
      if (Math.abs(b - r - 60) > 8) continue;
      off.push(Math.abs(r - wall(x, y)[0]));
    }
  }
  expect(changed).toBe(0);
  expect(off.length).toBeGreaterThan(5000);
  off.sort((a, b) => a - b);
  // The bars change 15 a pixel at the most: they are where they would be.
  expect(off[Math.floor(off.length * 0.98)]).toBeLessThan(15);
});

test('a slimmer waist leaves the wall too; longer legs alone stretch it', async ({
  page,
}) => {
  await startWithPeople(page);
  const { file, theirs } = someone();
  await openImage(page, file);
  const before = await pixelsOf(page, await exported(page));
  await call(page, 'reshape_body', {
    photoId: null,
    body: 1,
    set: { waist: -40, hips: -40, thighs: -40 },
  });
  const after = await pixelsOf(page, await exported(page));
  const past = pastThem(theirs);
  let changed = 0;
  let theirsMoved = 0;
  for (let i = 0; i < past.length; i++) {
    if (!differs(before, after, i)) continue;
    if (past[i]) changed++;
    else theirsMoved++;
  }
  expect(changed).toBe(0);
  expect(theirsMoved).toBeGreaterThan(1000);
});

test('what is behind bends with them where that is asked for', async ({
  page,
}) => {
  await startWithPeople(page);
  const { file, theirs } = someone();
  await openImage(page, file);
  const before = await pixelsOf(page, await exported(page));
  const made = await call(page, 'reshape_face', {
    photoId: null,
    face: 1,
    set: { chin: 60, background: false },
  });
  expect(made.settings).toMatchObject({ chin: 60, background: false });
  const after = await pixelsOf(page, await exported(page));
  const past = pastThem(theirs);
  let changed = 0;
  for (let i = 0; i < past.length; i++) {
    if (past[i] && differs(before, after, i)) changed++;
  }
  expect(changed).toBeGreaterThan(500);
});
