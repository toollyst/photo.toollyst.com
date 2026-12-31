import type { Page } from '@playwright/test';

import { call } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { FIT_NAMES, fitPart, openRoom, ROOMS } from '../photo/cut-out';
import { landscape, openSkies, openSkyScreen, skyPart } from '../photo/sky';
import { largeScene } from '../screens/add-sheet';
import { onPhoto, openValues, pickStep } from '../screens/column';
import { followed, idle } from './followed';
import { MOVES, moves } from './moves';

/*
 * A new sky in 24 MP, and a figure fitted to a 24 MP photo
 * (docs/build/items/S-33.md): how long the sky takes to be there, and what
 * a move costs the window as it is dragged and as its values are. Not a
 * test: run by hand, alone on the machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/sky --project=bench
 */

test.beforeEach(() => test.setTimeout(400_000));

const tell = (what: string, { half, most, worst }: Record<string, number>) =>
  console.log(
    `S-33 ${what}: a move ${half.toFixed(1)} ms, ${most.toFixed(1)} at 95%, ${worst.toFixed(1)} at most`,
  );

/** A slider of a part, dragged over most of its way. */
async function slid(page: Page, name: string, slider: string) {
  const thumb = ui(page).column.getByRole('slider', { name: slider }).first();
  await thumb.scrollIntoViewIfNeeded();
  const box = await thumb.locator('xpath=..').boundingBox();
  if (!box) throw new Error('no slider');
  const from: [number, number] = [
    box.x + box.width / 2,
    box.y + box.height / 2,
  ];
  tell(name, await moves(page, from, (i) => [(i / MOVES) * 60, 0]));
  const letGo = Date.now();
  await page.mouse.up();
  await idle(page);
  console.log(`S-33 ${name}: drawn whole ${Date.now() - letGo} ms after`);
}

test('a sky in 24 MP', async ({ page }) => {
  const { skies } = await openSkies(page, {
    photo: landscape({ width: 6000, height: 4000 }),
    skies: [landscape({ name: 'sunset.png', width: 6000, height: 4000 })],
  });
  await idle(page);
  const screen = await openSkyScreen(page);
  const pressed = Date.now();
  await screen.locator(`[data-reference="${skies[0]}"]`).click();
  await openValues(page);
  await expect(skyPart(page)).toBeVisible({ timeout: 120_000 });
  console.log(`S-33 the sky: in after ${Date.now() - pressed} ms`);
  await idle(page);
  console.log(`S-33 the sky: drawn whole after ${Date.now() - pressed} ms`);
  const at = await onPhoto(page, 0.5, 0.15);
  tell(
    'the sky dragged',
    await moves(page, [at.x, at.y], (i) => [i, Math.sin(i / 8) * 20]),
  );
  await page.mouse.up();
  await idle(page);
  await slid(page, 'its brightness', 'Brightness');
  await slid(page, 'the light under it', 'Brightness of the light');
});

test('a figure on 24 MP', async ({ page }) => {
  await openRoom(page, ROOMS[0]);
  const [figure] = (await call(page, 'list_photos', {})).photos as {
    photoId: string;
  }[];
  const large = await largeScene(page);
  await call(page, 'open_image', {
    name: large.name,
    mimeType: large.mimeType,
    data: large.buffer.toString('base64'),
    photoId: null,
  });
  const { stepId } = await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:image',
    values: {
      photos: [figure.photoId],
      placement: { x: 0.35, y: 0.3, width: 0.3, height: 0.6, rotation: 0 },
    },
    layerId: null,
  });
  await pickStep(page, stepId as string);
  await idle(page);
  const part = await fitPart(page);
  const pressed = Date.now();
  await part.getByRole('button', { name: 'All at once' }).click();
  await idle(page);
  console.log(`S-33 fitted: drawn whole after ${Date.now() - pressed} ms`);
  await part.getByRole('switch', { name: FIT_NAMES[4] }).click();
  await idle(page);
  await followed(
    page,
    'the shadow',
    ui(page).editor.getByRole('button', { name: 'Where the shadow ends' }),
    (share, { width, height }) => [
      share * width * 0.2,
      Math.sin(share * 6) * height * 0.05,
    ],
  );
  await slid(page, 'its colors', 'Strength');
});
