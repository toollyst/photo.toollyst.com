import type { Page } from '@playwright/test';
import { addLayer, call, colorsAt, setValues, start } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { blank, onScreen, type XY } from '../selection/area-draw';
import { apart, type Box, keepPicture, pixelsOf } from '../selection/area-work';
import {
  addPart,
  maskInHand,
  parts,
  rested,
  rowMask,
  takeMask,
  undos,
} from './mask';

/*
 * A layer for the one under it only (docs/build/items/S-24.md): a correction
 * of that layer alone, a thing kept inside another's shape.
 */

const SIZE: XY = [600, 400];
const [W, H] = SIZE;

const only = (page: Page) =>
  ui(page).column.locator('[data-only-below]').getByRole('switch');

const pickRow = (page: Page, name: string) =>
  ui(page).layers.getByRole('button', { name, exact: true }).click();

const UNDER = '#a0b0c0';
const PLACE = { x: 0.2, y: 0.2, width: 0.5, height: 0.375, rotation: 0 };

/** A logo of two colors, laid over a canvas half through and multiplied. */
async function logo(page: Page, left: string, right = '#20a040') {
  const bytes = await page.evaluate(
    ([left, right]) => {
      const canvas = document.createElement('canvas');
      // As large as it is laid: none of it is drawn between its pixels.
      canvas.width = 300;
      canvas.height = 150;
      const context = canvas.getContext('2d') as CanvasRenderingContext2D;
      context.fillStyle = left;
      context.fillRect(0, 0, 150, 150);
      context.fillStyle = right;
      context.fillRect(150, 0, 150, 150);
      return canvas.toDataURL('image/png').split(',')[1];
    },
    [left, right],
  );
  const picture = (await call(page, 'open_image', {
    data: bytes,
    mimeType: 'image/png',
    name: 'logo.png',
    photoId: null,
  })) as { photoId: string };
  await blank(page, W, H, UNDER);
  const laid = (await addLayer(page, 'layer:image', {
    photos: [picture.photoId],
    placement: PLACE,
    opacity: 50,
    blend: 'multiply',
  })) as { stepId: string; layerId: string };
  await rested(page);
  return laid;
}

