import type { Page } from '@playwright/test';
import { own, SIZE, takeOther } from '../design/pen-finger';
import { addLayer, call, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  stubPaper,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { retouched } from '../retouch/retouch';
import { openValues } from '../screens/column';
import { blank } from '../selection/area-draw';
import { hand } from '../selection/area-finger';
import { blended, handleAt, opened, stepsAt } from './blend-pace';

/*
 * One layer drawn many times over, by a finger, for the tablet's and the
 * phone's tests (docs/build/items/S-56.md).
 */

async function withStar(page: Page, path: string) {
  await stubPaper(page);
  await start(page, path);
  await blank(page, ...SIZE);
  await expect(ui(page).stage).toBeVisible();
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
    timeout: 15_000,
  });
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'star',
    fill: '#e02020',
    stroke: '#111111',
    strokeWidth: 1,
    placement: { x: 0.1, y: 0.1, width: 0.1, height: 0.15, rotation: 0 },
  });
  const id = String(stepId);
  await call(page, 'select', { photoId: null, id, same: null });
  await settle(page);
  return id;
}

const fits = async (page: Page, where: string) => {
  await settle(page);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, where);
  expect(await wrappedLabels(page), where).toEqual([]);
};

const kindsNow = async (page: Page) =>
  (await retouched(page)).map(({ kind }) => kind);

export function reuseByFinger() {
  test('a finger sprays copies, and changes them', async ({ page }) => {
    await withStar(page, '/');
    const finger = await hand(page);
    const { drag, on } = finger;
    await on(
      ui(page)
        .editor.getByRole('button', { name: 'Brush', exact: true })
        .first(),
    );
    await takeOther(page, finger, 'Spray copies');
    await fits(page, 'the sprayer');
    await expectFingerSized({
      options: own(page).locator('button:visible:not([style])'),
    });
    await drag([
      [150, 250],
      [450, 250],
    ]);
    const count = async () =>
      (
        (await retouched(page)).find(({ kind }) => kind === 'symbols')?.values
          .instances as unknown[] | undefined
      )?.length ?? 0;
    await expect.poll(count).toBeGreaterThan(3);
    const was = await count();
    await on(own(page).locator('[data-way="remove"]'));
    await drag([
      [120, 250],
      [480, 250],
    ]);
    await expect.poll(count).toBeLessThan(was);
  });

  test('in Korean every word of copies and repeats stands in one line', async ({
    page,
  }) => {
    const id = await withStar(page, '/ko');
    const { column } = ui(page);
    const press = async (feature: string) => {
      await openValues(page);
      await column.locator(`[data-feature="${feature}"]`).click();
    };
    await press('linked-copy');
    await expect.poll(() => kindsNow(page)).toContain('instance');
    await openValues(page);
    await column.locator('[data-nine-slice]').click();
    await fits(page, 'a linked copy');
    await call(page, 'select', { photoId: null, id, same: null });
    await press('repeat-layer');
    await expect.poll(() => kindsNow(page)).toContain('repeat');
    await openValues(page);
    for (const way of ['grid', 'mirror', 'radial']) {
      await column.locator(`[data-way="${way}"]`).click();
      await fits(page, way);
    }
    await call(page, 'select', { photoId: null, id, same: null });
    await page.keyboard.press('Shift+S');
    for (const way of [
      'shift',
      'scrunch',
      'size',
      'spin',
      'stain',
      'screen',
      'remove',
      'spray',
    ]) {
      await own(page).locator(`[data-way="${way}"]`).click();
      await fits(page, way);
    }
  });

  test('a finger makes a pattern, changes it where it repeats and fills with it', async ({
    page,
  }) => {
    const id = await withStar(page, '/ko');
    const { on } = await hand(page);
    const { column } = ui(page);
    const bar = page.locator('[data-pattern-bar]');
    await openValues(page);
    await on(column.locator('[data-feature="make-pattern"]'));
    await expect(page.locator('[data-pattern-ground]')).toBeVisible();
    await fits(page, 'a pattern changed');
    await expectFingerSized({ done: bar.getByRole('button') });
    await on(bar.getByRole('button'));
    await expect(bar).toBeHidden();
    // Where it is found is said, over the values of a small screen for a while.
    const said = page.locator('[data-slot="toast"]');
    await on(said.locator('button'));
    await expect(said).toHaveCount(0);
    await call(page, 'select', { photoId: null, id, same: null });
    await openValues(page);
    await on(column.locator('[data-kind="pattern"]'));
    const patterns = column.locator('[data-pattern]:visible');
    await expect(patterns).toHaveCount(11);
    await on(patterns.last());
    await expect(column.locator('[data-edit-pattern]')).toBeVisible();
    await fits(page, 'the patterns');
    await expectFingerSized({ patterns });
  });

  test('in Korean every word of a blend and of things on a line stands in one line', async ({
    page,
  }) => {
    const id = await withStar(page, '/ko');
    const { column } = ui(page);
    const second = await addLayer(page, 'layer:shape', {
      shape: 'star',
      fill: '#2040e0',
      placement: { x: 0.7, y: 0.1, width: 0.1, height: 0.15, rotation: 0 },
    });
    const line = await addLayer(page, 'layer:path', {
      path: [
        {
          closed: false,
          points: [
            { x: 0, y: 0 },
            { x: 1, y: 1 },
          ],
        },
      ],
      placement: { x: 0.1, y: 0.4, width: 0.8, height: 0.4, rotation: 0 },
    });
    const to = String(second.stepId);
    await call(page, 'blend', {
      photoId: null,
      from: id,
      to,
      count: 4,
      live: { spacing: 'steps', spine: String(line.stepId) },
    });
    await call(page, 'select', { photoId: null, id, same: null });
    await openValues(page);
    await expect(column.locator('[data-blend]')).toHaveCount(3);
    for (const way of ['smooth', 'distance', 'steps']) {
      await column.locator(`[data-way="${way}"]`).click();
      await fits(page, way);
    }
    await expectFingerSized({
      gather: column.locator('[data-gather]'),
      handles: page.locator('[data-pace]'),
    });
    await column.locator('[data-blend="release"]').click();
    await call(page, 'arrange', {
      photoId: null,
      ids: [id, to],
      how: 'path',
      within: null,
      gap: null,
      columns: null,
      align: null,
      radius: null,
      start: null,
      turn: null,
      path: String(line.stepId),
    });
    await openValues(page);
    await expect(column.locator('[data-off-path]')).toBeVisible();
    await fits(page, 'things on a line');
    await expectFingerSized({ off: column.locator('[data-off-path]') });
  });

  test('a finger gathers the steps of a blend at an end', async ({ page }) => {
    await opened(page);
    const { steps } = await blended(page);
    const { drag, spot } = await hand(page);
    const [from, to] = [await spot(0, 0), await spot(...SIZE)];
    const start = await handleAt(page, 'start');
    const end = await handleAt(page, 'end');
    const [was] = await stepsAt(page, steps);
    await drag(
      [start, end].map(({ x, y }): [number, number] => [
        ((x - from.x) / (to.x - from.x)) * SIZE[0],
        ((y - from.y) / (to.y - from.y)) * SIZE[1],
      ]),
    );
    await expect
      .poll(async () => (await stepsAt(page, steps))[0].x)
      .toBeGreaterThan(was.x + 40);
  });
}
