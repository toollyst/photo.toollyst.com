import type { Page } from '@playwright/test';

import { onScreen, type XY } from '../area-draw';
import { call } from '../engine/agent';
import { expect, openWithPicker, settle, test } from '../fixtures';
import { at100 } from '../refined';
import {
  drawn,
  type RetouchTool,
  retouched,
  setLine,
  takeRetouch,
} from '../retouch';
import { idle } from './followed';

/*
 * How closely retouching follows a hand on photos of 24 and 45 MP
 * (docs/build/items/S-30.md): the window's own work for each move of a
 * stroke, how long from letting go until the spot is seen healed and until
 * the photo is drawn whole, as a first stroke and after 200, and where the
 * first of fifty copies from moved. Run by hand, alone on the machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/retouch --project=bench
 */

test.beforeEach(() => test.setTimeout(900_000));

const SIZES: Record<number, XY> = { 24: [6000, 4000], 45: [8256, 5504] };
const MOVES = 60;

/** Black dots all over a grained wall, `every` pixels apart. */
const EVERY = 400;

async function openWall(page: Page, [width, height]: XY) {
  await page.goto('/');
  const base64 = await page.evaluate(
    async ([width, height, every]) => {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      const light = context.createLinearGradient(0, 0, width, height);
      light.addColorStop(0, 'rgb(120 130 150)');
      light.addColorStop(1, 'rgb(190 180 160)');
      context.fillStyle = light;
      context.fillRect(0, 0, width, height);
      const grain = new OffscreenCanvas(256, 256);
      const dots = grain.getContext('2d') as OffscreenCanvasRenderingContext2D;
      const image = dots.createImageData(256, 256);
      let seed = 7;
      for (let i = 0; i < image.data.length; i += 4) {
        seed = (seed * 16807) % 2147483647;
        const value = (seed % 2) * 255;
        image.data.set([value, value, value, 12], i);
      }
      dots.putImageData(image, 0, 0);
      context.fillStyle = context.createPattern(
        grain,
        'repeat',
      ) as CanvasPattern;
      context.fillRect(0, 0, width, height);
      context.fillStyle = '#000';
      for (let y = every / 2; y < height; y += every) {
        for (let x = every / 2; x < width; x += every) {
          context.beginPath();
          context.arc(x, y, 14, 0, 7);
          context.fill();
        }
      }
      const blob = await canvas.convertToBlob({
        type: 'image/jpeg',
        quality: 0.9,
      });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 32768) {
        text += String.fromCharCode(...bytes.subarray(i, i + 32768));
      }
      return btoa(text);
    },
    [width, height, EVERY] as const,
  );
  await openWithPicker(page, [
    {
      name: 'wall.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from(base64, 'base64'),
    },
  ]);
  await idle(page, 120_000);
  await settle(page);
}

const middle = (values: number[]) =>
  [...values].sort((a, b) => a - b)[values.length >> 1] ?? Number.NaN;
const said = (values: number[]) =>
  `${Math.round(middle(values))} (${values.map((each) => Math.round(each)).join(' ')})`;

/** The window's own work so far, in ms. */
async function worker(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  return async () => {
    const { metrics } = await cdp.send('Performance.getMetrics');
    const of = (what: string) =>
      metrics.find((each) => each.name === what)?.value ?? 0;
    return (
      1000 *
      (of('ScriptDuration') + of('LayoutDuration') + of('RecalcStyleDuration'))
    );
  };
}

/** Drags from one place of the screen, a move at a time: what each move costs the window. */
async function moves(page: Page, from: XY, by: (i: number) => XY) {
  const worked = await worker(page);
  await page.mouse.move(...from);
  await page.mouse.down();
  const each: number[] = [];
  for (let i = 1; i <= MOVES; i++) {
    const [dx, dy] = by(i);
    const start = await worked();
    await page.mouse.move(from[0] + dx, from[1] + dy);
    await page.evaluate(
      () => new Promise((next) => requestAnimationFrame(() => next(null))),
    );
    each.push((await worked()) - start);
  }
  const sorted = [...each].sort((a, b) => a - b);
  return {
    half: sorted[MOVES / 2],
    most: sorted[Math.ceil(MOVES * 0.95) - 1],
  };
}