/** What a color is without its own: as the correction makes it of all of a canvas. */
async function grayOf(page: Page, color: string) {
  await blank(page, W, H, color);
  await addLayer(page, 'layer:adjust', { saturation: -100 });
  await rested(page);
  const [rgb] = await colorsAt(page, [[0.5, 0.5]]);
  return `#${rgb.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

test('a correction for a half-through, multiplied logo only: that logo corrected, laid as it was; it goes along, is picked again, and is let out again', async ({
  page,
}) => {
  await start(page);
  // The logo as it would be, its red half corrected in the file.
  await logo(page, await grayOf(page, '#d02020'));
  await keepPicture(page, 'corrected');
  const { stepId } = await logo(page, '#d02020');
  await keepPicture(page, 'plain');
  await addLayer(page, 'layer:adjust', { saturation: -100 });
  await rested(page);
  await takeMask(page);
  await addPart(page, 'select-color');
  // The red half of the logo.
  await page.mouse.click(...(await onScreen(page, SIZE, [180, 150])));
  await expect(maskInHand(page)).toBeVisible();
  await expect(parts(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await rested(page);
  const edits = await undos(page);
  await only(page).click();
  await rested(page);
  expect(await undos(page)).toBe(edits + 1);
  await keepPicture(page, 'only');
  const [before, made] = [
    (await pixelsOf(page, 'plain', [[180, 150]]))[0],
    (await pixelsOf(page, 'only', [[180, 150]]))[0],
  ];
  expect(made).not.toEqual(before);
  expect((await apart(page, 'corrected', 'only')).most).toBeLessThanOrEqual(2);
  const redHalf: Box = [118, 78, 272, 232];
  expect(await apart(page, 'plain', 'only', redHalf)).toMatchObject({
    outside: 0,
  });

  // Moved and turned, the corrected part goes along.
  await setValues(page, stepId, {
    placement: { ...PLACE, x: 0.4, y: 0.4, rotation: 90 },
  });
  await rested(page);
  await keepPicture(page, 'moved');
  // Turned a quarter, the left half is the top.
  const middle: XY = [W * (0.4 + 0.25), H * (0.4 + 0.1875)];
  const [top, bottom] = await pixelsOf(page, 'moved', [
    [middle[0], middle[1] - 70],
    [middle[0], middle[1] + 70],
  ]);
  for (const [i, value] of made.entries()) {
    expect(Math.abs(top[i] - value), `top ${top}`).toBeLessThanOrEqual(2);
  }
  expect(bottom[1]).toBeGreaterThan(bottom[0]);

  // Another layer, then the correction again, from the list.
  await pickRow(page, 'Photo');
  const row = ui(page).layerRows.filter({
    has: page.locator('[data-depth="1"]'),
  });
  await expect(row).toHaveCount(1);
  await row
    .getByRole('button', { name: /^Brightness & color/ })
    .first()
    .click();
  const saturation = ui(page).column.getByRole('spinbutton', {
    name: 'Saturation',
    exact: true,
  });
  await expect(saturation).toHaveValue('-100');
  await saturation.fill('0');
  await saturation.press('Enter');
  await rested(page);
  await keepPicture(page, 'set');
  const [plain] = await pixelsOf(page, 'set', [[middle[0], middle[1] - 70]]);
  for (const [i, value] of before.entries()) {
    expect(Math.abs(plain[i] - value)).toBeLessThanOrEqual(2);
  }
  await page.keyboard.press('ControlOrMeta+z');
  await rested(page);
  await row.getByRole('button', { name: 'Hide', exact: true }).click();
  await rested(page);
  await keepPicture(page, 'hidden');
  expect(await apart(page, 'hidden', 'set')).toMatchObject({ count: 0 });
  await row.getByRole('button', { name: 'Show', exact: true }).click();
  await only(page).click();
  await rested(page);
  await expect(row).toHaveCount(0);
  expect(await colorsAt(page, [[0.02, 0.02]])).toEqual([[160, 176, 192]]);
});

test('a picture with a mask of its own kept inside the shape under it: both; let out, its mask is there; by brightness, white shows', async ({
  page,
}) => {
  await start(page);
  await blank(page, W, H, '#808080');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ffffff',
    placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
  });
  await addLayer(page, 'layer:fill', {
    color: '#0000ff',
    mask: 'rect',
    maskArea: { x: 0, y: 0, width: 0.5, height: 1 },
  });
  await rested(page);
  await keepPicture(page, 'own');
  await expect(rowMask(page, /^Mask of/)).toHaveCount(1);
  await only(page).click();
  await rested(page);
  const spots: XY[] = [
    [200, 200],
    [400, 200],
    [100, 200],
  ];
  await keepPicture(page, 'inside');
  expect(
    (await pixelsOf(page, 'inside', spots)).map((each) => each.slice(0, 3)),
  ).toEqual([
    [0, 0, 255],
    [255, 255, 255],
    [128, 128, 128],
  ]);
  await expect(page.locator('[data-only-mark="inside"]')).toHaveCount(1);
  // With a mask of its own it can't go by brightness, and says so.
  await expect(
    ui(page).column.locator('[data-by="brightness"]'),
  ).toBeDisabled();
  await only(page).click();
  await rested(page);
  await keepPicture(page, 'out');
  expect(await apart(page, 'own', 'out')).toMatchObject({ count: 0 });

  await takeMask(page);
  await maskInHand(page).locator('[data-mask-remove]').click();
  await page.keyboard.press('Escape');
  await rested(page);
  await only(page).click();
  await ui(page).column.locator('[data-by="brightness"]').click();
  await rested(page);
  await keepPicture(page, 'bright');
  expect(
    (await pixelsOf(page, 'bright', spots)).map((each) => each.slice(0, 3)),
  ).toEqual([
    [0, 0, 255],
    [0, 0, 255],
    [128, 128, 128],
  ]);
  await expect(rowMask(page, /^Mask of/)).toHaveCount(1);
});

test('one clipped before there was this switch is let out by it', async ({
  page,
}) => {
  await start(page);
  await blank(page, W, H, '#808080');
  const shape = (await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#ffffff',
    placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
  })) as { layerId: string };
  const fill = (await addLayer(page, 'layer:fill', {
    color: '#0000ff',
    mask: 'layer',
    maskLayer: shape.layerId,
  })) as { stepId: string };
  await call(page, 'select', { photoId: null, id: fill.stepId, same: null });
  await rested(page);
  expect(await colorsAt(page, [[0.05, 0.05]])).toEqual([[128, 128, 128]]);
  await expect(only(page)).toBeChecked();
  await only(page).click();
  await rested(page);
  expect(await colorsAt(page, [[0.05, 0.05]])).toEqual([[0, 0, 255]]);
});
