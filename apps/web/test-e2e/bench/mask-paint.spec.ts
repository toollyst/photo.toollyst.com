import type { Page } from '@playwright/test';

import { onScreen, type XY } from '../area-draw';
import { idle } from '../area-work';
import { addLayer, call } from '../engine/agent';
import { openThings } from '../find';
import { expect, test, ui } from '../fixtures';
import {
  agentOnMask,
  brushSize,
  maskInHand,
  overThere,
  takeMask,
  undos,
} from '../mask';
import { selectArea } from '../selection';

/*
 * A layer's mask painted on a photo of 24 MP (docs/build/items/S-24.md):
 * whether the window is held while a stroke is painted on a mask of 1 or
 * 200 strokes, or of 17 parts; how long until the picture has it, until it
 * is undone; how close the layer's exposure follows a hand; that no mask is
 * drawn again for that; and the same on what a cutout by its model hides,
 * with how long what it cuts by takes to be kept. Run by hand, alone on the
 * machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/mask-paint --project=bench
 */

const SCALE = 10;
const SIZE: XY = [600 * SCALE, 400 * SCALE];
const ALL = ['cutout', 'sky', 'depth', 'objects', 'people', 'erase'];

test.beforeEach(() => test.setTimeout(600_000));

/** A stroke of a hand going round: 40 points. */
const stroke = (i: number) => ({
  size: 6,
  soft: 30,
  erase: i % 4 === 3,
  points: Array.from({ length: 40 }, (_, k) => {
    const turn = i * 0.7 + k / 12;
    return [
      0.5 + 0.4 * Math.cos(turn) * (0.3 + (i % 7) / 10),
      0.5 + 0.4 * Math.sin(turn * 1.3) * (0.3 + (i % 5) / 7),
    ];
  }).flat(),
});

const painted = (count: number) => ({
  parts: [
    {
      op: 'add',
      shape: {
        kind: 'paint',
        over: true,
        strokes: Array.from({ length: count }, (_, i) => stroke(i)),
      },
    },
  ],
  feather: 0,
  invert: false,
});

/** Sixteen parts of four kinds, and the brush over them. */
const seventeen = () => ({
  parts: [
    ...Array.from({ length: 16 }, (_, i) => {
      const rect = {
        x: 0.05 + (i % 8) * 0.11,
        y: 0.1 + (i % 3) * 0.25,
        width: 0.2,
        height: 0.3,
      };
      const shapes = [
        { kind: 'rect', rect },
        { kind: 'ellipse', rect },
        { kind: 'radial', rect, feather: 60 },
        { kind: 'linear', line: { x1: 0, y1: i / 20, x2: 0, y2: 1 } },
      ];
      return { op: i % 5 === 4 ? 'subtract' : 'add', shape: shapes[i % 4] };
    }),
    ...painted(1).parts,
  ],
  feather: 0,
  invert: false,
});

type Host = {
  __at: number[];
  __gaps: number[];
  __long: number[];
  __stop: boolean;
};

