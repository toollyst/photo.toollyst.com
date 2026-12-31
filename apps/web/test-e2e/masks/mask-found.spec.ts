import { addLayer, call, setValues } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { onScreen, type XY } from '../selection/area-draw';
import {
  apart,
  type Box,
  keepPicture,
  pixelsOf,
  stepsNow,
} from '../selection/area-work';
import { openThings, readThere, THINGS_SIZE } from '../selection/find';
import { edgeThere, selectArea } from '../selection/selection';
import { THINGS } from '../things';
import {
  addPart,
  brushShare,
  brushSize,
  documentNow,
  keepHeldMask,
  keepMask,
  maskInHand,
  masksApart,
  partNames,
  parts,
  rested,
  rowMask,
  rub,
  takeMask,
  undos,
  way,
} from './mask';
import { setEdge } from './refined';

/*
 * What is found for a layer's mask (docs/build/items/S-24.md): put together
 * with what is painted, kept as it was found whatever changes under it, and
 * found again only when that is asked for; a cutout painted on.
 */

const ALL = ['cutout', 'sky', 'depth', 'objects', 'people', 'erase'];
const SIZE = THINGS_SIZE;
const [W, H] = SIZE;
test('the sky, with paint, without the subject, where a gradient is: each value as worked out', async ({
  page,
}) => {
  await openThings(page, { items: ALL });
  await addLayer(page, 'layer:fill', { color: '#000000' });
  await addLayer(page, 'layer:fill', { color: '#ffffff' });
  await rested(page);
  await takeMask(page);
  // A fill has the photo under it to look in, not itself: nothing is asked.
  await addPart(page, 'sky');
  await expect(parts(page)).toHaveCount(1);
  await rested(page);
  await brushSize(page, 100);
  await brushShare(page, 'Softness', 0);
  await brushShare(page, 'Strength', 50);
  await way(page, 'show').click();
  await rub(page, SIZE, [
    [300, 280],
    [320, 280],
  ]);
  await addPart(page, 'linear', 'intersect');
  await expect(parts(page)).toHaveCount(3);
  await rested(page);
  expect(await partNames(page)).toEqual(['Sky', 'Brush', 'Linear gradient']);
  // The gradient: all of it at 35 % of the height, none at 65 %.
  const line = (y: number) => {
    const t = Math.min(1, Math.max(0, (0.65 - (y + 0.5) / H) / 0.3));
    return t;
  };
  await keepPicture(page, 'made');
  const spots: [XY, number][] = [
    [[300, 40], 1],
    [[300, 180], 1],
    [[310, 240], 0.5],
    [[310, 250], 0.5],
    [[500, 300], 0],
  ];
  const got = await pixelsOf(
    page,
    'made',
    spots.map(([spot]) => spot),
  );
  for (const [i, [[, y], much]] of spots.entries()) {
    const value = Math.round(255 * much * line(y));
    expect(
      Math.abs(got[i][0] - value),
      `${spots[i][0]}: ${got[i][0]}`,
    ).toBeLessThanOrEqual(1);
  }
  const edits = await undos(page);
  await parts(page).last().locator('[data-op="subtract"]').click();
  await expect.poll(() => undos(page)).toBe(edits + 1);
  await page.keyboard.press('ControlOrMeta+z');
  await rested(page);
  await keepPicture(page, 'back');
  expect(await apart(page, 'made', 'back')).toMatchObject({ count: 0 });
});

