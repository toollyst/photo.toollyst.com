import type { Page } from '@playwright/test';

import { openAdd, scene, steps, tilesAsked, watchTiles } from '../add-sheet';
import { callTool, expect, openWithPicker, settle, test } from '../fixtures';

/*
 * The Add sheet's speed on a 24 MP photo (docs/build/items/S-02.md): how
 * soon the tiles in view have their pictures, and how long an edit waits
 * while they are drawn. Not a test: times hang on the machine, so it is
 * run by hand.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/add-sheet --project=bench
 */

const ROUNDS = 12;
const PICTURES = '[data-tiles] img';

const ms = (all: number[]) => {
  const sorted = [...all].sort((a, b) => a - b);
  return {
    median: Math.round(
      (sorted[Math.floor((sorted.length - 1) / 2)] +
        sorted[Math.floor(sorted.length / 2)]) /
        2,
    ),
    least: Math.round(sorted[0]),
    most: Math.round(sorted[sorted.length - 1]),
  };
};

/** The scene as a camera's 24 MP JPEG, made large by the page. */
async function largeScene(page: Page) {
  const base64 = await page.evaluate(
    async (small) => {
      const image = await createImageBitmap(await (await fetch(small)).blob());
      const canvas = new OffscreenCanvas(6000, 4000);
      canvas.getContext('2d')?.drawImage(image, 0, 0, 6000, 4000);
      const blob = await canvas.convertToBlob({ type: 'image/jpeg' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = '';
      for (const byte of bytes) text += String.fromCharCode(byte);
      return btoa(text);
    },
    `data:image/png;base64,${scene(1500, 1000).buffer.toString('base64')}`,
  );
  return {
    name: 'large.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(base64, 'base64'),
  };
}

/** From the press of a tab until every tile in view has its picture or none to have. */
const fillTime = (page: Page, tab: string) =>
  page.evaluate(async (name) => {
    const press = [...document.querySelectorAll('[role="tab"]')].find(
      (one) => one.textContent === name,
    ) as HTMLElement;
    const start = performance.now();
    press.click();
    const frame = () => new Promise((next) => requestAnimationFrame(next));
    const icons = [
      'NTSC colors',
      'LUT',
      'Match color',
      'Camera RAW',
      'De-interlace',
    ];
    for (;;) {
      await frame();
      const list = document.querySelector('[data-tiles]')?.parentElement;
      const seen = [...document.querySelectorAll('[data-tiles] button')].filter(
        (tile) => {
          const box = tile.getBoundingClientRect();
          const middle = document.elementFromPoint(
            box.x + box.width / 2,
            Math.min(box.y + 8, innerHeight - 1),
          );
          return !!middle && tile.contains(middle);
        },
      );
      const waiting = seen.filter(
        (tile) =>
          !icons.some((icon) => tile.textContent?.startsWith(icon)) &&
          !tile.querySelector('img'),
      );
      if (list && seen.length && !waiting.length) {
        return { time: performance.now() - start, tiles: seen.length };
      }
      if (performance.now() - start > 30_000) throw new Error('never filled');
    }
  }, tab);

/**
 * From setting the brightness until the stage shows it. `after`: as soon as
 * this is there.
 */
const editTime = (
  page: Page,
  stepId: string,
  brightness: number,
  after: string | null,
) =>
  page.evaluate(
    async ({ stepId, brightness, after }) => {
      const frame = () => new Promise((next) => requestAnimationFrame(next));
      while (after && !document.querySelector(after)) await frame();
      const reading = new OffscreenCanvas(16, 16).getContext('2d', {
        willReadFrequently: true,
      }) as OffscreenCanvasRenderingContext2D;
      const shown = () => {
        const stage = [
          ...document.querySelectorAll<HTMLCanvasElement>(
            '[data-stage] canvas',
          ),
        ].sort((a, b) => b.width * b.height - a.width * a.height)[0];
        reading.clearRect(0, 0, 16, 16);
        reading.drawImage(stage, 0, 0, 16, 16);
        return reading.getImageData(0, 0, 16, 16).data.join();
      };
      const before = shown();
      const { __photoE2E } = window as unknown as {
        __photoE2E: {
          callTool(name: string, args: unknown, mode: string): Promise<unknown>;
        };
      };
      const start = performance.now();
      void __photoE2E.callTool(
        'set_values',
        { photoId: null, stepId, values: { brightness }, props: null },
        'auto',
      );
      while (shown() === before) {
        if (performance.now() - start > 30_000) throw new Error('not shown');
        await frame();
      }
      return performance.now() - start;
    },
    { stepId, brightness, after },
  );

test('the Add sheet on a 24 MP photo', async ({ page }) => {
  test.setTimeout(300_000);
  await watchTiles(page);
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:adjust',
      values: { brightness: 10 },
      layerId: null,
    },
    'auto',
  );
  const idle = () =>
    expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
      timeout: 60_000,
    });
  await idle();
  const [step] = await steps(page);
  const stepId = step.stepId as string;

  for (const tab of ['Adjustments', 'Effects']) {
    await openAdd(page);
    const { time, tiles } = await fillTime(page, tab);
    console.log(`${tab}: ${tiles} tiles in view in ${Math.round(time)} ms`);
    expect(time).toBeLessThan(2000);
    await page.keyboard.press('Escape');
  }

  const quiet: number[] = [];
  const drawing: number[] = [];
  for (let round = 0; round < ROUNDS; round++) {
    quiet.push(await editTime(page, stepId, round % 2 ? 10 : 30, null));
    await idle();
    const sheet = await openAdd(page);
    await settle(page);
    const asked = await tilesAsked(page);
    await sheet
      .getByRole('tab', { name: 'Effects' })
      .click({ noWaitAfter: true });
    drawing.push(await editTime(page, stepId, round % 2 ? 20 : 40, PICTURES));
    // The tiles were being drawn.
    expect(await tilesAsked(page)).toBeGreaterThan(asked);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await idle();
  }
  const [still, busy] = [ms(quiet), ms(drawing)];
  console.log('brightness to the new picture, nothing drawn:', still);
  console.log('brightness to the new picture, tiles drawn:', busy);
  expect(busy.median - still.median).toBeLessThanOrEqual(50);
});
