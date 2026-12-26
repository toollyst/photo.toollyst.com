import type { Page } from '@playwright/test';

import { largeScene, steps, toolIds } from './add-sheet';
import { keepStage, offBy, pill } from './detail';
import { addLayer, box, call } from './engine/agent';
import { expect, openWithPicker, test, ui } from './fixtures';

/*
 * A large fill from around takes many seconds: it says how far it is, and
 * is stopped at once, the photo as it was before it was asked for. Nothing
 * else in the app waits for it.
 */

const idle = (page: Page) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 60_000,
  });

test('a large fill tells how far it is, and Stop leaves the photo as it was', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await expect(ui(page).stage).toBeVisible();
  await addLayer(page, 'layer:adjust', { exposure: 0.2 });
  await idle(page);
  await keepStage(page, 'before');
  await addLayer(page, 'layer:inpaint', {
    fill: 'texture',
    sample: 'all',
    mask: 'rect',
    maskArea: box(0.3, 0.3, 0.35, 0.3),
  });
  await expect(pill(page)).toBeVisible({ timeout: 30_000 });
  await expect(pill(page)).toContainText('Filling the area');
  await expect(pill(page)).toContainText(/\d+%/);
  // The smaller copy's fill is on the stage by then, though nothing of the
  // photo itself is done.
  await keepStage(page, 'filled');
  expect((await offBy(page, 'before', 'filled')).mean).toBeGreaterThan(0.5);

  await pill(page).getByRole('button', { name: 'Stop' }).click();
  await expect(pill(page)).toHaveCount(0, { timeout: 500 });
  expect(await toolIds(page)).toEqual(['layer:adjust']);
  // The worker is free: what it is asked next is answered at once.
  const asked = Date.now();
  await call(page, 'sample', { points: [{ x: 0.5, y: 0.5 }] });
  expect(Date.now() - asked).toBeLessThan(3000);
  await idle(page);
  await keepStage(page, 'after');
  expect((await offBy(page, 'before', 'after')).mean).toBe(0);
});

test('worked out again, Stop turns the fill off and keeps it', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await expect(ui(page).stage).toBeVisible();
  const { stepId } = await addLayer(page, 'layer:inpaint', {
    fill: 'texture',
    sample: 'all',
    mask: 'rect',
    maskArea: box(0.4, 0.4, 0.12, 0.12),
  });
  await idle(page);
  await call(page, 'set_values', {
    stepId,
    values: { maskArea: box(0.3, 0.3, 0.35, 0.3) },
  });
  await expect(pill(page)).toBeVisible({ timeout: 30_000 });
  await pill(page).getByRole('button', { name: 'Stop' }).click();
  await expect(pill(page)).toHaveCount(0, { timeout: 500 });
  const rows = await steps(page);
  expect(rows.map(({ toolId }) => toolId)).toEqual(['layer:inpaint']);
  expect(rows[0].hidden).toBe(true);
});