test('the photo’s light dragged to its end and back, the found parts and their refining are as they were and no model runs; asked for, it does once', async ({
  page,
}) => {
  const models = await openThings(page, { items: ALL });
  const light = (await addLayer(page, 'layer:exposure', {})) as {
    stepId: string;
  };
  await addLayer(page, 'layer:adjust', { exposure: -60 });
  await rested(page);
  await takeMask(page);
  await addPart(page, 'sky');
  await addPart(page, 'subject', 'subtract');
  await expect(parts(page)).toHaveCount(2);
  await maskInHand(page).locator('[data-mask-refine]').click();
  await setEdge(page, 'Soften edge', 6);
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  await expect(maskInHand(page)).toBeVisible();
  await expect(parts(page)).toHaveCount(3);
  await rested(page);
  await keepHeldMask(page, 'first');
  const { subject, sky } = models.runs;
  expect([subject, sky]).toEqual([1, 1]);
  for (const exposure of [2, -2, 0]) {
    await setValues(page, light.stepId, { exposure });
    await rested(page);
    await keepHeldMask(page, 'then');
    expect((await masksApart(page, 'first', 'then')).most).toBe(0);
  }
  expect(models.runs).toMatchObject({ subject, sky });
  // Asked for in a photo that has changed since: once, and only then.
  await setValues(page, light.stepId, { exposure: 1 });
  await rested(page);
  expect(models.runs).toMatchObject({ subject, sky });
  await parts(page).first().locator('[aria-pressed]').first().click();
  await page.locator('[data-find-again]').click();
  await expect.poll(() => models.runs.sky).toBe(sky + 1);
  await rested(page);
  expect(models.runs).toMatchObject({ subject, sky: sky + 1 });
});

test('a thing found is the same found again after a crop', async ({ page }) => {
  await openThings(page, { items: ALL });
  await addLayer(page, 'layer:adjust', { exposure: -60 });
  await rested(page);
  await takeMask(page);
  await addPart(page, 'select-object');
  await readThere(page);
  await page.mouse.click(...(await onScreen(page, SIZE, THINGS.ball.at)));
  // It is in: the mask tool is back in hand.
  await expect(maskInHand(page)).toBeVisible();
  await expect(parts(page)).toHaveCount(1);
  await rested(page);
  await addLayer(page, 'layer:crop', {
    area: { x: 0.5, y: 0.4, width: 0.5, height: 0.6 },
  });
  await rested(page);
  await keepPicture(page, 'cropped');
  await rowMask(page, /^Mask of/).click();
  await parts(page).first().locator('[aria-pressed]').first().click();
  await page.locator('[data-find-again]').click();
  await rested(page);
  await keepPicture(page, 'again');
  const { most } = await apart(page, 'cropped', 'again');
  // The same ball: its edge a step apart at most, as it is asked in another picture.
  const [ball] = await pixelsOf(page, 'again', [[140, 120]]);
  expect(ball[2]).toBeLessThan(150);
  expect(most ?? 0).toBeLessThan(160);
});

test('a person taken from a text’s mask is before it; moved, they stay where they are and no model runs', async ({
  page,
}) => {
  const models = await openThings(page, { items: ALL });
  const text = (await addLayer(page, 'layer:text', {
    text: 'HHHHHHHHHHHH',
    color: '#ffcc00',
    position: 'free',
    placement: { x: 0.02, y: 0.4, width: 0.9, height: 0.2, rotation: 0 },
  })) as { stepId: string };
  await rested(page);
  await takeMask(page);
  await addPart(page, 'subject', 'subtract');
  await expect(parts(page)).toHaveCount(1);
  await rested(page);
  const yellowIn = (name: string, box: Box) =>
    page.evaluate(
      ({ name, box }) => {
        const picture = (
          window as unknown as { __pictures: Record<string, ImageData> }
        ).__pictures[name];
        let count = 0;
        for (let y = box[1]; y < box[3]; y++) {
          for (let x = box[0]; x < box[2]; x++) {
            const i = (y * picture.width + x) * 4;
            const [r, g, b] = picture.data.slice(i, i + 3);
            if (r > 240 && g > 180 && b < 60) count++;
          }
        }
        return count;
      },
      { name, box },
    );
  // The red of the person: left of the shirt.
  const red: Box = [62, 100, 98, 340];
  const beside: Box = [260, 100, 420, 340];
  await keepPicture(page, 'behind');
  expect(await yellowIn('behind', red)).toBe(0);
  expect(await yellowIn('behind', beside)).toBeGreaterThan(500);
  // A bit of it hidden by hand, right of the person, goes along with it.
  await way(page, 'hide').click();
  await brushSize(page, 40);
  await brushShare(page, 'Softness', 0);
  await rub(page, SIZE, [
    [340, 160],
    [340, 240],
  ]);
  await rested(page);
  await maskInHand(page).locator('[data-mask-refine]').click();
  await setEdge(page, 'Soften edge', 2);
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  await rested(page);
  const runs = { ...models.runs };
  await page.keyboard.press('Escape');
  await setValues(page, text.stepId, {
    placement: { x: 0.02, y: 0.6, width: 0.9, height: 0.2, rotation: 0 },
  });
  await page.waitForTimeout(800);
  await rested(page);
  await keepPicture(page, 'moved');
  expect(await yellowIn('moved', red)).toBe(0);
  const gap: Box = [328, 246, 352, 312];
  expect(await yellowIn('moved', gap)).toBe(0);
  expect(await yellowIn('moved', [372, 246, 420, 312])).toBeGreaterThan(300);
  expect(models.runs).toEqual(runs);
});

