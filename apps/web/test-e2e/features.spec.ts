import type { Page } from '@playwright/test';

import { scene, steps, toolIds } from './add-sheet';
import {
  callTool,
  expect,
  expectNoCutText,
  openWithPicker,
  settle,
  stubPaper,
  test,
  ui,
  wrappedLabels,
} from './fixtures';

/*
 * What can be done with what is selected, by name, in the column
 * (docs/build/items/S-01.md): what it lists for each thing, that a press
 * does it or says why not, once, and the way of a feature that asks for
 * something first.
 */

const auto = async (
  page: Page,
  name: string,
  args: Record<string, unknown>,
) => {
  const result = await callTool(page, name, args, 'auto');
  if (result.isError) throw new Error(result.text);
  return result;
};
const add = (page: Page, toolId: string, values: unknown = null) =>
  auto(page, 'add_layer', { photoId: null, toolId, values, layerId: null });
const box = (x: number, y: number, side = 0.2) => ({
  placement: { x, y, width: side, height: side, rotation: 0 },
});

const column = (page: Page) => page.locator('[data-column]');
const feature = (page: Page, id: string) =>
  column(page).locator(`[data-feature="${id}"]`);
const listed = (page: Page) =>
  column(page)
    .locator('[data-feature]')
    .evaluateAll((all) => all.map((each) => each.getAttribute('data-feature')));
const toasts = (page: Page) => page.locator('[data-slot="toast"]');
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');

/** Selects those of the shapes on the photo, at the middle of each box. */
async function pick(page: Page, ...at: [x: number, y: number][]) {
  const { stage } = ui(page);
  const photo = await stage.boundingBox();
  if (!photo) throw new Error('no photo');
  for (const [index, [x, y]] of at.entries()) {
    await stage.click({
      position: { x: photo.width * x, y: photo.height * y },
      modifiers: index ? ['Shift'] : [],
    });
  }
}

test('lists what works on what is selected, and what else that could be', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [
    scene(640, 400, 'one.png'),
    scene(640, 400, 'two.png'),
    scene(640, 400, 'three.png'),
  ]);
  // The photo: Auto before its values and nowhere else.
  expect(await listed(page)).toEqual([
    'auto-settings',
    'lens-profile',
    'add-artboard',
    'stamp',
  ]);
  await add(page, 'layer:shape', { ...box(0.1, 0.1), strokeWidth: 4 });
  expect(await listed(page)).toEqual(
    expect.arrayContaining(['to-path', 'outline-stroke', 'rasterize']),
  );
  expect(await listed(page)).not.toContain('auto-settings');
  expect(await listed(page)).not.toContain('add-artboard');
  await add(page, 'layer:text', { text: 'Hello' });
  expect(await listed(page)).toContain('text-to-shapes');
  expect(await listed(page)).not.toContain('to-path');
  await add(page, 'layer:shape', box(0.6, 0.1));
  await pick(page, [0.2, 0.2], [0.7, 0.2]);
  await expect(column(page).getByRole('heading', { level: 2 })).toHaveText(
    '2 selected',
  );
  const both = await listed(page);
  expect(both).toEqual(
    expect.arrayContaining(['compound-path', 'merge', 'live-blend']),
  );
  expect(both).not.toContain('rasterize');

  // An agent's area is no target: nothing here draws it yet.
  await auto(page, 'select_area', {
    photoId: null,
    area: { kind: 'all' },
  }).catch(() => {});
  await expect(
    column(page).getByText('Selection', { exact: true }),
  ).toHaveCount(0);

  // The other targets from the title, what is selected staying selected.
  await column(page).getByRole('button', { name: '2 selected' }).click();
  await page.getByRole('menuitem', { name: '3 open photos' }).click();
  expect(await listed(page)).toEqual(['match-exposure']);
  await expect(feature(page, 'match-exposure')).toHaveText(
    'Match exposure on 2 photos',
  );
  await column(page).getByRole('button', { name: '3 open photos' }).click();
  await page.getByRole('menuitem', { name: '2 selected' }).click();
  expect(await listed(page)).toEqual(both);
});

