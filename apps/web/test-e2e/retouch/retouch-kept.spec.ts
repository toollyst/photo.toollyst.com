import { addLayer, call, exported } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { pickStep } from '../screens/column';
import { onScreen, pull, type XY } from '../selection/area-draw';
import {
  apart,
  idle,
  keepPicture,
  openAgain,
  openKept,
  pixelsOf,
} from '../selection/area-work';
import { openThings, THINGS_SIZE } from '../selection/find';
import {
  drawn,
  press,
  retouched,
  setLine,
  stroke,
  takeRetouch,
} from './retouch';

/*
 * What a hand retouched, later (docs/build/items/S-30.md): opened again,
 * cropped, and what was erased before there was a brush for it.
 */

const SIZE = THINGS_SIZE;

test.describe('on a disk', () => {
  test.use({ diskProfile: true });

  test('all five used, the work opened again is the same to the byte and no model runs', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const { runs } = await openKept(page);
    await takeRetouch(page, 'erase');
    await setLine(page, 'Brush size', 20);
    await press(page, SIZE, [600, 40]);
    await drawn(page);
    await takeRetouch(page, 'heal');
    await setLine(page, 'Brush size', 20);
    await press(page, SIZE, [300, 100]);
    await takeRetouch(page, 'clone');
    await setLine(page, 'Brush size', 30);
    await press(page, SIZE, [440, 280], { alt: true });
    await stroke(page, SIZE, [
      [300, 300],
      [330, 310],
    ]);
    await takeRetouch(page, 'dodge');
    await setLine(page, 'Brush size', 60);
    await stroke(page, SIZE, [
      [80, 200],
      [120, 300],
    ]);
    await takeRetouch(page, 'patch');
    const round: XY[] = [
      [420, 250],
      [460, 250],
      [460, 290],
      [420, 290],
      [420, 252],
    ];
    await pull(
      page,
      await Promise.all(round.map((at) => onScreen(page, SIZE, at))),
    );
    await pull(page, [
      await onScreen(page, SIZE, [440, 270]),
      await onScreen(page, SIZE, [360, 180]),
    ]);
    await page.mouse.up();
    await expect
      .poll(async () => (await retouched(page)).map(({ kind }) => kind).sort())
      .toEqual(['clone', 'dodge', 'heal', 'inpaint', 'patch']);
    await drawn(page);
    const { bytes } = await exported(page);
    const ran = runs.erase;
    expect(ran).toBeGreaterThan(0);
    await openAgain(page);
    await idle(page);
    expect(Buffer.compare((await exported(page)).bytes, bytes)).toBe(0);
    expect(runs.erase).toBe(ran);
    await page.keyboard.press('v');
    await idle(page);
    expect(Buffer.compare((await exported(page)).bytes, bytes)).toBe(0);
  });
});

test('what was erased by a box before is as it was, made wider and smaller with the brush, and has no other mask to change', async ({
  page,
}) => {
  const { runs } = await openThings(page, { items: ['erase'] });
  const { stepId } = (await addLayer(page, 'layer:inpaint', {
    mask: 'rect',
    maskArea: { x: 0.65, y: 0.55, width: 0.16, height: 0.3 },
    fill: 'model',
  })) as { stepId: string };
  await idle(page);
  await keepPicture(page, 'before');
  const ran = runs.erase;
  await call(page, 'select', { photoId: null, id: stepId, same: null });
  await idle(page);
  const { column } = ui(page);
  await expect(column.getByText('Mask', { exact: true })).toHaveCount(0);
  await expect(column.locator('[data-open-mask]')).toHaveCount(0);
  await expect(page.getByTestId('brush-handles')).toHaveCount(0);
  await takeRetouch(page, 'erase');
  await idle(page);
  await keepPicture(page, 'taken');
  expect(await apart(page, 'before', 'taken')).toMatchObject({ count: 0 });
  expect(runs.erase).toBe(ran);

  await setLine(page, 'Brush size', 40);
  await stroke(page, SIZE, [
    [400, 270],
    [370, 270],
  ]);
  await expect.poll(() => runs.erase).toBe(ran + 1);
  await drawn(page);
  expect(await retouched(page)).toHaveLength(1);
  // Taken back in its middle: the ball is there again.
  await setLine(page, 'Brush size', 16);
  await page.keyboard.press('x');
  await press(page, SIZE, [440, 280]);
  await drawn(page);
  await keepPicture(page, 'smaller');
  const [ball] = await pixelsOf(page, 'smaller', [[440, 280]]);
  expect(ball[2]).toBeGreaterThan(150);
  expect(ball[0]).toBeLessThan(90);
});

test('the mask of a matte’s edge is there still', async ({ page }) => {
  await openThings(page, { items: ['erase'] });
  const { stepId } = (await addLayer(page, 'layer:decontaminate', {})) as {
    stepId: string;
  };
  await idle(page);
  await pickStep(page, stepId);
  await expect(
    ui(page).column.getByText('Mask', { exact: true }).first(),
  ).toBeVisible();
});
