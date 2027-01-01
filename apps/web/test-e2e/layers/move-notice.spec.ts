import type { Page } from '@playwright/test';
import { undoOnce } from '../color/develop';
import { addLayer, call, openImage, setValues, start } from '../engine/agent';
import { expect, photo, settle, stubCutoutModel, test, ui } from '../fixtures';
import { parts, takeMask } from '../masks/mask';
import { chooseDistagon, lensProfile, serveLenses } from '../photo/lens/lens';
import { addByTyping } from '../screens/add-sheet';
import { openGroup, openValues } from '../screens/column';

/*
 * What is laid over a photo goes with it; where it can't, the person is
 * told, as it comes on and as it goes (docs/build/items/S-15.md, unit 1).
 */

const moved = (page: Page) =>
  page.getByText('What is on the photo may have moved');
const level = (page: Page) =>
  page.getByText(/^Its frame doesn’t lean with the photo/);

/** Nothing was said, once what could be was drawn. */
async function quiet(page: Page) {
  await settle(page);
  await page.waitForTimeout(300);
  await expect(moved(page)).toHaveCount(0);
  await expect(level(page)).toHaveCount(0);
}
/** It was said, once; put away for the next. */
async function said(page: Page, what = moved(page)) {
  await expect(what).toHaveCount(1);
  const close = page.locator('[data-slot="toast-close"]');
  // One may be on its way in, or out by itself, as it is pressed.
  await expect(async () => {
    if (await close.count()) await close.first().click({ timeout: 1000 });
    expect(await close.count()).toBe(0);
  }).toPass();
}

const lookAtPhoto = (page: Page) =>
  call(page, 'select', { photoId: null, id: 'source', same: null });
const shape = (page: Page) =>
  addLayer(page, 'layer:shape', {
    shape: 'rect',
    placement: { x: 0.6, y: 0.2, width: 0.2, height: 0.2, rotation: 0 },
  });

test('it says so once, as it comes on and as it goes: a perspective crop, a trim, a squeeze, a product frame', async ({
  page,
}) => {
  // Each notice is waited out before the next.
  test.setTimeout(60_000);
  await stubCutoutModel(page);
  await start(page);
  await openImage(page, photo('photo.png', 900, 600));
  await shape(page);
  await quiet(page);
  for (const [toolId, values] of [
    [
      'layer:perspective-crop',
      {
        top: { x1: 0.1, y1: 0.1, x2: 0.9, y2: 0 },
        bottom: { x1: 0, y1: 0.9, x2: 1, y2: 1 },
      },
    ],
    ['layer:trim', { by: 'top-left' }],
    ['layer:content-aware-scale', { width: 80 }],
    ['layer:framing', {}],
  ] as const) {
    const { stepId } = await addLayer(page, toolId, values);
    await said(page);
    await call(page, 'set_hidden', {
      photoId: null,
      id: stepId as string,
      hidden: true,
    });
    await said(page);
    await call(page, 'remove', { photoId: null, id: stepId as string });
    await quiet(page);
  }
});

test('so do the lens’s profile, its row and the panel put back, and a wide angle from the Add sheet', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await serveLenses(page);
  await start(page);
  await openImage(page, photo('photo.png', 900, 600));
  await shape(page);
  await lookAtPhoto(page);
  await quiet(page);
  await chooseDistagon(page);
  await said(page);
  // Off, and on again: the lens chosen before.
  for (let press = 0; press < 2; press++) {
    await lensProfile(page).click();
    await said(page);
  }
  const { layerRows, column } = ui(page);
  /** The eye of a step's row: off, then on. */
  const eye = async (name: string) => {
    const row = layerRows.filter({ hasText: name });
    await row.getByRole('button').first().click();
    for (const press of ['Hide', 'Show']) {
      await row.getByRole('button', { name: press, exact: true }).click();
      await said(page);
    }
  };
  await eye('Lens correction');
  await lookAtPhoto(page);
  await column.getByRole('button', { name: 'Reset values' }).click();
  await said(page);

  await addByTyping(page, 'Adaptive wide angle');
  await said(page);
  await eye('Adaptive wide angle');
  await quiet(page);
});