test('a press does it, one undo each: the photo, a shape, a layer, several', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [scene()]);

  // The photo's own Auto: sliders to change by hand.
  await feature(page, 'auto-settings').click();
  await expect.poll(async () => (await steps(page)).length).toBeGreaterThan(0);
  await expect(toasts(page)).toHaveCount(0);
  await undo(page);
  await expect.poll(() => toolIds(page)).toEqual([]);

  await feature(page, 'add-artboard').click();
  await expect
    .poll(async () => {
      const { data } = await auto(page, 'artboards', {
        photoId: null,
        action: 'list',
        which: null,
        name: null,
        rect: null,
        gap: null,
        art: null,
      });
      return (data.artboards as unknown[]).length;
    })
    .toBeGreaterThan(0);
  await undo(page);

  await add(page, 'layer:shape', box(0.1, 0.1));
  await feature(page, 'to-path').click();
  await expect.poll(() => toolIds(page)).toContain('layer:path');
  await undo(page);
  await expect.poll(() => toolIds(page)).toEqual(['layer:shape']);

  await feature(page, 'rasterize').click();
  await expect.poll(() => toolIds(page)).toEqual(['layer:bitmap']);
  await undo(page);
  await expect.poll(() => toolIds(page)).toEqual(['layer:shape']);

  await add(page, 'layer:shape', box(0.6, 0.1));
  await pick(page, [0.2, 0.2], [0.7, 0.2]);
  await feature(page, 'compound-path').click();
  await expect.poll(async () => (await toolIds(page)).length).toBe(1);
  await undo(page);
  await expect
    .poll(() => toolIds(page))
    .toEqual(['layer:shape', 'layer:shape']);
  await expect(toasts(page)).toHaveCount(0);
});

test('Match exposure changes the other photos and no more', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [
    scene(640, 400, 'one.png'),
    scene(320, 400, 'two.png'),
  ]);
  const { data } = await callTool(page, 'list_photos', {}, 'ask');
  const ids = (data.photos as { photoId: string }[]).map(
    (each) => each.photoId,
  );
  await add(page, 'layer:adjust', { brightness: 60 });
  await add(page, 'layer:shape', box(0.1, 0.1));
  await column(page)
    .getByRole('heading', { level: 2 })
    .getByRole('button')
    .click();
  await page.getByRole('menuitem', { name: '2 open photos' }).click();
  await expect(feature(page, 'match-exposure')).toHaveText(
    'Match the other photo’s exposure',
  );
  await feature(page, 'match-exposure').click();
  // Said how many, and taken back from where it is said: this photo's own
  // undo knows nothing of it.
  await expect(toasts(page)).toContainText('Matched the exposure of 1 photo');
  const other = ids[0];
  const layersOf = async (photoId: string) => {
    const { data: read } = await callTool(
      page,
      'get_photo',
      { photoId, detail: 'layers' },
      'ask',
    );
    return (read.layers as unknown[]).length;
  };
  expect(await layersOf(other)).toBe(1);
  expect((await toolIds(page)).sort()).toEqual(['layer:adjust', 'layer:shape']);
  await toasts(page).getByRole('button', { name: 'Undo all' }).click();
  await expect.poll(() => layersOf(other)).toBe(0);
  expect((await toolIds(page)).sort()).toEqual(['layer:adjust', 'layer:shape']);
});

