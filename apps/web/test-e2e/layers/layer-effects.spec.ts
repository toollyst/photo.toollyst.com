import { makePng } from '@photo/test-assets';
import type { Locator, Page } from '@playwright/test';
import { colorsAt } from '../engine/agent';
import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { made, openWith, pressRow, rowOf } from './layer-list-drags';

/*
 * A layer's effects in the column, on the photo and in the layers' list
 * (docs/build/items/S-71.md, "완료 기준").
 */

const part = (page: Page) =>
  ui(page).column.getByRole('region', { name: 'Layer effects' });
const add = async (page: Page, name: string) => {
  await part(page).getByRole('button', { name: 'Add an effect' }).click();
  await page.getByRole('menuitem', { name, exact: true }).click();
};
const effects = (page: Page) => part(page).locator('[data-effect]');
const number = (at: Locator, name: string) =>
  at.getByRole('spinbutton', { name, exact: true });
/** A stroke's own width, where nothing was set of it. */
const THIN = 0.6;
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');

type Values = Record<string, unknown> & {
  styleMore?: { of: string; values: Record<string, unknown> }[];
};
/** The values of a layer's own step. */
async function valuesOf(page: Page, layerId: string): Promise<Values> {
  const result = await callTool(page, 'get_photo', {
    photoId: null,
    detail: layerId,
  });
  const found = JSON.stringify(result.data ?? result);
  const read = JSON.parse(found) as {
    layers?: { values?: Values; id?: string }[];
  };
  const all: Values[] = [];
  const walk = (each: unknown) => {
    if (typeof each !== 'object' || !each) return;
    if ('styleShadow' in each) all.push(each as Values);
    for (const one of Object.values(each)) walk(one);
  };
  walk(read);
  if (!all[0]) throw new Error(found.slice(0, 400));
  return all[0];
}

test('a shadow is put on, dragged to where it falls on the photo, one undo; and taken away', async ({
  page,
}) => {
  const layers = await openWith(page, ['A']);
  const { layerId } = layers.A;
  await expect(effects(page)).toHaveCount(0);
  await add(page, 'Drop shadow');
  await expect(effects(page)).toHaveCount(1);
  const point = page.locator('[data-point]');
  await expect(point).toHaveAccessibleName(/^Where the Drop shadow goes/);
  const before = await valuesOf(page, layerId);
  const at = await point.boundingBox();
  if (!at) throw new Error('no point');
  const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  const distance = part(page).getByRole('spinbutton', {
    name: 'Shadow distance',
  });
  const shown = await distance.inputValue();
  await page.mouse.move(x + 60, y, { steps: 6 });
  // Read in the column as it goes, before it is let go of.
  await expect(distance).not.toHaveValue(shown);
  await page.mouse.up();
  const after = await valuesOf(page, layerId);
  expect(Number(after.styleShadowDistance)).toBeGreaterThan(
    Number(before.styleShadowDistance) + 3,
  );
  // To the right: the light is from the left.
  expect(Math.abs(Number(after.styleShadowAngle))).toBeGreaterThan(150);
  await undo(page);
  expect(await valuesOf(page, layerId)).toEqual(before);
  await part(page).getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(effects(page)).toHaveCount(0);
  await expect(point).toHaveCount(0);
});

