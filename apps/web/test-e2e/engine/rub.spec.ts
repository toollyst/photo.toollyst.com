import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { addLayer, call, colorsAt, setValues, start } from './agent';

/*
 * The brushes that rub the picture (docs/build/items/N-24.md): smudge, blur
 * and sharpen, their strokes on one layer over the photo, in order.
 */

/** Red on the left, blue on the right. */
async function halves(page: Page) {
  await start(page);
  const data = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(600, 400);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.fillStyle = '#1414c8';
    context.fillRect(0, 0, 600, 400);
    context.fillStyle = '#c81414';
    context.fillRect(0, 0, 300, 400);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return btoa(String.fromCharCode(...bytes));
  });
  await call(page, 'open_image', {
    name: 'Halves.png',
    mimeType: 'image/png',
    data,
    photoId: null,
  });
}
const across = { erase: false, size: 20, points: [0.35, 0.5, 0.7, 0.5] };

test('smudge drags color along, a stroke taken back leaves the photo as it was, and blur and sharpen follow in order', async ({
  page,
}) => {
  await halves(page);
  const places: [number, number][] = [
    [0.55, 0.5],
    [0.55, 0.1],
    [0.35, 0.5],
  ];
  const before = await colorsAt(page, places);
  const { stepId } = (await addLayer(page, 'layer:rub', {
    strokes: [{ ...across, rub: 'smudge', strength: 80 }],
  })) as { stepId: string };
  const [dragged, above, start_] = await colorsAt(page, places);
  expect(dragged[0]).toBeGreaterThan(120);
  expect(above).toEqual(before[1]);
  expect(start_).toEqual(before[2]);

  await setValues(page, stepId, {
    strokes: [
      { ...across, rub: 'smudge', strength: 80 },
      { ...across, size: 40, erase: true },
    ],
  });
  expect(await colorsAt(page, places)).toEqual(before);

  const edge: [number, number][] = [
    [0.49, 0.5],
    [0.51, 0.5],
  ];
  const red = async () => (await colorsAt(page, edge)).map(([r]) => r);
  const upDown = { erase: false, size: 30, points: [0.5, 0.3, 0.5, 0.7] };
  await setValues(page, stepId, {
    strokes: [{ ...upDown, rub: 'blur', strength: 100 }],
  });
  const soft = await red();
  expect(soft[0] - soft[1]).toBeLessThan(150);
  await setValues(page, stepId, {
    strokes: [
      { ...upDown, rub: 'blur', strength: 100 },
      { ...upDown, rub: 'sharpen', strength: 100 },
    ],
  });
  const sharp = await red();
  expect(sharp[0] - sharp[1]).toBeGreaterThanOrEqual(soft[0] - soft[1]);
  expect(Math.max(...sharp)).toBeLessThanOrEqual(201);
});

test('an agent rubs by name, its strokes on one layer', async ({ page }) => {
  await halves(page);
  const rub = (kind: string, stroke: Record<string, unknown>) =>
    call(page, 'retouch', {
      photoId: null,
      kind,
      strokes: [stroke],
      box: null,
      by: null,
      stepId: null,
    });
  const line = { size: 20, points: [0.35, 0.5, 0.7, 0.5] };
  const first = await rub('smudge', { ...line, strength: 90 });
  const second = await rub('blur', { ...line, strength: 60 });
  expect(second.stepId).toBe(first.stepId);
  const [dragged] = await colorsAt(page, [[0.55, 0.5]]);
  expect(dragged[0]).toBeGreaterThan(120);
  const { stepId } = await rub('smudge', {
    size: 10,
    points: [0.2, 0.2, 0.3, 0.2],
    color: '#ffffff',
    strength: 90,
  });
  expect(stepId).toBe(first.stepId);
  const [finger] = await colorsAt(page, [[0.25, 0.2]]);
  expect(finger[1]).toBeGreaterThan(120);
});
