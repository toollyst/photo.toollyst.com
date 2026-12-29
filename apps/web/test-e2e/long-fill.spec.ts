import type { Page } from '@playwright/test';

import { largeScene, type Row, steps, toolIds } from './add-sheet';
import { keepStage, offBy, pill } from './detail';
import { addLayer, box, call, exported, pasteFile } from './engine/agent';
import { openFromDisk } from './engine/on-disk';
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

test.describe('on a disk', () => {
  test.use({ diskProfile: true });

  /** Stops the fill as it is worked out anew: off, with all it is set to. */
  async function stopped(page: Page, was: Row) {
    await expect(pill(page)).toContainText('Filling the area', {
      timeout: 30_000,
    });
    await pill(page).getByRole('button', { name: 'Stop' }).click();
    await expect(pill(page)).toHaveCount(0, { timeout: 500 });
    const rows = await steps(page);
    expect(rows).toHaveLength(1);
    expect(rows[0].toolId).toBe('layer:inpaint');
    expect(rows[0].hidden).toBe(true);
    expect(rows[0].values).toEqual(was.values);
  }

  test('the work opened again, its project file and a copy are filled already; filled anew, Stop turns the fill off and keeps it', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await page.goto('/');
    await openFromDisk(page, await largeScene(page));
    await expect(ui(page).stage).toBeVisible();
    await addLayer(page, 'layer:inpaint', {
      fill: 'texture',
      sample: 'all',
      mask: 'rect',
      maskArea: box(0.4, 0.4, 0.15, 0.15),
      maskFeather: 3,
    });
    await idle(page);
    const [was] = await steps(page);
    expect(was.hidden).toBeFalsy();
    const project = await exported(page, { format: 'project' });
    // Kept once it rests, then the address opens it again: filled already.
    await page.waitForTimeout(1500);
    const again = async () => {
      await page.reload();
      await page.waitForFunction(() => '__photoE2E' in window);
    };
    await again();
    await expect(ui(page).stage).toBeVisible();
    await idle(page);
    expect((await steps(page))[0]).toEqual(was);
    // Without the fill it kept, it is filled anew.
    await page.evaluate(async () => {
      const id = location.pathname.split('/').at(-1) as string;
      const root = await navigator.storage.getDirectory();
      const works = await root.getDirectoryHandle('works');
      const work = await works.getDirectoryHandle(id);
      await work.removeEntry('answers', { recursive: true });
    });
    await again();
    await stopped(page, was);
    // Off is how the work is kept.
    await page.waitForTimeout(1500);
    await page.reload();
    await page.waitForFunction(() => '__photoE2E' in window);
    await expect(ui(page).stage).toBeVisible();
    await idle(page);
    const [kept] = await steps(page);
    expect(kept.hidden).toBe(true);
    expect(kept.values).toEqual(was.values);

    await call(page, 'close_photo', { photoId: null });
    await pasteFile(page, {
      name: 'fill.toollyst',
      mimeType: '',
      buffer: project.bytes,
    });
    await expect(ui(page).stage).toBeVisible();
    await idle(page);
    expect((await steps(page))[0].values).toEqual(was.values);
    await call(page, 'duplicate_photo', { photoId: null });
    await idle(page);
    const copied = await steps(page);
    expect(copied.map(({ hidden }) => !!hidden)).toEqual([false]);
  });
});
