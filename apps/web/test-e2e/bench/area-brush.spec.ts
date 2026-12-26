import type { Page } from '@playwright/test';

import { onScreen, take, type XY } from '../area-draw';
import { rubs } from '../brushed';
import { start } from '../engine/agent';
import { paintedOn, readThere } from '../find';
import { expect, openWithPicker, test } from '../fixtures';
import { edgeOf, edgeThere, maskOf } from '../selection';
import { share } from './traced';

/*
 * The brush that selects on a photo of 24 MP (docs/build/items/S-25.md):
 * from the tool taken until it can paint, from each move of the hand until
 * what it takes is painted, from its end until the line is there; and how
 * near the edges it comes. Run by hand, alone on the machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/area-brush --project=bench
 */

const SIZE: XY = [6000, 4000];

type Disc = readonly [x: number, y: number, radius: number];
const PEAR: Disc = [2150, 2100, 1150];
const LEMON: Disc = [4500, 1500, 650];
const SEED: Disc = [5400, 3300, 30];

/** Discs with grain on them on a gray table, as a camera's JPEG. */
async function discs(page: Page) {
  const data = await page.evaluate(
    async ({ size: [width, height], discs }) => {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      const image = context.createImageData(width, height);
      const { data } = image;
      const colors = [
        [140, 170, 60],
        [225, 190, 50],
        [120, 60, 40],
      ];
      let at = 7;
      for (let y = 0, p = 0; y < height; y++) {
        for (let x = 0; x < width; x++, p += 4) {
          const on = discs.findIndex(
            ([cx, cy, r]) => (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 < r * r,
          );
          const color = colors[on] ?? [150, 140, 135];
          at = (Math.imul(at, 1103515245) + 12345) & 0x7fffffff;
          const grain = (at / 0x7fffffff - 0.5) * 16;
          const light = 1.12 - (0.3 * x) / width;
          for (let c = 0; c < 3; c++) data[p + c] = color[c] * light + grain;
          data[p + 3] = 255;
        }
      }
      context.putImageData(image, 0, 0);
      const blob = await canvas.convertToBlob({
        type: 'image/jpeg',
        quality: 0.95,
      });
      return new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () =>
          resolve(String(reader.result).replace(/^[^,]*,/, ''));
        reader.readAsDataURL(blob);
      });
    },
    { size: SIZE, discs: [PEAR, LEMON, SEED] },
  );
  return {
    name: 'discs.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(data, 'base64'),
  };
}

/** How the mask and a disc agree, and how far from its edge the mask's ends are. */
const against = (page: Page, disc: Disc) =>
  page.evaluate(async ([cx, cy, r]) => {
    const host = window as unknown as {
      __photoE2E: {
        selectionMask(): Promise<{
          width: number;
          height: number;
          data: Uint8Array;
        }>;
      };
    };
    const { width, height, data } = await host.__photoE2E.selectionMask();
    let [both, either] = [0, 0];
    const off: number[] = [];
    for (let y = 0, p = 0; y < height; y++) {
      for (let x = 0; x < width; x++, p++) {
        const far = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) - r;
        const [on, is] = [data[p] >= 128, far < 0];
        if (on && is) both++;
        if (on || is) either++;
        if (!on) continue;
        // The way out of the mask, across or down: the end lies between the two pixels.
        const out =
          (x + 1 < width && data[p + 1] < 128) ||
          (x > 0 && data[p - 1] < 128) ||
          (y + 1 < height && data[p + width] < 128) ||
          (y > 0 && data[p - width] < 128);
        if (out) off.push(Math.abs(far + 0.5));
      }
    }
    off.sort((a, b) => a - b);
    return {
      overlap: both / either,
      within: off.filter((far) => far <= 1).length / off.length,
      p95: off[Math.floor(off.length * 0.95)],
    };
  }, disc);

const idle = (page: Page) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 120_000,
  });

