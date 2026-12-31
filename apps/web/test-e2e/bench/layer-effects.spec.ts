import { call } from '../engine/agent';
import { openWithPicker, settle, test, ui } from '../fixtures';
import { largeScene } from '../screens/add-sheet';
import { followed, idle } from './followed';

/*
 * A shadow dragged on 24 MP by its point (docs/build/items/S-71.md): what
 * each move costs the window, and when the picture follows.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/layer-effects --project=bench
 */

test('a shadow dragged on 24 MP', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await idle(page, 120_000);
  await call(page, 'add_layer', {
    toolId: 'layer:shape',
    values: {
      shape: 'ellipse',
      placement: { x: 0.3, y: 0.3, width: 0.3, height: 0.3, rotation: 0 },
    },
  });
  const part = ui(page).column.getByRole('region', { name: 'Layer effects' });
  await part.getByRole('button', { name: 'Add an effect' }).click();
  await page.getByRole('menuitem', { name: 'Drop shadow' }).click();
  await settle(page);
  await followed(
    page,
    'S-71 a shadow, 24 MP',
    page.locator('[data-point]'),
    (share, photo) => [photo.width * 0.12 * share, photo.height * 0.1 * share],
  );
});
