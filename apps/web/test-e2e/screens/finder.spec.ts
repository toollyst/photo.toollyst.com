import type { Page } from '@playwright/test';
import { addLayer, call, newCanvas, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  openWithPicker,
  photo,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { rows } from '../layers/layer-list-drags';
import { steps, toolIds } from './add-sheet';

/*
 * Finding a command by its name (docs/build/items/S-90.md): ⌘K, a word,
 * Enter. Every tool is taken by it and every value comes up to be typed;
 * what can't be done now says what it waits for.
 */

const finder = (page: Page) =>
  page.getByRole('dialog', { name: /^(Find a command|기능 찾기)$/ });
const field = (page: Page) => finder(page).getByRole('combobox');
const found = (page: Page) => finder(page).getByRole('option');
const open = async (page: Page) => {
  await page.keyboard.press('ControlOrMeta+k');
  await expect(field(page)).toBeFocused();
};
/** Finds by typing and does the first there is. */
async function ask(page: Page, typed: string) {
  await open(page);
  await page.keyboard.type(typed);
  await page.keyboard.press('Enter');
  await expect(finder(page)).toHaveCount(0);
}
const values = async (page: Page, toolId: string) =>
  (await steps(page)).find((step) => step.toolId === toolId)?.values;

test('a word and Enter: a tool in hand, a value to type, a thing done', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('sea.png', 640, 400)]);
  await settle(page);
  const { column } = ui(page);

  await ask(page, 'crop');
  await expect(column.getByRole('region', { name: 'Crop' })).toBeVisible();

  // Its group folded or not, the number is ready to be typed over.
  await ask(page, 'exposure');
  const exposure = column.getByRole('spinbutton', { name: 'Exposure' });
  await expect(exposure).toBeFocused();
  await page.keyboard.type('1.5');
  await page.keyboard.press('Enter');
  await expect
    .poll(() => values(page, 'layer:adjust'))
    .toMatchObject({
      exposure: 1.5,
    });
  // Folded under another value of a folded group.
  await ask(page, 'grain roughness');
  await expect(
    column.getByRole('spinbutton', { name: 'Grain roughness' }),
  ).toBeFocused();
  await ask(page, 'curves');
  await expect(
    column.getByRole('region', { name: 'Curves' }).getByRole('button', {
      name: 'Curves',
      exact: true,
    }),
  ).toHaveAttribute('aria-expanded', 'true');

  // By what Photoshop calls it, and one that asks for something first.
  await ask(page, 'magic wand');
  await expect(column.getByRole('region', { name: 'Color' })).toBeVisible();
  await ask(page, 'canvas size');
  await expect(column.getByRole('button', { name: 'Apply' })).toBeVisible();
  // A command of the keyboard's.
  await ask(page, 'rulers');
  await expect(page.locator('[data-ruler]').first()).toBeVisible();
});

test('by what the menus of other programs call it, in Korean too', async ({
  page,
}) => {
  for (const [path, effects, smart] of [
    ['/', 'drop shadow', 'smart object'],
    ['/ko', '드롭 섀도', '고급 개체'],
  ]) {
    await start(page, path);
    await newCanvas(page, 400, 300);
    await addLayer(page, 'layer:shape');
    await settle(page);
    await ask(page, effects);
    const part = ui(page).column.locator('[data-layer-effects]');
    await expect(part).toBeInViewport();
    await expect(part.locator(':focus')).toHaveCount(1);
    await ask(page, smart);
    await expect
      .poll(async () => await toolIds(page))
      .toContain('layer:instance');
  }
});

test('Export and Print open for the one photo', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [photo('sea.png', 640, 400)]);
  await settle(page);
  await ask(page, 'save for web');
  await expect(page.getByRole('radio', { name: /^JPEG/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('radio', { name: /^JPEG/ })).toHaveCount(0);
  await ask(page, 'contact sheet');
  await expect(page.getByRole('dialog', { name: /Print/ })).toBeVisible();
});