test('a slider of the lens says it once as it leaves 0, and its group as it goes back', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo('photo.png', 900, 600));
  await shape(page);
  await lookAtPhoto(page);
  await openValues(page);
  await openGroup(page, 'Perspective');
  const vertical = ui(page).column.getByRole('spinbutton', {
    name: 'Vertical perspective',
    exact: true,
  });
  await vertical.fill('12');
  await said(page);
  await vertical.fill('20');
  await quiet(page);
  await ui(page)
    .column.getByRole('region', { name: 'Perspective', exact: true })
    .getByRole('button', { name: 'Reset perspective settings' })
    .click();
  await said(page);
  await undoOnce(page);
  await quiet(page);
});

test('what stays where it was, or is on nothing, is not spoken of', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo('photo.png', 900, 600));
  await addLayer(page, 'layer:adjust', { exposure: 1 });
  const corners = await addLayer(page, 'layer:perspective-crop', {
    top: { x1: 0.1, y1: 0.1, x2: 0.9, y2: 0 },
  });
  expect(corners.stepId).toBeTruthy();
  await quiet(page);
  await shape(page);
  await addLayer(page, 'layer:crop', {
    area: { x: 0.2, y: 0, width: 0.8, height: 1 },
  });
  await call(page, 'straighten', { photoId: null, by: 'right' });
  const turn = await addLayer(page, 'layer:transform', { angle: 5 }).catch(
    () => null,
  );
  void turn;
  await quiet(page);
});

test('a crop under a product photo frame is spoken of once, and a layer that works in a frame by its name when the photo leans', async ({
  page,
}) => {
  await stubCutoutModel(page);
  await start(page);
  await openImage(page, photo('photo.png', 900, 600));
  await addLayer(page, 'layer:framing', {});
  await shape(page);
  const crop = await addLayer(page, 'layer:crop', {
    area: { x: 0.1, y: 0, width: 0.9, height: 1 },
  });
  await said(page);
  await setValues(page, crop.stepId as string, {
    area: { x: 0.2, y: 0, width: 0.8, height: 1 },
  });
  await quiet(page);

  await openImage(page, photo('two.png', 900, 600));
  await addLayer(page, 'layer:blur', {
    scope: 'inside',
    area: { x: 0.2, y: 0.2, width: 0.3, height: 0.3 },
  });
  const turn = await addLayer(page, 'layer:transform', { angle: 5 });
  await expect(level(page)).toContainText('Blur');
  await said(page, level(page));
  await setValues(page, turn.stepId as string, { angle: 6 });
  await quiet(page);
});

test('a mask that leans with the photo is moved, sized and turned by its own box, and is level again with it', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo('photo.png', 900, 600));
  const { stepId } = await addLayer(page, 'layer:adjust', {
    exposure: -60,
    mask: 'ellipse',
    maskArea: { x: 0.3, y: 0.3, width: 0.3, height: 0.4 },
    maskFeather: 0,
  });
  const turn = await addLayer(page, 'layer:transform', { angle: 12 });
  await call(page, 'select', {
    photoId: null,
    id: stepId as string,
    same: null,
  });
  await takeMask(page);
  await parts(page).locator('[aria-pressed]').first().click();
  const box = ui(page).stage.getByRole('button', {
    name: /Part of the mask/,
  });
  await expect(box).toBeVisible();
  await settle(page);
  const leans = () =>
    box.evaluate((each) => {
      const { a, b } = new DOMMatrix(getComputedStyle(each).transform);
      return (Math.atan2(b, a) * 180) / Math.PI;
    });
  expect(await leans()).toBeCloseTo(12, 1);
  const values = async () =>
    JSON.stringify(
      await call(
        page,
        'get_photo',
        { photoId: null, detail: stepId as string },
        'ask',
      ),
    );
  const before = await values();
  const from = await box.boundingBox();
  if (!from) throw new Error('not laid out');
  const [x, y] = [from.x + from.width / 2, from.y + from.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 40, y + 10, { steps: 4 });
  await page.mouse.up();
  await expect.poll(values).not.toBe(before);
  const to = await box.boundingBox();
  expect(Math.abs((to?.x ?? 0) - from.x - 40)).toBeLessThan(3);
  await undoOnce(page);
  await expect.poll(values).toBe(before);
  await setValues(page, turn.stepId as string, { angle: 0 });
  await expect.poll(values).toContain('"mask":"ellipse"');
  await expect.poll(leans).toBeCloseTo(0, 5);
});