/** From `act` until what the stage shows at a point is no longer dark, in ms. */
async function untilHealed(page: Page, [x, y]: XY, act: () => Promise<void>) {
  await page.evaluate(
    ([x, y]) => {
      const host = window as unknown as { __healed: Promise<number> };
      const copy = new OffscreenCanvas(1, 1).getContext('2d', {
        willReadFrequently: true,
      }) as OffscreenCanvasRenderingContext2D;
      host.__healed = new Promise((found) => {
        let since = 0;
        window.addEventListener(
          'pointerup',
          () => {
            since = performance.now();
          },
          { once: true, capture: true },
        );
        const look = () => {
          copy.clearRect(0, 0, 1, 1);
          for (const each of document.querySelectorAll<HTMLCanvasElement>(
            '[data-stage] canvas',
          )) {
            if (!each.width) continue;
            const box = each.getBoundingClientRect();
            copy.globalAlpha = Number(getComputedStyle(each).opacity);
            copy.drawImage(
              each,
              ((x - box.left) * each.width) / box.width,
              ((y - box.top) * each.height) / box.height,
              1,
              1,
              0,
              0,
              1,
              1,
            );
          }
          const [r, g, b] = copy.getImageData(0, 0, 1, 1).data;
          // Neither the dot nor the tint over it.
          if (since && Math.min(r, g, b) > 100)
            found(performance.now() - since);
          else requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
    },
    [x, y] as const,
  );
  await act();
  const from = Date.now();
  const healed = await page.evaluate(
    () => (window as unknown as { __healed: Promise<number> }).__healed,
  );
  await drawn(page);
  return { healed, whole: Date.now() - from };
}

/** From `act`, that lets go, until what the stage shows at a point is what it is once the photo is drawn whole, in ms. */
async function untilRight(page: Page, [x, y]: XY, act: () => Promise<void>) {
  await page.evaluate(
    ([x, y]) => {
      const host = window as unknown as {
        __seen: [at: number, color: number[]][];
        __done: boolean;
      };
      Object.assign(host, { __seen: [], __done: false });
      const copy = new OffscreenCanvas(1, 1).getContext('2d', {
        willReadFrequently: true,
      }) as OffscreenCanvasRenderingContext2D;
      let since = 0;
      window.addEventListener(
        'pointerup',
        () => {
          since = performance.now();
        },
        { once: true, capture: true },
      );
      const look = () => {
        copy.clearRect(0, 0, 1, 1);
        for (const each of document.querySelectorAll<HTMLCanvasElement>(
          '[data-stage] canvas',
        )) {
          if (!each.width) continue;
          const box = each.getBoundingClientRect();
          copy.globalAlpha = Number(getComputedStyle(each).opacity);
          copy.drawImage(
            each,
            ((x - box.left) * each.width) / box.width,
            ((y - box.top) * each.height) / box.height,
            1,
            1,
            0,
            0,
            1,
            1,
          );
        }
        const color = [...copy.getImageData(0, 0, 1, 1).data.slice(0, 3)];
        if (since) host.__seen.push([performance.now() - since, color]);
        if (!host.__done) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    },
    [x, y] as const,
  );
  await act();
  const from = Date.now();
  await drawn(page);
  const whole = Date.now() - from;
  const seen = await page.evaluate(() => {
    const host = window as unknown as {
      __seen: [at: number, color: number[]][];
      __done: boolean;
    };
    host.__done = true;
    return host.__seen;
  });
  const [, last] = seen[seen.length - 1];
  const other = seen.findLastIndex(([, color]) =>
    color.some((n, i) => Math.abs(n - last[i]) > 6),
  );
  return { right: seen[other + 1][0], whole };
}

for (const megapixels of [24, 45]) {
  const size = SIZES[megapixels];
  const dot = (column: number, row: number): XY => [
    EVERY * (column + 0.5),
    EVERY * (row + 0.5),
  ];

  test(`a hand on ${megapixels} MP`, async ({ page }) => {
    await openWall(page, size);
    const px = (share: number) => Math.round((share / 100) * size[1]);
    for (const near of [false, true]) {
      if (near) await at100(page);
      const where = near ? '100 %' : 'whole';
      for (const tool of ['heal', 'clone', 'dodge'] as const) {
        await takeRetouch(page, tool as RetouchTool);
        await setLine(page, 'Brush size', near ? 60 : px(2));
        const from = await onScreen(page, size, [size[0] / 2, size[1] / 2]);
        if (tool === 'clone') {
          await page.keyboard.down('Alt');
          await page.mouse.click(from[0] - 80, from[1] - 60);
          await page.keyboard.up('Alt');
        }
        const { half, most } = await moves(page, from, (i) => [
          3 * i,
          30 * Math.sin(i / 8),
        ]);
        await page.mouse.up();
        await drawn(page);
        console.log(
          `S-30 ${megapixels} MP ${where} ${tool}: a move's work ${half.toFixed(1)}, 95% ${most.toFixed(1)} ms`,
        );
        expect.soft(most, `${where} ${tool}`).toBeLessThanOrEqual(16);
        await page.keyboard.press('ControlOrMeta+z');
        await drawn(page);
      }
    }
    await page.keyboard.press('ControlOrMeta+0');
    await settle(page);
    await takeRetouch(page, 'heal');
    /** Five spots pressed one by one, from the dot `at` on. */
    const five = async (share: number, row: number) => {
      await setLine(page, 'Brush size', px(share));
      const healed: number[] = [];
      const whole: number[] = [];
      for (let i = 0; i < 5; i++) {
        const at = await onScreen(page, size, dot(i * 2 + 1, row));
        const took = await untilHealed(page, at, () => page.mouse.click(...at));
        healed.push(took.healed);
        whole.push(took.whole);
      }
      return { healed, whole };
    };
    for (const [n, share] of [2, 5].entries()) {
      const { healed, whole } = await five(share, 1 + n * 2);
      console.log(
        `S-30 ${megapixels} MP heal ${share} %: seen healed ${said(healed)}, whole ${said(whole)} ms`,
      );
      expect.soft(middle(healed), `${share} %`).toBeLessThanOrEqual(1000);
      if (megapixels === 24 && share === 2) {
        expect.soft(middle(whole), 'whole').toBeLessThanOrEqual(1000);
      }
    }

    // Where the first of fifty copies from, moved.
    const [heal] = await retouched(page);
    const have = heal.strokes.length;
    const many = (count: number) =>
      call(page, 'retouch', {
        photoId: null,
        kind: 'spot',
        stepId: heal.id,
        strokes: Array.from({ length: count }, (_, i) => ({
          size: 1,
          points: [0.03 + ((i * 37) % 95) / 100, 0.62 + ((i * 17) % 35) / 100],
          from: null,
        })),
        box: null,
        by: null,
      });
    await many(50 - have);
    await drawn(page);
    const first = await onScreen(page, size, dot(1, 1));
    await page.mouse.click(...first);
    const mark = page.locator('[data-stroke-source]');
    await expect(mark).toBeVisible();
    const box = await mark.boundingBox();
    if (!box) throw new Error('no source');
    const { half, most } = await moves(
      page,
      [box.x + box.width / 2, box.y + box.height / 2],
      (i) => [i / 2, i / 4],
    );
    const { right, whole } = await untilRight(page, first, () =>
      page.mouse.up(),
    );
    console.log(
      `S-30 ${megapixels} MP the first of 50 moved: a move's work ${half.toFixed(1)}, 95% ${most.toFixed(1)} ms; its picture ${Math.round(right)}, whole ${whole} ms after`,
    );
    expect.soft(most, 'the source').toBeLessThanOrEqual(16);
    expect.soft(right, 'its picture').toBeLessThanOrEqual(1500);

    const since = Date.now();
    await many(150);
    await drawn(page);
    console.log(
      `S-30 ${megapixels} MP 150 spots an agent gives at once: ${Date.now() - since} ms`,
    );
    const after = await five(2, 5);
    console.log(
      `S-30 ${megapixels} MP heal 2 % after 200: seen healed ${said(after.healed)}, whole ${said(after.whole)} ms`,
    );
    expect.soft(middle(after.healed), 'after 200').toBeLessThanOrEqual(1000);
  });
}
