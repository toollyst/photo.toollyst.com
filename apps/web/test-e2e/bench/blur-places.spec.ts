import type { Locator, Page } from '@playwright/test';
import { startWithEveryModel } from '../engine/models/every-model';
import { openWithPicker, test, ui } from '../fixtures';
import { blurred, grip, middle } from '../photo/blur';
import { largeScene } from '../screens/add-sheet';
import { followed, idle } from './followed';

/*
 * A blur's places dragged on a 24 MP photo (docs/build/items/S-16.md,
 * criterion 14): what a move costs the window, that the handle stays under
 * the pointer, and how long the picture takes to follow, a way at a time.
 * Not a test: it takes long and is run by hand, alone on the machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/blur-places --project=bench -g iris
 */

test.beforeEach(() => test.setTimeout(400_000));

const WAIT = 240_000;

type Way = {
  values: Record<string, unknown>;
  handle: (page: Page) => Locator;
};

const WAYS: Record<string, Way> = {
  'tilt-shift': { values: { radius: 2 }, handle: middle },
  iris: { values: { radius: 2 }, handle: middle },
  field: {
    values: {
      radius: 2,
      pins: [
        { x: 0.5, y: 0.5, blur: 0 },
        { x: 0.8, y: 0.3, blur: 100 },
      ],
    },
    handle: (page) => ui(page).stage.getByRole('button', { name: /^Pin 1:/ }),
  },
  motion: {
    values: { distance: 5 },
    handle: (page) => grip(page, 'Motion: way and distance'),
  },
  spin: { values: { spin: 10 }, handle: middle },
  zoom: { values: { zoom: 15 }, handle: middle },
  path: {
    values: { distance: 5 },
    handle: (page) => page.locator('[data-point="0-1"]'),
  },
};

for (const [method, { values, handle }] of Object.entries(WAYS)) {
  test(`${method} follows the hand on 24 MP`, async ({ page }) => {
    await page.goto('/');
    await openWithPicker(page, [await largeScene(page)]);
    await idle(page);
    await blurred(page, null, { method, ...values });
    await idle(page, WAIT);
    await followed(
      page,
      method,
      handle(page),
      (share, { width, height }) => [
        Math.sin(share * 11) * width * 0.1,
        share * height * 0.12,
      ],
      { wait: WAIT },
    );
  });
}

test('depth: its bar and what it shows on 24 MP', async ({ page }) => {
  await startWithEveryModel(page, { items: ['depth'], nearness: 'b' });
  await openWithPicker(page, [await largeScene(page)]);
  await idle(page);
  await blurred(page, null, { method: 'depth', radius: 2, focalDepth: 30 });
  await idle(page, WAIT);
  await followed(
    page,
    'the range of a blur by depth',
    page.locator('[data-handle="focus-high"]'),
    (share) => [Math.sin(share * 6) * 60, 0],
    { wait: WAIT },
  );
});
