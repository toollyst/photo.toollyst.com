import type { Page } from '@playwright/test';
import { addLayer, call, colorsAt, setValues, start } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { blank, onScreen, pull } from '../selection/area-draw';
import { agentOnMask, documentNow, rested, takeMask, undos } from './mask';
import {
  comesTo,
  maskBox,
  maskedWhite,
  others,
  pressed,
  SIZE,
  shows,
} from './mask-move';

/* A mask moved, sized and turned by itself, and let go of its layer (docs/build/items/S-96.md). */

const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');
const number = (page: Page, name: string) =>
  ui(page).column.getByRole('textbox', { name, exact: true });
async function type(page: Page, name: string, value: number) {
  await number(page, name).fill(String(value));
  await number(page, name).press('Enter');
  await number(page, name).blur();
}

test('a mask of a box, a hole and strokes goes along with its box: dragged, typed and turned; Escape puts the box away', async ({
  page,
}) => {
  await maskedWhite(page);
  await takeMask(page);
  const was = await shows(page);
  expect(new Set(was).size).toBeGreaterThan(1);
  const before = await undos(page);
  const kept = await documentNow(page);
  await pressed(page, 'data-mask-move').click();
  await expect(maskBox(page)).toBeVisible();
  await expect(number(page, 'Left')).toHaveValue('100');
  await expect(number(page, 'Width')).toHaveValue('200');

  // By its inside, off every guide of the picture.
  await page.keyboard.down('ControlOrMeta');
  await pull(page, [
    await onScreen(page, SIZE, [150, 200]),
    await onScreen(page, SIZE, [190, 230]),
  ]);
  await page.keyboard.up('ControlOrMeta');
  await comesTo(page, was, [40, 30]);
  expect(await undos(page)).toBe(before + 1);
  await undo(page);
  await comesTo(page, was, [0, 0]);
  expect(await documentNow(page)).toBe(kept);

  await type(page, 'Left', 160);
  await comesTo(page, was, [60, 0]);
  await undo(page);
  await comesTo(page, was, [0, 0]);

  // Half way round it is itself upside down: the hole is at the other corner.
  await type(page, 'Angle', 180);
  await expect
    .poll(() =>
      colorsAt(page, [
        [140.5 / 600, 120.5 / 400],
        [260.5 / 600, 200.5 / 400],
        [240.5 / 600, 200.5 / 400],
      ]).then((all) => all.map(([red]) => red)),
    )
    .toEqual([0, 0, 0]);
  await expect(number(page, 'Angle')).toHaveValue('180');

  // The arrows; then Escape is for the box alone.
  await undo(page);
  await comesTo(page, was, [0, 0]);
  await maskBox(page).getByRole('button').first().focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowRight');
  await comesTo(page, was, [40, 0]);
  await page.keyboard.press('Escape');
  await expect(maskBox(page)).toHaveCount(0);
  await expect(pressed(page, 'data-mask-move')).toBeVisible();
});

test('let go, a mask stays as its layer moves; tied again it goes along; turned with the photo either way', async ({
  page,
}) => {
  await start(page);
  await blank(page, 600, 400, '#000000');
  const box = (x: number) => ({
    placement: {
      x: x / 600,
      y: 100 / 400,
      width: 200 / 600,
      height: 200 / 400,
      rotation: 0,
    },
  });
  const { stepId } = (await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ffffff',
    ...box(100),
    mask: 'rect',
    maskArea: { x: 100 / 600, y: 100 / 400, width: 100 / 600, height: 0.5 },
    maskFeather: 0,
  })) as { stepId: string };
  await rested(page);
  /** Which of these show, across the middle of the photo. */
  const row = async () =>
    (
      await colorsAt(
        page,
        [120, 180, 220, 280, 320].map((x) => [x / 600, 0.5]),
      )
    ).map(([red]) => (red > 128 ? 1 : 0));
  expect(await row()).toEqual([1, 1, 0, 0, 0]);
  await call(page, 'select', { photoId: null, id: stepId, same: null });
  await takeMask(page);
  const tie = pressed(page, 'data-mask-tied');
  await expect(tie).toHaveAttribute('aria-pressed', 'true');
  await tie.click();
  await expect(tie).toHaveAttribute('aria-pressed', 'false');
  await setValues(page, stepId, box(150));
  await rested(page);
  expect(await row()).toEqual([0, 1, 0, 0, 0]);
  await tie.click();
  await setValues(page, stepId, box(250));
  await rested(page);
  expect(await row()).toEqual([0, 0, 0, 1, 0]);

  // Let go it is of the photo still: turned round with it.
  await agentOnMask(page, stepId, 'untie');
  await expect(tie).toHaveAttribute('aria-pressed', 'false');
  const shown = await colorsAt(page, [[280 / 600, 0.5]]);
  await addLayer(page, 'layer:transform', { flipH: true });
  await rested(page);
  expect(await colorsAt(page, [[320 / 600, 0.5]])).toEqual(shown);
});

test('an agent moves a mask alone, all of it or a part', async ({ page }) => {
  const id = await maskedWhite(page);
  const was = await shows(page);
  await agentOnMask(page, id, 'transform', { transform: { x: 0.1, y: 0.05 } });
  await comesTo(page, was, [60, 20]);
  await undo(page);
  await rested(page);
  await agentOnMask(page, id, 'transform', {
    part: 2,
    transform: { x: -0.1 },
  });
  await rested(page);
  const now = await shows(page);
  expect(others(now, was)).toBeGreaterThan(20);
  const [hole, filled] = await colorsAt(page, [
    [200.5 / 600, 200.5 / 400],
    [280.5 / 600, 200.5 / 400],
  ]);
  expect([hole[0], filled[0]]).toEqual([0, 255]);
});
