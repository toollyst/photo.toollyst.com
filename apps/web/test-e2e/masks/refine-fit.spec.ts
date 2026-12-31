import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { photoBox } from '../selection/area-draw';
import { areaTool, openThings, THINGS_SIZE } from '../selection/find';
import { edgeThere, maskOf, selectArea } from '../selection/selection';
import { viewThere } from './refined';

/*
 * What refines a selection fits where it is (docs/build/items/S-22.md): the
 * two values without a scroll with any of the area tools in hand, the
 * refine tool's from its views to the last of them, in the narrowest
 * column, in both languages, light and dark; and all of it by the keyboard.
 */

const TOOLS = [
  'select-rect',
  'select-ellipse',
  'select-lasso',
  'select-polygon',
  'magnetic-lasso',
  'select-people',
  'select-object',
  'select-color',
  'depth-range',
];

const WORDS = {
  en: {
    path: '/',
    soft: 'Soften edge',
    move: 'Move edge',
    refine: 'Refine',
    auto: 'Auto',
    box: 'Transform selection',
  },
  ko: {
    path: '/ko',
    soft: '가장자리 부드럽게',
    move: '가장자리 옮기기',
    refine: '다듬기',
    auto: '자동',
    box: '선택 변형',
  },
};

for (const [language, words] of Object.entries(WORDS)) {
  test(`the values fit beside every tool, and nothing moves as something is selected: ${language}`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({
      colorScheme: language === 'ko' ? 'dark' : 'light',
    });
    await openThings(page, { path: words.path });
    const { column } = ui(page);
    const edge = column.getByRole('separator').first();
    await edge.focus();
    for (let i = 0; i < 60; i++) await page.keyboard.press('ArrowRight');
    await expect
      .poll(async () => (await column.boundingBox())?.width)
      .toBeCloseTo(280, -1);
    await settle(page);
    const place = await photoBox(page);
    const fits = async (what: string) => {
      await settle(page);
      await expectNoCutText(page, what);
      await expectNoHorizontalOverflow(page);
      expect(await wrappedLabels(page), what).toEqual([]);
      expect(await photoBox(page), what).toEqual(place);
    };
    const field = (name: string) =>
      column.getByRole('spinbutton', { name, exact: true });
    const top = async () =>
      column
        .locator('[data-area-tool]')
        .evaluateAll((all) =>
          all.map((each) => each.getBoundingClientRect().y),
        );

    await page.locator('body').press('m');
    for (const tool of TOOLS) {
      const tile = areaTool(page, tool);
      if ((await tile.getAttribute('aria-pressed')) !== 'true') {
        await tile.click();
      }
      await settle(page);
      for (const name of [words.soft, words.move]) {
        await expect(field(name), `${tool}: ${name}`).toBeInViewport({
          ratio: 1,
        });
        await expect(field(name)).toBeDisabled();
      }
      const before = await top();
      await selectArea(page, { kind: 'rect', xy: [0.2, 0.2, 0.3, 0.3] });
      await edgeThere(page);
      await expect(field(words.soft)).toBeEnabled();
      expect(await top(), `${tool}: its options`).toEqual(before);
      for (const name of [words.soft, words.move]) {
        await expect(field(name), `${tool}: ${name}`).toBeInViewport({
          ratio: 1,
        });
      }
      await fits(tool);
      await page.keyboard.press('ControlOrMeta+d');
    }

    await selectArea(page, { kind: 'rect', xy: [0.2, 0.2, 0.3, 0.3] });
    await column
      .getByRole('button', { name: words.refine, exact: true })
      .click();
    await settle(page);
    for (const each of [
      column.locator('[data-look]').first(),
      field(words.soft),
      field(words.move),
    ]) {
      await expect(each).toBeInViewport({ ratio: 1 });
    }
    // What a stroke does and what is done by itself, on one line.
    const line = column.getByRole('button', { name: words.auto, exact: true });
    const middle = async (of: typeof line) => {
      const box = await of.boundingBox();
      return box && Math.round(box.y + box.height / 2);
    };
    await expect(column.locator('[data-brush]')).toHaveCount(4);
    for (const tile of await column.locator('[data-brush]').all()) {
      expect(await middle(tile)).toBe(await middle(line));
    }
    await fits('refining');
    for (const look of ['cover', 'mask', 'white', 'black'] as const) {
      await page.keyboard.press('f');
      await viewThere(page, look);
      await fits(`refining, ${look}`);
    }
    await page.keyboard.press('ControlOrMeta+d');
    await fits('refining nothing');
    await page.keyboard.press('ControlOrMeta+z');
    await page.keyboard.press('Escape');
    await column.getByRole('button', { name: words.box }).click();
    await expect(page.locator('[data-transform-area]')).toBeVisible();
    await fits('transforming');
  });
}

test('by the keyboard alone: a value, a view, the brush, sent out, and its box moved, sized and turned', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openThings(page, { items: [] });
  const { column } = ui(page);
  await selectArea(page, { kind: 'rect', xy: [0.25, 0.25, 0.5, 0.5] });
  await edgeThere(page);
  /** Goes by Tab until what is asked for has the focus. */
  const reach = async (which: string) => {
    for (let i = 0; i < 160; i++) {
      const there = await page.evaluate(
        (which) => !!document.activeElement?.closest(which),
        which,
      );
      if (there) return;
      await page.keyboard.press('Tab');
    }
    throw new Error(`Tab never got to ${which}`);
  };
  await page.keyboard.press('m');
  await reach('[data-edge="feather"] [data-slot="slider"]');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await expect(
    column.getByRole('spinbutton', { name: 'Soften edge' }),
  ).toHaveValue('4');
  const softened = await maskOf(page);
  expect(softened?.between).toBeGreaterThan(1000);

  await column.getByRole('button', { name: 'Refine', exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('f');
  await viewThere(page, 'cover');
  // Enter puts a cross on the stage for the arrows, begins a stroke, ends it.
  await column.locator('[data-brush="take"]').focus();
  await page.keyboard.press('Enter');
  await page.locator('[data-area-stage]').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Enter');
  await edgeThere(page);
  const painted = await maskOf(page);
  expect(painted?.all).toBeLessThan(softened?.all ?? 0);

  await column.locator('[data-send="layer"]').focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByText('Made a layer of what is selected').first(),
  ).toBeVisible();
  expect((await maskOf(page))?.digest).toBe(painted?.digest);

  await selectArea(page, { kind: 'rect', xy: [0.25, 0.25, 0.5, 0.5] });
  await edgeThere(page);
  await page.keyboard.press('m');
  await column.getByRole('button', { name: 'Transform selection' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-transform-area]')).toBeVisible();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  expect((await maskOf(page))?.box).toEqual([155, 100, 300, 200]);
  await reach('input[aria-label="Angle"]');
  await page.keyboard.type('90');
  await page.keyboard.press('Enter');
  const [width, height] = THINGS_SIZE;
  expect(width).toBeGreaterThan(height);
  expect((await maskOf(page))?.box?.slice(2)).toEqual([200, 300]);
});