test('the background cut away by the model, painted on three times without a rest: all three stay, and only there it is back', async ({
  page,
}) => {
  const models = await openThings(page, { items: ALL });
  await ui(page)
    .column.getByRole('button', { name: 'Cut out the subject' })
    .click();
  await expect
    .poll(async () => (await stepsNow(page)).length, { timeout: 20_000 })
    .toBe(1);
  await rested(page);
  await keepPicture(page, 'cut');
  const before = await undos(page);
  await page.locator('[data-paint-cutout]').click();
  await expect(maskInHand(page)).toBeVisible();
  // What it cut away shows through the cover.
  await expect(way(page, 'show')).toHaveAttribute('aria-pressed', 'true');
  await brushSize(page, 30);
  await brushShare(page, 'Softness', 0);
  for (const y of [190, 210, 230]) {
    await rub(page, SIZE, [
      [120, y],
      [180, y],
    ]);
  }
  await expect.poll(() => undos(page)).toBe(before + 3);
  await rested(page);
  await keepPicture(page, 'painted');
  const back = await apart(page, 'cut', 'painted', [102, 172, 198, 248]);
  expect(back.count).toBeGreaterThan(1500);
  // The rest as it was cut, to a step of 255.
  expect(back.outsideMost).toBeLessThanOrEqual(1);
  const [shirt] = await pixelsOf(page, 'painted', [[150, 210]]);
  expect(shirt).toEqual([30, 140, 60, 255]);
  expect(models.runs.subject).toBe(1);
  for (const left of [2, 1, 0]) {
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => undos(page)).toBe(before + left);
  }
  await rested(page);
  await keepPicture(page, 'undone');
  expect(await apart(page, 'cut', 'undone')).toMatchObject({ count: 0 });
});

test('taken in hand and put down, a cutout by its model is as it was', async ({
  page,
}) => {
  await openThings(page, { items: ALL });
  await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:cutout',
    values: null,
    layerId: null,
  });
  await rested(page);
  const before = await documentNow(page);
  await rowMask(page, /^Mask of/).click();
  await expect(maskInHand(page)).toBeVisible();
  await page.waitForTimeout(800);
  await page.keyboard.press('Escape');
  await expect(maskInHand(page)).toHaveCount(0);
  expect(await documentNow(page)).toBe(before);
});

test('sky and a rectangle selected together, “Adjust only here” has them as two parts, drawn as the selection is', async ({
  page,
}) => {
  await openThings(page, { items: ALL });
  await selectArea(page, { kind: 'sky' });
  await selectArea(page, {
    kind: 'rect',
    xy: [0.5, 0.4, 0.3, 0.4],
    how: 'add',
  });
  await edgeThere(page);
  await keepMask(page, 'selected');
  await ui(page).column.locator('[data-work="adjust"]').first().click();
  await rested(page);
  await rowMask(page, /^Mask of/).click();
  await expect(parts(page)).toHaveCount(2);
  expect(await partNames(page)).toEqual(['Sky', 'Rectangle']);
  await keepHeldMask(page, 'back');
  const { most, sum } = await masksApart(page, 'selected', 'back');
  expect(sum).toBeGreaterThan(W * H * 0.5);
  expect(most).toBeLessThanOrEqual(1);
});