test('two strokes are put in another order; one hidden, and all of them, are as they were set', async ({
  page,
}) => {
  const layers = await openWith(page, ['A']);
  const { layerId } = layers.A;
  await add(page, 'Stroke');
  await number(part(page), 'Stroke width').fill('20');
  await number(part(page), 'Stroke width').press('Enter');
  await add(page, 'Stroke');
  await expect(effects(page)).toHaveCount(2);
  const width = async () => {
    const { styleStrokeWidth, styleMore } = await valuesOf(page, layerId);
    return [styleStrokeWidth, styleMore?.[0].values.styleStrokeWidth ?? THIN];
  };
  const [upper, lower] = await width();
  expect(Number(lower)).toBeGreaterThan(Number(upper));
  // By the keys on its grip; the drag itself is `order-list`'s.
  await part(page).getByRole('button', { name: 'Move Stroke' }).first().focus();
  await page.keyboard.press('ArrowDown');
  await expect.poll(width).toEqual([lower, upper]);
  const eyes = part(page).getByRole('button', { name: 'Hide Stroke' });
  await eyes.first().click();
  await expect(
    part(page).getByRole('button', { name: 'Show Stroke' }),
  ).toHaveCount(1);
  expect(await valuesOf(page, layerId)).toMatchObject({
    styleStroke: true,
    styleStrokeHidden: true,
    styleStrokeWidth: lower,
  });
  await part(page).getByRole('button', { name: 'Hide the effects' }).click();
  expect((await valuesOf(page, layerId)).styleHidden).toBe(true);
  await part(page).getByRole('button', { name: 'Show the effects' }).click();
  expect((await valuesOf(page, layerId)).styleHidden).toBe(false);
});

test('the light is shared until it isn’t, and it says with how many', async ({
  page,
}) => {
  const layers = await openWith(page, ['A', 'B', 'C']);
  for (const name of ['A', 'B', 'C']) {
    await pressRow(page, name);
    await add(page, 'Drop shadow');
  }
  await expect(part(page).locator('[data-light-together]')).toHaveText(
    'Its light turns 2 other effects with it.',
  );
  // C goes its own way.
  await part(page).getByRole('switch', { name: 'Use global light' }).click();
  await pressRow(page, 'A');
  await part(page)
    .getByRole('button', { name: /^Drop shadow/ })
    .click();
  await expect(part(page).locator('[data-light-together]')).toHaveText(
    'Its light turns another effect with it.',
  );
  await number(part(page), 'Shadow angle').fill('30');
  await number(part(page), 'Shadow angle').press('Enter');
  const angles = await Promise.all(
    ['A', 'B', 'C'].map(
      async (name) =>
        (await valuesOf(page, layers[name].layerId)).styleShadowAngle,
    ),
  );
  expect(angles).toEqual([30, 30, 120]);
});

test('effects are copied to several layers, one undo; and they grow with their layer', async ({
  page,
}) => {
  const layers = await openWith(page, ['A', 'B', 'C']);
  await pressRow(page, 'A');
  await add(page, 'Stroke');
  await part(page).getByRole('button', { name: 'Effects menu' }).click();
  await page.getByRole('menuitem', { name: 'Copy effects' }).click();
  await pressRow(page, 'B');
  await pressRow(page, 'C', ['ControlOrMeta']);
  await part(page).getByRole('button', { name: 'Effects menu' }).click();
  await page.getByRole('menuitem', { name: 'Paste effects' }).click();
  const on = async (name: string) =>
    (await valuesOf(page, layers[name].layerId)).styleStroke;
  await expect.poll(() => on('B')).toBe(true);
  expect(await on('C')).toBe(true);
  await expect(page.locator('[data-effects-mark]')).toHaveCount(3);
  await undo(page);
  expect([await on('B'), await on('C')]).toEqual([false, false]);
  await expect(page.locator('[data-effects-mark]')).toHaveCount(1);
  const was = Number((await valuesOf(page, layers.A.layerId)).styleStrokeWidth);
  await made(page, 'set_values', {
    stepId: layers.A.stepId,
    values: {
      placement: { x: 0.1, y: 0.1, width: 0.4, height: 0.4, rotation: 0 },
    },
  });
  expect(
    Number((await valuesOf(page, layers.A.layerId)).styleStrokeWidth),
  ).toBeCloseTo(was * 2, 5);
});

test('the list says which layers have effects, and hides and shows them there', async ({
  page,
}) => {
  const layers = await openWith(page, ['A', 'B']);
  await pressRow(page, 'A');
  await add(page, 'Outer glow');
  await add(page, 'Drop shadow');
  await expect(rowOf(page, 'B').locator('[data-effects-mark]')).toHaveCount(0);
  await rowOf(page, 'A').getByRole('button', { name: 'Effects of A' }).click();
  const list = page.getByRole('dialog', { name: 'Effects of A' });
  await expect(list.getByRole('button')).toHaveText([
    'All effects',
    'Outer glow',
    'Drop shadow',
  ]);
  await list.getByRole('button', { name: 'Outer glow' }).click();
  await expect(
    list.getByRole('button', { name: 'Outer glow' }),
  ).toHaveAttribute('aria-pressed', 'false');
  expect(await valuesOf(page, layers.A.layerId)).toMatchObject({
    styleGlow: true,
    styleGlowHidden: true,
  });
});

