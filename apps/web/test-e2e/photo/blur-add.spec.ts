import type { Page } from '@playwright/test';
import {
  expect,
  expectNoCutText,
  openWithPicker,
  settle,
  test,
  ui,
} from '../fixtures';
import { openAdd, scene, steps } from '../screens/add-sheet';
import { pickStep, put } from '../screens/column';
import { blurred, drawn, squares } from './blur';

/*
 * The fourteen ways to blur where they are picked (docs/build/items/
 * S-16.md, criterion 12): in the column under what each is for, and in the
 * Add sheet, a tile each, found by what photographers call them.
 */

test.describe.configure({ timeout: 90_000 });

const NAMES: Record<string, [en: string, ko: string]> = {
  depth: ['Blur by depth', '깊이로 흐리기'],
  'tilt-shift': ['Tilt-shift', '틸트-시프트'],
  iris: ['Iris blur', '조리개 흐림'],
  field: ['Field blur', '필드 흐림'],
  motion: ['Motion blur', '동작 흐림'],
  path: ['Path blur', '패스 흐림'],
  spin: ['Spin blur', '회전 흐림'],
  zoom: ['Zoom blur', '확대 흐림'],
  gaussian: ['Gaussian blur', '가우시안 흐림'],
  lens: ['Lens blur', '렌즈 흐림'],
  box: ['Box blur', '상자 흐림'],
  average: ['Average color', '평균 색'],
  surface: ['Surface blur', '표면 흐림'],
  smart: ['Smart blur', '고급 흐림'],
};

const last = async (page: Page) => (await steps(page)).at(-1);

for (const [at, path] of [
  [0, '/'],
  [1, '/ko'],
] as const) {
  test(`each way is in the column under one heading, a tile once, and a layer by its name (${path})`, async ({
    page,
  }) => {
    await page.goto(path);
    await openWithPicker(page, [scene()]);
    const sheet = await openAdd(page);
    await sheet.getByRole('tab', { name: at ? '효과' : 'Effects' }).click();
    for (const names of Object.values(NAMES)) {
      await expect(
        sheet.getByRole('button', { name: names[at], exact: true }),
      ).toHaveCount(1);
    }
    await page.keyboard.press('Escape');

    await put(page, 'layer:blur', { method: 'box' });
    await settle(page);
    const { column, layers } = ui(page);
    await expect(column.locator('fieldset:has([data-method])')).toHaveCount(4);
    for (const [method, names] of Object.entries(NAMES)) {
      if (method === 'depth') continue;
      const way = column.locator(`[data-method="${method}"]`);
      await expect(way).toHaveCount(1);
      await way.click();
      await expect(way).toHaveAttribute('aria-pressed', 'true');
      await expect(
        layers.getByRole('button', { name: names[at], exact: true }).first(),
      ).toBeVisible();
    }
    await expectNoCutText(page);
  });
}

test('found by what they are called, and put on with Enter, in both languages', async ({
  page,
}) => {
  for (const [path, words] of [
    ['/', { tilt: 'tilt-shift', 'tilt shift': 'tilt-shift' }],
    ['/ko', { 틸트: 'tilt-shift', '틸트 시프트': 'tilt-shift' }],
  ] as const) {
    await page.goto(path);
    await openWithPicker(page, [scene()]);
    for (const [typed, method] of Object.entries(words)) {
      const sheet = await openAdd(page);
      await page.keyboard.type(typed);
      await page.keyboard.press('Enter');
      await expect(sheet).toBeHidden();
      expect((await last(page))?.values?.method, typed).toBe(method);
    }
  }
  // What takes a model is the first one found too: its card says so.
  for (const [path, words] of [
    ['/', ['bokeh', 'depth of field', 'out of focus']],
    ['/ko', ['보케', '피사계 심도', '아웃포커스']],
  ] as const) {
    await page.goto(path);
    await openWithPicker(page, [scene()]);
    for (const typed of words) {
      const sheet = await openAdd(page);
      await page.keyboard.type(typed);
      await expect(
        sheet.getByRole('option', { name: NAMES.lens[path === '/' ? 0 : 1] }),
        typed,
      ).toHaveCount(/field|심도/.test(typed) ? 0 : 1);
      await page.keyboard.press('Enter');
      await expect(sheet).toBeHidden();
      await expect(
        ui(page).column.locator('[data-models-card="missing"]'),
        typed,
      ).toBeVisible();
      await page.keyboard.press('Escape');
    }
    expect(await steps(page)).toEqual([]);
  }
});

test('at 1280 × 800 the ways and the one picked’s strength and range are seen at once', async ({
  page,
}) => {
  const id = await blurred(page, squares(900, 600), { method: 'gaussian' });
  const { column } = ui(page);
  const seen = async (what: ReturnType<typeof column.locator>) => {
    const panel = await column.locator('[data-bar]').boundingBox();
    const box = await what.boundingBox();
    if (!panel || !box) throw new Error('not laid out');
    expect(box.y).toBeGreaterThanOrEqual(panel.y);
    expect(box.y + box.height).toBeLessThanOrEqual(panel.y + panel.height);
  };
  const ways = column.locator('[data-method]');
  for (const [method, values] of [
    ['gaussian', ['Strength']],
    ['tilt-shift', ['Strength', 'Angle']],
    ['field', ['Strength', 'Pin blur']],
    ['motion', ['Distance', 'Angle']],
    ['path', ['Distance']],
  ] as const) {
    await column.locator(`[data-method="${method}"]`).click();
    await settle(page);
    await seen(ways.first());
    await seen(ways.last());
    for (const name of values) {
      await seen(column.getByRole('spinbutton', { name, exact: true }));
    }
  }
  await pickStep(page, id);
  await drawn(page);
});