const setSize = async (page: Page, pixels: number) => {
  const field = page.getByRole('spinbutton', { name: 'Brush size' });
  await field.fill(String(pixels));
  await field.press('Enter');
  await field.blur();
};

/**
 * Notes how long after a move what it takes is painted: by the paint said to
 * be there, with the next frame of the page; or, `byPixels`, where the paint
 * changed, by its own pixels as a frame has them (which costs the page some
 * ms a frame, so it is looked at apart).
 */
const watchPaint = (page: Page, byPixels: boolean) =>
  page.evaluate((byPixels) => {
    const host = window as unknown as {
      __late: number[];
      __watching?: AbortController;
    };
    host.__late = [];
    host.__watching?.abort();
    host.__watching = new AbortController();
    const { signal } = host.__watching;
    const box = document.querySelector<HTMLElement>(
      '[data-stage] [data-painted]:not([inert] *)',
    );
    if (!box) throw new Error('Nothing is painted on.');
    let moved = 0;
    window.addEventListener(
      'pointermove',
      () => {
        // By its pixels, one that changed nothing is not waited for: the next is another.
        moved = byPixels || !moved ? performance.now() : moved;
      },
      { capture: true, signal },
    );
    if (!byPixels) {
      const observer = new MutationObserver(() => {
        if (!moved || !/^(near|there)$/.test(box.dataset.painted ?? '')) return;
        const began = moved;
        moved = 0;
        requestAnimationFrame(() =>
          host.__late.push(performance.now() - began),
        );
      });
      observer.observe(box, {
        attributes: true,
        attributeFilter: ['data-painted'],
      });
      signal.addEventListener('abort', () => observer.disconnect());
      return;
    }
    const small = new OffscreenCanvas(48, 32).getContext('2d', {
      willReadFrequently: true,
    });
    let last = '';
    const look = () => {
      if (signal.aborted) return;
      const shown = [...box.querySelectorAll('canvas')].find(
        (canvas) => canvas.style.opacity === '1',
      );
      if (shown && small) {
        small.clearRect(0, 0, 48, 32);
        small.drawImage(shown, 0, 0, 48, 32);
        const now = small.getImageData(0, 0, 48, 32).data.join();
        if (now !== last && moved) {
          host.__late.push(performance.now() - moved);
          moved = 0;
        }
        last = now;
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, byPixels);

const STEPS = 60;

/** Moves the hand on, each time once what the last took is painted (or it is told that nothing new is); how late each was, ms. */
async function strokeOn(page: Page, from: XY, to: XY, wait: number) {
  for (let i = 1; i <= STEPS; i++) {
    const before = await page.evaluate(
      () => (window as unknown as { __late: number[] }).__late.length,
    );
    await page.mouse.move(
      from[0] + ((to[0] - from[0]) * i) / STEPS,
      from[1] + ((to[1] - from[1]) * i) / STEPS,
    );
    await page
      .waitForFunction(
        (before) =>
          (window as unknown as { __late: number[] }).__late.length > before,
        before,
        { timeout: wait },
      )
      .catch(() => undefined);
  }
  return page.evaluate(() =>
    [...(window as unknown as { __late: number[] }).__late].sort(
      (a, b) => a - b,
    ),
  );
}

test('a stroke follows the hand, and its line comes, on 24 MP', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await start(page);
  await openWithPicker(page, [await discs(page)]);
  await idle(page);
  await page.waitForTimeout(1500);
  const taken = await page.evaluate(() => performance.now());
  await take(page, 'w');
  await readThere(page);
  const ready = (await page.evaluate(() => performance.now())) - taken;
  console.log(`S-25 24 MP: can paint ${ready.toFixed(0)} ms after it is taken`);
  expect.soft(ready).toBeLessThanOrEqual(1000);
  await expect(rubs(page, 'add')).toHaveAttribute('aria-pressed', 'true');

  for (const [what, brush, disc, points] of [
    [
      'a large thing',
      240,
      PEAR,
      [
        [1500, 1800],
        [2800, 2000],
      ],
    ],
    [
      'one beside it',
      240,
      LEMON,
      [
        [4300, 1300],
        [4700, 1700],
      ],
    ],
    [
      'the same with a brush of 80 px',
      80,
      LEMON,
      [
        [4100, 1300],
        [4900, 1700],
      ],
    ],
  ] as const) {
    await setSize(page, brush);
    const [from, to] = await Promise.all(
      points.map(([x, y]) => onScreen(page, SIZE, [x, y])),
    );
    await page.mouse.move(...from);
    await page.waitForTimeout(700);
    await watchPaint(page, false);
    await page.mouse.down();
    const first = await page.evaluate(() => performance.now());
    await expect(paintedOn(page)).toHaveAttribute('data-painted', /near|there/);
    const began = (await page.evaluate(() => performance.now())) - first;
    const late = await strokeOn(page, from, to, 1500);
    const up = await page.evaluate(() => performance.now());
    await page.mouse.up();
    await expect(edgeOf(page)).toHaveAttribute('data-selection-edge', 'there');
    await expect(paintedOn(page)).toHaveAttribute('data-painted', 'none');
    const line = (await page.evaluate(() => performance.now())) - up;
    await edgeThere(page);
    const as = await against(page, disc);
    console.log(
      `S-25 24 MP ${what}: first paint ${began.toFixed(0)} ms; ${late.length} paints, median ${share(late, 0.5).toFixed(0)}, 95% ${share(late, 0.95).toFixed(0)}, most ${late.at(-1)?.toFixed(0)} ms; the line ${line.toFixed(0)} ms after; overlap ${as.overlap.toFixed(4)}, ${(100 * as.within).toFixed(1)}% of its edge within a pixel, 95% within ${as.p95.toFixed(2)}`,
    );
    expect.soft(share(late, 0.95), what).toBeLessThanOrEqual(50);
    expect.soft(line, what).toBeLessThanOrEqual(1000);
    expect.soft(as.overlap, what).toBeGreaterThan(0.99);
    expect.soft(as.within, what).toBeGreaterThanOrEqual(0.95);
    await page.keyboard.press('ControlOrMeta+d');
    await expect(edgeOf(page)).toHaveAttribute('data-selection-edge', 'none');
  }

  // The same by what the screen has: a small brush over the pear, which it takes bit by bit.
  await setSize(page, 80);
  const [from, to] = await Promise.all([
    onScreen(page, SIZE, [1300, 1500]),
    onScreen(page, SIZE, [2900, 2700]),
  ]);
  for (const byPixels of [false, true]) {
    await page.mouse.move(...from);
    await page.waitForTimeout(700);
    await watchPaint(page, byPixels);
    await page.mouse.down();
    const seen = await strokeOn(page, from, to, 120);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    console.log(
      `S-25 24 MP across the large one with a brush of 80 px${byPixels ? ', by its pixels' : ''}: ${seen.length} paints, median ${share(seen, 0.5).toFixed(0)}, 95% ${share(seen, 0.95).toFixed(0)} ms`,
    );
  }

  await setSize(page, 15);
  const [a, b] = await Promise.all([
    onScreen(page, SIZE, [5390, 3295]),
    onScreen(page, SIZE, [5412, 3306]),
  ]);
  await page.mouse.move(...a);
  await page.mouse.down();
  await page.mouse.move(...b, { steps: 3 });
  await page.mouse.up();
  await edgeThere(page);
  const small = await against(page, SEED);
  console.log(
    `S-25 24 MP a thing 60 px wide with a brush of 15: overlap ${small.overlap.toFixed(4)}, box ${(await maskOf(page))?.box}`,
  );
  expect.soft(small.overlap).toBeGreaterThanOrEqual(0.95);
});