test('a layer shows only where it is light enough, softly; its fill fades and what is cut stays its effects’', async ({
  page,
}) => {
  const layers = await openWith(page, ['A']);
  await add(page, 'Stroke');
  await part(page).getByRole('button', { name: 'How it is laid' }).click();
  await number(part(page), 'Fill opacity').fill('0');
  await number(part(page), 'Fill opacity').press('Enter');
  await part(page)
    .getByRole('switch', { name: 'Only where it is so light' })
    .click();
  const under = part(page).locator('[data-blend-range="Under"]');
  // The whole end first, then its inner part on by itself.
  await under.getByRole('slider', { name: /Hidden below/ }).focus();
  await page.keyboard.press('Shift+ArrowRight');
  await under.getByRole('slider', { name: /Whole from/ }).focus();
  await page.keyboard.press('Shift+ArrowRight');
  expect(await valuesOf(page, layers.A.layerId)).toMatchObject({
    styleFill: 0,
    styleBlendIf: true,
    styleBlendIfUnderBlack: 10,
    styleBlendIfUnderBlackFade: 20,
  });
});

test('in Korean nothing of it is cut or wraps, the narrowest column too', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem('toollyst:column', JSON.stringify({ width: 280 })),
  );
  await openWith(page, ['A'], false, false, '/ko');
  const korean = ui(page).column.getByRole('region', { name: '레이어 효과' });
  for (const name of ['경사와 엠보스', '획', '내부 광선', '드롭 섀도']) {
    await korean.getByRole('button', { name: '효과 추가' }).click();
    await page.getByRole('menuitem', { name, exact: true }).click();
    await korean.getByRole('button', { name: '설정 더 보기' }).click();
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, name);
    expect(await wrappedLabels(page)).toEqual([]);
  }
  await korean.getByRole('button', { name: '얹는 방법' }).click();
  await korean.getByRole('switch', { name: '밝기에 따라 보이기' }).click();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, '얹는 방법');
  expect(await wrappedLabels(page)).toEqual([]);
});

test('a pattern over a layer and in its stroke is a picture file, picked where it is set', async ({
  page,
}) => {
  await openWith(page, ['A']);
  const pick = async (color: [number, number, number]) => {
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      part(page).getByRole('button', { name: 'Picture file…' }).click(),
    ]);
    await chooser.setFiles({
      name: 'tile.png',
      mimeType: 'image/png',
      buffer: makePng(16, 16, { color, stripe: false }),
    });
  };
  await add(page, 'Pattern overlay');
  await part(page)
    .getByRole('combobox', { name: 'Pattern', exact: true })
    .selectOption({ label: 'Picture' });
  await pick([255, 0, 0]);
  // In the middle of the layer, the whole of it told apart from its blue.
  const middle = () => colorsAt(page, [[0.15, 0.2]]);
  await expect.poll(middle).toEqual([[255, 0, 0]]);
  await add(page, 'Stroke');
  await part(page)
    .getByRole('group', { name: 'Stroke fill' })
    .getByRole('button', { name: 'Pattern' })
    .click();
  await part(page)
    .getByRole('combobox', { name: 'Stroke pattern', exact: true })
    .selectOption({ label: 'Picture' });
  await pick([0, 255, 0]);
  await number(part(page), 'Stroke width').fill('200');
  await number(part(page), 'Stroke width').press('Enter');
  await part(page)
    .getByRole('group', { name: 'Stroke position' })
    .getByRole('button', { name: 'Inside' })
    .click();
  await expect.poll(middle).toEqual([[0, 255, 0]]);
  await expectNoHorizontalOverflow(page);
});
