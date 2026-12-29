import type { Page } from '@playwright/test';

import { largeScene } from '../add-sheet';
import { photoBox } from '../area-draw';
import { addLayer, call } from '../engine/agent';
import { expect, openWithPicker, settle, test } from '../fixtures';
import { traced } from './traced';

/*
 * A long text laid out by hand on a 24 MP photo (docs/build/items/S-61.md):
 * how long the window is held at each move of the hand.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/text-layout --project=bench
 */

const WORDS = '가을 하늘은 높고 푸르며 the quick brown fox 단풍이 ';
const LONG = WORDS.repeat(330).slice(0, 10_000);

/** The window held at each step of a drag from one place of the photo to another, 0–1. */
async function dragged(
  page: Page,
  browser: Parameters<typeof traced>[0],
  from: { x: number; y: number },
  to: { x: number; y: number },
) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  const { tasks } = await traced(browser, page, async () => {
    for (let i = 1; i <= 30; i++) {
      await page.mouse.move(
        from.x + ((to.x - from.x) * i) / 30,
        from.y + ((to.y - from.y) * i) / 30,
      );
      await page.waitForTimeout(33);
    }
  });
  await page.mouse.up();
  const ran = tasks.map((task) => task.ran).sort((a, b) => a - b);
  return `longest task ${(ran.at(-1) ?? 0).toFixed(0)} ms, over 50 ms: ${ran.filter((ms) => ms > 50).length}`;
}

async function open(page: Page, values: object) {
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await settle(page);
  const { stepId } = await addLayer(page, 'layer:text', {
    text: LONG,
    position: 'free',
    fit: 'wrap',
    size: 1.2,
    placement: { x: 0.05, y: 0.05, width: 0.9, height: 0.9, rotation: 0 },
    ...values,
  });
  return String(stepId);
}
const still = async (page: Page) => {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 60_000,
  });
  await page.waitForTimeout(1500);
};
const middle = async (page: Page, x: number, y: number) => {
  const box = await photoBox(page);
  return { x: box.left + box.width * x, y: box.top + box.height * y };
};

test('a picture text runs round', async ({ page, browser }) => {
  test.setTimeout(240_000);
  await open(page, { areaColumns: 3 });
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    textWrap: true,
    placement: { x: 0.3, y: 0.3, width: 0.3, height: 0.3, rotation: 0 },
  });
  await call(page, 'select', { photoId: null, id: stepId });
  await still(page);
  console.log(
    `S-61 a circle in 10,000 letters: ${await dragged(
      page,
      browser,
      await middle(page, 0.45, 0.45),
      await middle(page, 0.6, 0.6),
    )}`,
  );
});

test('the next box of a long text', async ({ page, browser }) => {
  test.setTimeout(240_000);
  await open(page, {
    placement: { x: 0.05, y: 0.05, width: 0.4, height: 0.4, rotation: 0 },
    frames: [{ x: 0.5, y: 0.05, width: 0.4, height: 0.4, rotation: 0 }],
  });
  await still(page);
  console.log(
    `S-61 the second box of 10,000 letters: ${await dragged(
      page,
      browser,
      await middle(page, 0.7, 0.25),
      await middle(page, 0.75, 0.45),
    )}`,
  );
});

test('where a text starts on a line', async ({ page, browser }) => {
  test.setTimeout(240_000);
  await open(page, {
    text: LONG.slice(0, 400),
    size: 2,
    path: [
      {
        points: [
          { x: 0, y: 0.5, out: { x: 0.3, y: -0.5 } },
          { x: 1, y: 0.5, in: { x: 0.7, y: 1.5 } },
        ],
        closed: false,
      },
    ],
  });
  await still(page);
  const knob = await page.locator('[data-text-start]').boundingBox();
  if (!knob) throw new Error('no start');
  console.log(
    `S-61 the start of 400 letters on a line: ${await dragged(
      page,
      browser,
      { x: knob.x + knob.width / 2, y: knob.y + knob.height / 2 },
      await middle(page, 0.5, 0.5),
    )}`,
  );
});