/** Notes each frame from now on: when the finished picture changes, how far apart the frames come, and every task of the window over 50 ms. */
const watch = (page: Page) =>
  page.evaluate(() => {
    const host = window as unknown as Host;
    Object.assign(host, { __at: [], __gaps: [], __long: [], __stop: false });
    const small = new OffscreenCanvas(48, 32).getContext('2d', {
      willReadFrequently: true,
    }) as OffscreenCanvasRenderingContext2D;
    const tasks = new PerformanceObserver((list) => {
      for (const { duration } of list.getEntries()) host.__long.push(duration);
    });
    tasks.observe({ type: 'longtask' });
    let last = '';
    let before = performance.now();
    const look = () => {
      const now = performance.now();
      host.__gaps.push(now - before);
      before = now;
      const stage = [
        ...document.querySelectorAll<HTMLCanvasElement>(
          '[data-stage] canvas[role="img"]',
        ),
      ].at(-1);
      if (stage?.width) {
        small.clearRect(0, 0, 48, 32);
        small.drawImage(stage, 0, 0, 48, 32);
        const seen = small.getImageData(0, 0, 48, 32).data.join();
        if (last && seen !== last) host.__at.push(now);
        last = seen;
      }
      if (host.__stop) tasks.disconnect();
      else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });

const seen = (page: Page) =>
  page.evaluate(() => {
    const host = window as unknown as Host;
    host.__stop = true;
    const { __at: at, __gaps: gaps, __long: long } = host;
    return { at, gaps: gaps.slice(1), long };
  });

/** From `act` until the first picture that isn't what there was, in ms. */
async function firstPicture(page: Page, act: () => Promise<void>) {
  await watch(page);
  await page.waitForTimeout(100);
  const from = await page.evaluate(() => performance.now());
  await act();
  await page.waitForFunction(
    (from) => (window as unknown as Host).__at.some((at) => at > from),
    from,
    { timeout: 120_000 },
  );
  const { at } = await seen(page);
  await idle(page, 120_000);
  return Math.round((at.find((each) => each > from) ?? from) - from);
}

const middle = (values: number[]) =>
  [...values].sort((a, b) => a - b)[values.length >> 1] ?? Number.NaN;
const said = (values: number[]) =>
  `${Math.round(middle(values))} (${values.map((each) => Math.round(each)).join(' ')})`;

/** Drags the exposure beside the mask's options, 60 moves of 16 ms: how far apart the pictures come. */
async function dragExposure(page: Page) {
  const thumb = ui(page)
    .column.getByRole('group', { name: 'Exposure', exact: true })
    .locator('[data-slot="slider-thumb"]');
  await thumb.scrollIntoViewIfNeeded();
  const box = await thumb.boundingBox();
  if (!box) throw new Error('no exposure');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await watch(page);
  for (let i = 1; i <= 90; i++) {
    await page.mouse.move(x + 30 * Math.sin(i / 12), y);
    await page.waitForTimeout(16);
  }
  const { at } = await seen(page);
  await page.mouse.up();
  await idle(page, 120_000);
  return middle(at.slice(1).map((time, i) => time - at[i]));
}

/** Paints a long stroke, takes it back, and drags the exposure where `drags`, three times over. */
async function paintOver(page: Page, drags: boolean) {
  const long: number[] = [];
  const gaps: number[] = [];
  const first: number[] = [];
  const undone: number[] = [];
  const follows: number[] = [];
  for (let round = 0; round < 3; round++) {
    const at = (i: number): XY => [
      SIZE[0] * (0.15 + 0.0075 * i),
      SIZE[1] * (0.35 + 0.2 * Math.sin(i / 9)),
    ];
    const way = await Promise.all(
      Array.from({ length: 90 }, (_, i) => onScreen(page, SIZE, at(i))),
    );
    await page.mouse.move(...way[0]);
    await page.mouse.down();
    await watch(page);
    for (const point of way) {
      await page.mouse.move(...point);
      await page.waitForTimeout(8);
    }
    const drawn = await seen(page);
    long.push(...drawn.long);
    gaps.push(Math.max(...drawn.gaps));
    first.push(await firstPicture(page, () => page.mouse.up()));
    undone.push(
      await firstPicture(page, () => page.keyboard.press('ControlOrMeta+z')),
    );
    if (!drags) continue;
    follows.push(await dragExposure(page));
    await page.keyboard.press('ControlOrMeta+z');
    await idle(page, 120_000);
  }
  return { long, gaps, first, undone, follows };
}

for (const [name, area] of [
  ['1 stroke', painted(1)],
  ['200 strokes', painted(200)],
  ['17 parts', seventeen()],
] as const) {
  test(`painting on a mask of ${name}`, async ({ page }) => {
    await openThings(page, { items: ALL, scale: SCALE });
    await addLayer(page, 'layer:adjust', {
      exposure: -30,
      mask: 'area',
      maskSelection: area,
    });
    const from = Date.now();
    await idle(page, 300_000);
    const whole = Date.now() - from;
    await takeMask(page);
    await brushSize(page, 300);
    await idle(page, 120_000);
    const { long, gaps, first, undone, follows } = await paintOver(page, true);
    console.log(
      `S-24 mask of ${name}: tasks over 50 ms while painting ${long.length} (${long.map(Math.round).join(' ')}), longest frame ${said(gaps)}; let go to the first picture ${said(first)}, undone ${said(undone)}, exposure dragged, pictures apart ${said(follows)} ms; all of it drawn the first time in ${whole} ms`,
    );
    expect(long).toEqual([]);
  });
}

test('the background cut away by the model, painted on what it cuts, on the photo without it', async ({
  page,
}) => {
  await openThings(page, { items: ALL, scale: SCALE });
  const { stepId } = (await addLayer(page, 'layer:cutout')) as {
    stepId: string;
  };
  await call(page, 'select', { photoId: null, id: stepId, same: null });
  await idle(page, 120_000);
  const before = await undos(page);
  const spot = await onScreen(page, SIZE, [3000, 3600]);
  await page.mouse.move(...spot);
  const from = Date.now();
  await takeMask(page);
  await page.mouse.down();
  await page.mouse.move(spot[0] + 4, spot[1]);
  await page.mouse.up();
  await expect
    .poll(() => undos(page), { intervals: [20], timeout: 60_000 })
    .toBe(before + 1);
  const baked = Date.now() - from;
  await idle(page, 120_000);
  await overThere(page);
  await expect(page.locator('[data-mask-ground]')).toHaveCount(1);
  await brushSize(page, 300);
  await idle(page, 120_000);
  const { long, gaps, first, undone } = await paintOver(page, false);
  console.log(
    `S-24 a cutout by its model: taken in hand to its first stroke in the document ${baked} ms; on the photo without it: tasks over 50 ms while painting ${long.length} (${long.map(Math.round).join(' ')}), longest frame ${said(gaps)}; let go to the first picture ${said(first)}, undone ${said(undone)} ms; the photo under it drawn ${await page.locator('[data-mask-ground]').getAttribute('data-mask-ground')} time`,
  );
  expect(long).toEqual([]);
});

test('the exposure of a sky, painted and refined, dragged: no mask is drawn again', async ({
  page,
}) => {
  await openThings(page, { items: ALL, scale: SCALE });
  const { stepId } = (await addLayer(page, 'layer:adjust', {
    exposure: -30,
  })) as { stepId: string };
  await selectArea(page, { kind: 'sky', how: 'add', mask: stepId });
  await call(page, 'select', { photoId: null, id: stepId, same: null });
  await idle(page, 120_000);
  await takeMask(page);
  await brushSize(page, 300);
  await page.mouse.move(...(await onScreen(page, SIZE, [1000, 3000])));
  await page.mouse.down();
  await page.mouse.move(...(await onScreen(page, SIZE, [3000, 3200])), {
    steps: 20,
  });
  await page.mouse.up();
  await idle(page, 120_000);
  await agentOnMask(page, stepId, 'refine', { amount: 0.5 });
  await idle(page, 120_000);
  await expect(maskInHand(page)).toBeVisible();
  const drawn = async () => {
    const counts = await Promise.all(
      page
        .workers()
        .map((worker) =>
          worker.evaluate(
            () => performance.getEntriesByName('photo:area-mask').length,
          ),
        ),
    );
    return counts.reduce((sum, count) => sum + count, 0);
  };
  const before = await drawn();
  expect(before).toBeGreaterThan(0);
  const follows: number[] = [];
  const during: number[] = [];
  for (let round = 0; round < 3; round++) {
    const from = await drawn();
    follows.push(await dragExposure(page));
    during.push((await drawn()) - from);
  }
  console.log(
    `S-24 sky, paint, refined: masks drawn while the exposure is dragged ${during.join(' ')} (before: ${before}), pictures apart ${said(follows)} ms`,
  );
  // The size it is seen at and the photo's own once each, never by a move.
  expect(during).toEqual([0, 0, 0]);
});
