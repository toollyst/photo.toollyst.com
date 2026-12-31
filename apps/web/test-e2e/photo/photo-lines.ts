import { KOREAN_LETTERS, keptItem } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { keepModels, start } from '../engine/agent';
import {
  openWithPicker,
  pixelPng,
  settle,
  standInOutlineFont,
} from '../fixtures';

/*
 * A photo of a wall with lines of text on it (docs/build/items/A-12.md),
 * its letters those of the font made in code: each a box. Every family of
 * Google's is that font here, and the text models are stood in for: one
 * says where the lines are, as long as there is ink there, the other what
 * they say, one after another.
 */

export const SIZE = [900, 600] as const;

export type SignLine = {
  text: string;
  /** Where its baseline starts, how big its letters are, and their color. */
  x: number;
  y: number;
  size: number;
  color: readonly [number, number, number];
};

export const LINES: readonly SignLine[] = [
  { text: 'OPEN DAILY', x: 150, y: 170, size: 90, color: [180, 30, 40] },
  { text: '10AM TO 9PM', x: 180, y: 300, size: 60, color: [30, 40, 90] },
  { text: 'COME IN', x: 300, y: 460, size: 80, color: [30, 40, 90] },
];

/** The font's own: a letter is a box in its advance, a space is narrower. */
const [ADVANCE, SPACE] = [0.6, 0.25];
const [LEFT, RIGHT, TALL] = [0.08, 0.52, 0.7];

/** Whether a place is in a letter of a line. */
function inLine({ text, x, y, size }: SignLine, px: number, py: number) {
  if (py >= y || py < y - TALL * size) return false;
  let at = x;
  for (const letter of text) {
    const next = at + (letter === ' ' ? SPACE : ADVANCE) * size;
    if (px < next) {
      const along = (px - at) / size;
      return letter !== ' ' && along >= LEFT && along < RIGHT;
    }
    at = next;
  }
  return false;
}

/** The box of a line's ink: its middle and its size. */
export function inkOf({ text, x, y, size }: SignLine) {
  const last = text.length - 1;
  const before = [...text]
    .slice(0, last)
    .reduce((sum, each) => sum + (each === ' ' ? SPACE : ADVANCE), 0);
  const [left, right] = [x + LEFT * size, x + (before + RIGHT) * size];
  return {
    x: (left + right) / 2,
    y: y - (TALL * size) / 2,
    width: right - left,
    height: TALL * size,
  };
}

/** The wall: even, a little lighter to the right. */
export const wallAt = (x: number): [number, number, number] => [
  Math.round(206 + (x / SIZE[0]) * 16),
  Math.round(212 + (x / SIZE[0]) * 14),
  Math.round(214 + (x / SIZE[0]) * 12),
];

const signAt = (lines: readonly SignLine[]) => (x: number, y: number) => {
  const line = lines.find((each) => inLine(each, x + 0.5, y + 0.5));
  return line ? ([...line.color] as [number, number, number]) : wallAt(x);
};

const runtime = (lines: readonly SignLine[]) => {
  const said = lines.map((line) => ({
    box: inkOf(line),
    letters: [...line.text].map((each) => KOREAN_LETTERS.indexOf(each) + 1),
  }));
  return `
export const env = { wasm: {} };
export class Tensor {
  constructor(type, data, dims) { Object.assign(this, { type, data, dims }); }
}
const LINES = ${JSON.stringify(said)};
const [WIDTH, HEIGHT] = ${JSON.stringify(SIZE)};
const LETTERS = ${KOREAN_LETTERS.length + 1};
let here = [];
let next = 0;
const find = ({ x }) => {
  const [, , h, w] = x.dims;
  const data = new Float32Array(w * h);
  here = LINES.filter(({ box }) => {
    const [kx, ky] = [w / WIDTH, h / HEIGHT];
    const range = (at, size, k) => [Math.round((at - size / 2) * k), Math.round((at + size / 2) * k)];
    const [left, right] = range(box.x, box.width, kx);
    const [top, bottom] = range(box.y, box.height, ky);
    // The wall is lighter than any letter on it.
    let ink = 0;
    for (let y = top; y < bottom; y++)
      for (let i = left; i < right; i++) if (x.data[h * w + y * w + i] < 0.5) ink++;
    if (ink < ((right - left) * (bottom - top)) / 5) return false;
    // A line's middle alone: what it is grown by gives its box.
    const rim = 0.27 * (bottom - top);
    for (let y = Math.round(top + rim); y < bottom - rim; y++)
      data.fill(0.9, y * w + Math.round(left + rim), y * w + Math.round(right - rim));
    return true;
  });
  next = 0;
  return { sure: { data, dims: [1, 1, h, w] } };
};
const read = () => {
  const { letters } = here[next++ % here.length];
  const steps = letters.length * 2;
  const data = new Float32Array(steps * LETTERS);
  letters.forEach((letter, i) => {
    data[i * 2 * LETTERS + letter] = 0.95;
    data[(i * 2 + 1) * LETTERS] = 1;
  });
  return { said: { data, dims: [1, steps, LETTERS] } };
};
const MODELS = {
  'pp-ocr-v6-small-v5-korean-1#0': { inputNames: ['x'], outputNames: ['sure'], run: find },
  'pp-ocr-v6-small-v5-korean-1#1': { inputNames: ['x'], outputNames: ['said'], run: read },
};
export const InferenceSession = {
  async create(model) {
    const id = new TextDecoder().decode(model.subarray(0, 64)).replace(/\\0[\\s\\S]*$/, '');
    if (!MODELS[id]) throw new Error('no model ' + id);
    return { ...MODELS[id], run: async (feeds) => MODELS[id].run(feeds) };
  },
};`;
};

const free = { 'Access-Control-Allow-Origin': '*' };

/** Opens the app where the text of that photo can be read, and the photo. */
export async function openSign(
  page: Page,
  {
    path = '/',
    lines = LINES,
    kept = true,
  }: { path?: string; lines?: readonly SignLine[]; kept?: boolean } = {},
) {
  const context = page.context();
  await context.route(
    'https://cdn.jsdelivr.net/npm/onnxruntime-web@*/**',
    (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        headers: free,
        body: runtime(lines),
      }),
  );
  await context.route('https://fonts.gstatic.com/stub/**', (route) =>
    route.fulfill({
      contentType: 'font/ttf',
      headers: free,
      body: standInOutlineFont(),
    }),
  );
  if (kept) await keepModels(page, keptItem('words'));
  await start(page, path);
  await openWithPicker(page, [
    {
      name: 'sign.png',
      mimeType: 'image/png',
      buffer: pixelPng(SIZE[0], SIZE[1], signAt(lines)),
    },
  ]);
  await settle(page);
}

export const boxesOn = (page: Page) => page.locator('[data-photo-line]');
