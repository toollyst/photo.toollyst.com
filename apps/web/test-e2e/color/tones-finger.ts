import type { Page } from '@playwright/test';
import { stepsOf, valuesOf } from '../engine/develop';
import { expect, pixelPng, settle, test, ui } from '../fixtures';
import { onPhoto, openGroup, openValues } from '../screens/column';
import { open } from './develop';
import {
  cornerOf,
  counts,
  histogramOf,
  marksOf,
  rests,
  shapeOf,
  watchCounts,
} from './histogram';
import {
  curveOf,
  graphOf,
  numberIn,
  picker,
  placeOfHandle,
  pointsIn,
  pointsOf,
  takePicker,
} from './levels-curves';

/*
 * The histogram, levels and the curve under a finger, for the tablet's and
 * the phone's tests (docs/build/items/S-11.md): what a finger drags, what it
 * only scrolls, and that all of the curve is in view.
 */

type Spot = { x: number; y: number };

/** Black, grays, white: across the photo. */
const steps = () => ({
  name: 'steps.png',
  mimeType: 'image/png',
  buffer: pixelPng(400, 300, (x) => {
    const gray = x < 60 ? 0 : x >= 340 ? 255 : 60 + Math.floor(x / 4);
    return [gray, gray, gray];
  }),
});

async function fingerOn(page: Page) {
  const device = await page.context().newCDPSession(page);
  const touch = (type: string, touchPoints: Spot[]) =>
    device.send('Input.dispatchTouchEvent', {
      type: type as 'touchStart',
      touchPoints,
    });
  return {
    touch,
    /** One finger from a place to another, let go unless told not to. */
    async drag(from: Spot, to: Spot, { up = true } = {}) {
      await touch('touchStart', [from]);
      for (const share of [0.1, 0.25, 0.5, 0.75, 1]) {
        await touch('touchMove', [
          {
            x: from.x + (to.x - from.x) * share,
            y: from.y + (to.y - from.y) * share,
          },
        ]);
      }
      if (up) await touch('touchEnd', []);
    },
  };
}

export function tonesByFinger() {
  test('a finger marks what is lost and scrolls over the histogram, which it never drags', async ({
    page,
  }) => {
    await watchCounts(page);
    await page.goto('/');
    await open(page, steps());
    await openValues(page);
    const histogram = histogramOf(page);
    expect((await histogram.boundingBox())?.height).toBe(80);
    await expect.poll(() => shapeOf(histogram)).not.toBe('');

    const { drag } = await fingerOn(page);
    const corner = await cornerOf(page, 'highlights').boundingBox();
    expect(corner?.width).toBeGreaterThanOrEqual(44);
    expect(corner?.height).toBeGreaterThanOrEqual(44);
    await cornerOf(page, 'highlights').tap();
    await expect(marksOf(page)).toBeVisible();
    await cornerOf(page, 'highlights').tap();
    await expect(marksOf(page)).toHaveCount(0);

    const box = await histogram.boundingBox();
    if (!box) throw new Error('not laid out');
    const middle = { x: box.x + box.width / 2, y: box.y + 60 };
    // Along it: nothing. Up: the values scroll.
    await drag(middle, { x: middle.x + 80, y: middle.y });
    expect(await stepsOf(page)).toEqual([]);
    const values = ui(page).selectionBar;
    const scrolled = () => values.evaluate((element) => element.scrollTop);
    const before = await scrolled();
    await drag(middle, { x: middle.x, y: middle.y - 55 });
    await expect.poll(scrolled).toBeGreaterThan(before + 20);
    expect(await stepsOf(page)).toEqual([]);

    // Scrolled away, nothing is counted for it.
    await values.evaluate((element) => {
      element.scrollTop = 400;
    });
    await expect(histogram).not.toBeInViewport();
    await rests(page);
    const { asked } = await counts(page);
    const contrast = page.getByRole('spinbutton', {
      name: 'Saturation',
      exact: true,
    });
    await contrast.fill('30');
    await expect.poll(() => valuesOf(page, 'layer:adjust')).toBeTruthy();
    await expect(histogram).not.toBeInViewport();
    await rests(page);
    expect((await counts(page)).asked).toBe(asked);
  });

  test('levels are dragged by a finger close up, the values still there', async ({
    page,
  }) => {
    await page.goto('/');
    await open(page, steps());
    await openGroup(page, 'Levels');
    const { touch, drag } = await fingerOn(page);
    // Zoomed in, the photo runs under what is over it.
    const at = await onPhoto(page, 0.5, 0.5);
    await touch('touchStart', [
      { x: at.x - 20, y: at.y },
      { x: at.x + 20, y: at.y },
    ]);
    for (const apart of [40, 80, 140]) {
      await touch('touchMove', [
        { x: at.x - apart, y: at.y },
        { x: at.x + apart, y: at.y },
      ]);
    }
    await touch('touchEnd', []);
    await settle(page);

    const handle = await placeOfHandle(page, 'black');
    await drag(
      { x: handle.x, y: handle.y },
      { x: handle.x + handle.width * 0.2, y: handle.y },
      { up: false },
    );
    const number = numberIn(page, 'Black point');
    const off = async () => Math.abs(Number(await number.inputValue()) - 51);
    await expect.poll(off).toBeLessThanOrEqual(2);
    const black = Number(await number.inputValue());
    const column = ui(page).column;
    await expect(column).toBeVisible();
    await expect(column).toHaveCSS('opacity', '1');
    await touch('touchEnd', []);
    expect((await valuesOf(page, 'layer:levels'))?.black).toBe(black);
  });

  test('all of the curve is in view, and a finger picks and drags a tone of the photo', async ({
    page,
  }) => {
    await page.goto('/');
    await open(page, steps());
    await openGroup(page, 'Curves');
    const views = curveOf(page).getByRole('group', {
      name: 'What the curve shows',
    });
    await views.evaluate((element) =>
      element.scrollIntoView({ block: 'start' }),
    );
    await settle(page);
    await expect(views).toBeInViewport({ ratio: 1 });
    await expect(graphOf(page)).toBeInViewport({ ratio: 1 });
    const [graph, line] = [
      await graphOf(page).boundingBox(),
      await views.boundingBox(),
    ];
    // As wide as the values are, the line with its button over it.
    expect(graph?.x).toBe(line?.x);
    expect(graph?.width).toBeGreaterThan(line?.width ?? 0);

    await takePicker(page);
    const { touch, drag } = await fingerOn(page);
    const gray = await onPhoto(page, 0.5, 0.5);
    const level = 60 + 50;
    await drag(gray, { x: gray.x, y: gray.y - 40 }, { up: false });
    await expect(pointsOf(page)).toHaveCount(3);
    await touch('touchEnd', []);
    const [, [input, output]] = await pointsIn(page);
    expect(Math.abs(input - level)).toBeLessThanOrEqual(1);
    expect(output).toBe(input + 40);
    // A second finger is a pinch: what the first did is put back.
    await touch('touchStart', [{ x: gray.x + 50, y: gray.y }]);
    await expect(pointsOf(page)).toHaveCount(4);
    await touch('touchStart', [
      { x: gray.x + 50, y: gray.y },
      { x: gray.x - 50, y: gray.y },
    ]);
    await expect(pointsOf(page)).toHaveCount(3);
    await touch('touchEnd', []);
    await expect(picker(page)).toBeVisible();
  });
}