test('two shapes picked in the list are added together, and blended', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'picked with ⇧ in the list beside the photo');
  await start(page);
  await newCanvas(page, 640, 400);
  const box = { x: 0.1, y: 0.2, width: 0.3, height: 0.4, rotation: 0 };
  await addLayer(page, 'layer:shape', { shape: 'star', placement: box });
  await addLayer(page, 'layer:shape', {
    shape: 'star',
    fill: '#22aa66',
    placement: { ...box, x: 0.3 },
  });
  await settle(page);
  const pickBoth = async () => {
    await rows(page).nth(0).getByRole('button').first().click();
    await rows(page)
      .nth(1)
      .getByRole('button')
      .first()
      .click({ modifiers: ['Shift'] });
    await expect(
      page.getByRole('heading', { name: /2 selected/ }),
    ).toBeVisible();
  };
  await pickBoth();
  await ask(page, 'blend');
  const shapes = async () =>
    (await toolIds(page)).filter((id) => id === 'layer:shape').length;
  await expect.poll(shapes).toBeGreaterThan(2);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(shapes).toBe(2);
  await pickBoth();
  await ask(page, 'add together');
  await expect.poll(() => toolIds(page)).toContain('layer:path');
  expect(await toolIds(page)).not.toContain('layer:shape');
});

test('what can’t be done now says what it waits for, and nothing happens', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 300, '#ffffff', 'Card');
  await settle(page);
  await open(page);
  await field(page).fill('add together');
  const first = found(page).first();
  await expect(first).toContainText('Add together');
  await expect(first).toContainText('Select two or more layers first.');
  await expect(first).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Enter');
  await expect(finder(page)).toBeVisible();
  // One press of Escape and it is gone.
  await page.keyboard.press('Escape');
  await expect(finder(page)).toHaveCount(0);

  const text = await addLayer(page, 'layer:text', { text: 'Hello' });
  await call(page, 'select', {
    photoId: null,
    id: text.stepId,
    same: null,
  });
  await settle(page);
  await ask(page, 'capital letters');
  await expect
    .poll(() => values(page, 'layer:text'))
    .toMatchObject({
      text: 'HELLO',
    });
  // The values of what is selected, before the photo's.
  await ask(page, 'letter spacing');
  await expect(page.locator(':focus')).toHaveAttribute('id', 'letters-spacing');
});

test('what was done last stands first; all there is stands under it', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('sea.png', 640, 400)]);
  await settle(page);
  await ask(page, 'measure');
  await ask(page, 'vignette');
  await page.getByRole('button', { name: 'Find a command' }).click();
  await expect(field(page)).toBeFocused();
  await expect(finder(page).getByText('Recent', { exact: true })).toBeVisible();
  await expect(found(page).nth(0)).toContainText('Vignette');
  await expect(found(page).nth(1)).toContainText('Measure');
  await expect(found(page).nth(1)).toContainText('I');
  // Down the list by the keys, more of it as it is gone down.
  for (let i = 0; i < 12; i++) await page.keyboard.press('PageDown');
  await expect(found(page).nth(96)).toHaveAttribute('aria-selected', 'true');
  await expect(found(page).nth(96)).toBeInViewport();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(finder(page)).toHaveCount(0);
});

test('every tool is taken by its name, and every value of the photo comes up', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { column, editor } = ui(page);
  await page.goto('/');
  await openWithPicker(page, [photo('sea.png', 640, 400)]);
  await settle(page);
  await open(page);
  // All of them drawn.
  for (let i = 0; i < 60; i++) await page.keyboard.press('PageDown');
  const all = await found(page).evaluateAll((rows) =>
    rows.map((row) => ({
      id: row.getAttribute('data-command') ?? '',
      name: row.querySelector('span span')?.textContent ?? '',
    })),
  );
  await page.keyboard.press('Escape');
  const tools = all.filter(({ id }) => id.startsWith('tool:'));
  const photos = all.filter(({ id }) => id.startsWith('value:'));
  expect(tools.length).toBeGreaterThan(40);
  expect(photos.length).toBeGreaterThan(50);
  const pick = async ({ id, name }: { id: string; name: string }) => {
    await open(page);
    await field(page).fill(name);
    await finder(page).locator(`[data-command="${id}"]`).click();
    await expect(finder(page), id).toHaveCount(0);
  };
  for (const tool of tools) {
    await pick(tool);
    // Its options, or its tile pressed where it has none.
    await expect(
      column
        .getByRole('region', { name: tool.name, exact: true })
        .or(
          editor.getByRole('button', {
            // Beside the values it is of, it says what is done.
            name:
              tool.id === 'tool:perspective-lines' ? 'Draw lines' : tool.name,
            pressed: true,
            exact: true,
          }),
        )
        // The view's own: the bar over the photo.
        .or(
          tool.id === 'tool:turn-view'
            ? page.locator('[data-turn-bar]')
            : page.locator('no-other'),
        )
        .first(),
      tool.id,
    ).toBeVisible();
  }
  for (const value of photos) {
    await pick(value);
    const group = value.id.slice('value:'.length).split('.')[0];
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            document.activeElement
              ?.closest('[data-setting-group]')
              ?.getAttribute('data-setting-group'),
          ),
        { message: value.id },
      )
      .toBe(group);
  }
});