for (const [path, language, nothing, failed] of [
  [
    '/',
    'English',
    'There was nothing to change.',
    'Could not change the shape',
  ],
  ['/ko', 'Korean', '바꿀 것이 없었습니다.', '모양을 바꾸지 못했습니다'],
] as const) {
  test(`says why nothing happened, once, in ${language}`, async ({ page }) => {
    // It arrives, but not whole.
    await page
      .context()
      .route('https://cdn.jsdelivr.net/npm/paper@*/**', (route) =>
        route.fulfill({
          contentType: 'text/javascript',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: 'throw new Error("cut off");',
        }),
      );
    await page.goto(path);
    await openWithPicker(page, [scene()]);
    await add(page, 'layer:shape', {
      ...box(0.1, 0.1),
      strokeWidth: 4,
    });
    const before = await steps(page);

    await feature(page, 'outline-stroke').click();
    await expect(toasts(page)).toHaveCount(1);
    await expect(toasts(page)).toContainText(failed);
    expect(await steps(page)).toEqual(before);

    // Nothing lies off the canvas.
    const { stage } = ui(page);
    const photo = await stage.boundingBox();
    if (!photo) throw new Error('no photo');
    await stage.click({
      position: { x: photo.width * 0.9, y: photo.height * 0.9 },
    });
    await feature(page, 'reveal-all').click();
    await expect(toasts(page).filter({ hasText: nothing })).toHaveCount(1);
    await expect(toasts(page)).toHaveCount(2);
    expect(await steps(page)).toEqual(before);
  });

  test(`every feature, with what it does, whole at the narrowest in ${language}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto(path);
    await openWithPicker(page, [scene(), scene(640, 400, 'two.png')]);
    await add(page, 'layer:text', { text: 'Hello' });
    await add(page, 'layer:shape', box(0.1, 0.1));
    await add(page, 'layer:shape', box(0.6, 0.1));
    const all = column(page).getByRole('button', {
      name: /^(All features|모든 기능)$/,
    });
    const check = async (what: string) => {
      const names = await listed(page);
      await expectNoCutText(page, what);
      expect(await wrappedLabels(page), what).toEqual([]);
      const spills = await column(page).evaluate((root) =>
        [...root.querySelectorAll('*')]
          .filter((each) => each.scrollWidth > each.clientWidth + 1)
          .filter((each) =>
            /auto|scroll/.test(getComputedStyle(each).overflowY),
          )
          .map((each) => each.className),
      );
      expect(spills, what).toEqual([]);
      await all.click();
      await settle(page);
      // The same, and what each does with it; Auto among them.
      expect(new Set(await listed(page)), what).toEqual(new Set(names));
      expect(await wrappedLabels(page), what).toEqual([]);
      await expectNoCutText(page, what);
      // Back, by the key.
      await page.keyboard.press('Escape');
      await expect(all).toBeVisible();
    };
    await check('a shape');
    await pick(page, [0.2, 0.2], [0.7, 0.2]);
    await check('several');
    await pick(page, [0.95, 0.95]);
    await check('the photo');
  });
}

test('one that asks for something first: Back leaves the photo, Apply is one undo', async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.assign(globalThis, { __photoTestFeature: true }),
  );
  await stubPaper(page);
  await page.goto('/');
  await openWithPicker(page, [scene(640, 400)]);
  const title = column(page).getByRole('heading', { level: 2 });
  const width = async () => {
    const { data } = await callTool(page, 'list_photos', {}, 'ask');
    return (data.photos as { canvas?: { width: number }; width?: number }[])[0];
  };
  const first = await width();
  const open = async () => {
    await feature(page, 'canvas-size').click();
    await expect(title).toHaveText(/^Canvas size/);
    const slider = column(page)
      .getByRole('group', { name: 'Test width' })
      .getByRole('slider');
    await slider.focus();
    await page.keyboard.press('End');
    await expect(slider).toHaveValue('2000');
  };

  await open();
  expect(await toolIds(page)).toEqual([]);
  await column(page).getByRole('button', { name: 'Back' }).click();
  await expect(title).toHaveText('Photo');
  await open();
  await page.keyboard.press('Escape');
  await expect(title).toHaveText('Photo');
  // A tool in hand, and it is gone for good.
  await open();
  await page.keyboard.press('b');
  await expect(title).toHaveText(/^Brush/);
  await page.keyboard.press('Escape');
  await expect(title).toHaveText('Photo');
  expect(await toolIds(page)).toEqual([]);
  expect(await width()).toEqual(first);

  await open();
  await column(page).getByRole('button', { name: 'Apply' }).click();
  await expect(title).toHaveText('Photo');
  await expect.poll(async () => (await toolIds(page)).length).toBe(1);
  await undo(page);
  await expect.poll(() => toolIds(page)).toEqual([]);
  expect(await width()).toEqual(first);
});