test('in Korean, by the first letters and while it is being written', async ({
  page,
}) => {
  await page.goto('/ko');
  await openWithPicker(page, [photo('sea.png', 640, 400)]);
  await settle(page);
  await open(page);
  for (const [typed, name] of [
    ['ㅈㄹㄱ', '자르기'],
    ['노추', '노출'],
    ['마술봉', '색'],
    ['crop', '자르기'],
  ] as const) {
    await field(page).fill(typed);
    await expect(found(page).first(), typed).toContainText(name);
  }
  await field(page).fill('');
  await expectNoCutText(page, 'the finder');
  expect(await wrappedLabels(page)).toEqual([]);
});

test('the keys that were missing: 100%, black and white, the next tool, selected again, a name pressed twice', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('sea.png', 1600, 1000)]);
  await settle(page);
  const { column, editor } = ui(page);
  const zoom = editor.locator('[data-zoom]');
  await page.keyboard.press('ControlOrMeta+1');
  await expect(zoom).toHaveAttribute('data-zoom', /^(1|0\.99\d*)$/);
  await page.keyboard.press('ControlOrMeta+0');

  await page.keyboard.press('Alt+Shift+ControlOrMeta+b');
  await expect.poll(() => toolIds(page)).toContain('layer:black-white');
  await page.keyboard.press('Alt+Shift+ControlOrMeta+b');

  // Round a group's tools.
  await page.keyboard.press('m');
  await expect(column.getByRole('region', { name: 'Rectangle' })).toBeVisible();
  await page.keyboard.press('`');
  await expect(column.getByRole('region', { name: 'Ellipse' })).toBeVisible();
  await page.keyboard.press('v');

  await page.keyboard.press('ControlOrMeta+a');
  await expect(column.getByRole('heading', { level: 2 })).toContainText(
    'Selection',
  );
  await page.keyboard.press('ControlOrMeta+d');
  await expect(column.getByRole('heading', { level: 2 })).not.toContainText(
    'Selection',
  );
  await page.keyboard.press('Shift+ControlOrMeta+d');
  await expect(column.getByRole('heading', { level: 2 })).toContainText(
    'Selection',
  );
  await page.keyboard.press('ControlOrMeta+d');

  const contrast = column.getByRole('spinbutton', { name: 'Contrast' });
  await contrast.fill('30');
  await contrast.press('Enter');
  await expect(contrast).toHaveValue('30');
  await column.getByText('Contrast', { exact: true }).dblclick();
  await expect(contrast).toHaveValue('0');

  // A group's name with ⌘ (Ctrl): all of them folded, and open again.
  const groups = column.locator('[data-setting-group] h3 button');
  const all = await groups.count();
  await column
    .getByRole('button', { name: 'Light', exact: true })
    .click({ modifiers: ['ControlOrMeta'], position: { x: 10, y: 10 } });
  await expect(
    column.locator('[data-setting-group] button[aria-expanded="true"]'),
  ).toHaveCount(0);
  await column
    .getByRole('button', { name: 'Light', exact: true })
    .click({ modifiers: ['ControlOrMeta'], position: { x: 10, y: 10 } });
  await expect(
    column.locator('[data-setting-group] h3 button[aria-expanded="true"]'),
  ).toHaveCount(all);
});

test('Enter held down does one thing: the finder doesn’t open again under it', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('sea.png', 640, 400)]);
  await settle(page);
  await page.getByRole('button', { name: 'Find a command' }).focus();
  await page.keyboard.press('Enter');
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('star');
  await page.keyboard.down('Enter');
  await expect(finder(page)).toHaveCount(0);
  for (let i = 0; i < 5; i++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(finder(page)).toHaveCount(0);
  expect(
    (await toolIds(page)).filter((id) => id === 'layer:shape'),
  ).toHaveLength(1);
});
