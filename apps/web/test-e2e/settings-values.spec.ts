import type { Locator, Page } from '@playwright/test';
import { call } from './engine/agent';
import {
  callTool,
  expect,
  openWithPicker,
  photo,
  settle,
  test,
  ui,
} from './fixtures';
import { add, openSettings, panelOf, select } from './settings-panels';

/*
 * The settings of a layer, in the column: what people set first on top, the rest
 * folded; what differs from the layer's defaults marked, and put back one
 * at a time, by group or all.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 400)]);
});

const fold = (page: Page, name: string) =>
  panelOf(page)
    .locator('h3')
    .getByRole('button', {
      name: new RegExp(`^${name}( \\d+ changed)?$`),
    });
const group = (page: Page, name: string) =>
  panelOf(page).getByRole('region', { name, exact: true });
/** The number box of a setting, by its whole name. */
const number = (within: Locator, name: string) =>
  within.getByRole('spinbutton', { name, exact: true });
const marks = (within: Locator) =>
  within
    .locator('[data-changed]')
    .evaluateAll((all) => all.map((one) => one.getAttribute('data-changed')));

type Row = {
  stepId?: string;
  values?: Record<string, unknown>;
  contains?: Row[];
};

/** The values of a step that differ, as an agent reads them. */
async function values(page: Page, stepId: string) {
  const { data } = await callTool(
    page,
    'get_photo',
    { photoId: null, detail: 'layers' },
    'ask',
  );
  const all = (rows: Row[]): Row[] =>
    rows.flatMap((row) => [row, ...all(row.contains ?? [])]);
  return (
    all(data.layers as Row[]).find((row) => row.stepId === stepId)?.values ?? {}
  );
}

/** A layer put on and selected, its settings open. */
async function opened(
  page: Page,
  toolId: string,
  set: Record<string, unknown> | null = null,
) {
  const made = await add(page, toolId, set);
  await select(page, made.stepId);
  await openSettings(page);
  await expect(
    panelOf(page).locator(`[data-step="${made.stepId}"]`),
  ).toBeVisible();
  return made.stepId;
}

test('opens on what people set first; the groups opened stay so, on another layer and after a reload', async ({
  page,
}) => {
  const id = await opened(page, 'layer:selective-color');
  await expect(fold(page, 'Reds')).toHaveAttribute('aria-expanded', 'true');
  await expect(fold(page, 'Blues')).toHaveAttribute('aria-expanded', 'false');
  // Folded, its settings are not on the page at all.
  await expect(page.getByLabel('Blues cyan')).toHaveCount(0);
  await fold(page, 'Blues').click();
  await fold(page, 'Reds').click();
  await expect(number(group(page, 'Blues'), 'Blues cyan')).toBeVisible();

  const other = await add(page, 'layer:channel-mixer');
  await select(page, other.stepId);
  await expect(fold(page, 'Red output')).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await select(page, id);
  await expect(fold(page, 'Blues')).toHaveAttribute('aria-expanded', 'true');
  await expect(fold(page, 'Reds')).toHaveAttribute('aria-expanded', 'false');

  // Kept before the page goes, as a person would wait for it to be.
  await expect
    .poll(async () => {
      const { data } = await callTool(
        page,
        'list_recent',
        { name: null, limit: null },
        'ask',
      );
      return JSON.stringify(data);
    })
    .toContain('photo.png');
  await page.reload();
  const ask = page.getByRole('dialog', { name: 'Pick the photo again' });
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    ask.getByRole('button', { name: 'Pick the photo' }).click(),
  ]);
  await chooser.setFiles([photo('photo.png', 640, 400)]);
  await expect(ui(page).layerRows.first()).toBeVisible();
  await opened(page, 'layer:selective-color');
  await expect(fold(page, 'Blues')).toHaveAttribute('aria-expanded', 'true');
  await expect(fold(page, 'Reds')).toHaveAttribute('aria-expanded', 'false');
});

test('an option’s own settings never hide in a folded group', async ({
  page,
}) => {
  await opened(page, 'layer:gradient');
  await expect(fold(page, 'Noise')).toHaveCount(0);
  await panelOf(page)
    .getByRole('button', { name: 'Noise', exact: true })
    .click();
  await expect(group(page, 'Noise').getByLabel('Color model')).toBeVisible();

  // Of another layer, from the first group: open when it is next looked at.
  const { stepId } = await add(page, 'layer:path');
  await select(page, stepId);
  const { selectionBar } = ui(page);
  await selectionBar.getByLabel('Fill type').selectOption('gradient');
  await openSettings(page);
  await expect(fold(page, 'Fill')).toHaveAttribute('aria-expanded', 'true');
  await expect(number(group(page, 'Fill'), 'Gradient angle')).toBeVisible();
});

test('marks what differs from the defaults, set by hand or by an agent, and nothing moves for it', async ({
  page,
}) => {
  const id = await opened(page, 'layer:selective-color');
  const panel = panelOf(page);
  await settle(page);
  const places = () =>
    panel.locator('label, input[type="number"], h3 button').evaluateAll((all) =>
      all.map((one) => {
        const { x, y, width, height } = one.getBoundingClientRect();
        return [x, y, width, height].map(Math.round).join();
      }),
    );
  const before = await places();
  expect(await marks(panel)).toEqual([]);

  await number(panel, 'Reds cyan').fill('20');
  await expect.poll(() => marks(panel)).toEqual(['redsCyan']);
  expect(await places()).toEqual(before);
  await number(panel, 'Reds cyan').fill('0');
  await expect.poll(() => marks(panel)).toEqual([]);

  // An agent's, in a folded group: how many, on its name.
  await call(page, 'set_values', {
    photoId: null,
    stepId: id,
    values: { bluesCyan: 10, bluesBlack: 5, redsBlack: 3 },
  });
  await expect.poll(() => marks(panel)).toEqual(['redsBlack']);
  await expect(fold(page, 'Blues')).toHaveAccessibleName('Blues 2 changed');
  expect(await places()).toEqual(before);
  await fold(page, 'Blues').click();
  await expect(fold(page, 'Blues')).toHaveAccessibleName('Blues');
  await expect
    .poll(() => marks(group(page, 'Blues')))
    .toEqual(['bluesCyan', 'bluesBlack']);
});

test('one value goes back right after a drag, as one undo of its own', async ({
  page,
}) => {
  const id = await opened(page, 'layer:exposure');
  const panel = panelOf(page);
  const slider = panel.getByRole('group', { name: 'Exposure', exact: true });
  const track = await slider.boundingBox();
  if (!track) throw new Error('no slider');
  const y = track.y + track.height / 2;
  await page.mouse.move(track.x + track.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(track.x + track.width * 0.7, y, { steps: 5 });
  await page.mouse.up();
  const box = number(panel, 'Exposure');
  const dragged = Number(await box.inputValue());
  expect(dragged).not.toBe(0);
  await panel.getByRole('button', { name: 'Reset exposure' }).click();
  await expect(box).toHaveValue('0');
  expect(await marks(panel)).toEqual([]);
  expect((await values(page, id)).exposure).toBeUndefined();

  // The keyboard is in its number box, where nothing was typed.
  await expect(box).toBeFocused();
  await page.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(async () => (await values(page, id)).exposure)
    .toBe(dragged);
  await page.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(async () => (await values(page, id)).exposure)
    .toBeUndefined();
});

test('a group goes back alone, and Reset values only the layer’s own', async ({
  page,
}) => {
  const set = { redsCyan: 10, bluesCyan: 20, opacity: 60, mask: 'rect' };
  const id = await opened(page, 'layer:selective-color', set);
  const panel = panelOf(page);
  await panel.getByRole('button', { name: 'Reset blues settings' }).click();
  await expect
    .poll(async () => (await values(page, id)).bluesCyan)
    .toBeUndefined();
  expect(await values(page, id)).toMatchObject({
    redsCyan: 10,
    opacity: 60,
    mask: 'rect',
  });
  const all = panel.getByRole('button', { name: 'Reset values' });
  await expect(all).toHaveAttribute('aria-disabled', 'false');
  await all.click();
  await expect(all).toHaveAttribute('aria-disabled', 'true');
  const left = await values(page, id);
  expect(left).toMatchObject({ opacity: 60, mask: 'rect' });
  expect(left.redsCyan).toBeUndefined();
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await values(page, id)).redsCyan).toBe(10);
});

test('Reset values puts back the radius the method hid too', async ({
  page,
}) => {
  const id = await opened(page, 'layer:blur');
  const panel = panelOf(page);
  await number(panel, 'Strength').fill('40');
  await panel.locator('[data-method="motion"]').click();
  await expect(number(panel, 'Strength')).toHaveCount(0);
  await panel.getByRole('button', { name: 'Reset values' }).click();
  await expect(panel.locator('[data-method="gaussian"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(number(panel, 'Strength')).toHaveValue('1.5');
  const left = await values(page, id);
  expect(left.radius).toBeUndefined();
  expect(left.method).toBeUndefined();
});

test('no setting shows twice: what a text and a shape show first is not in the form under it', async ({
  page,
}) => {
  const panel = panelOf(page);
  const names = () =>
    panel
      .locator('label')
      .evaluateAll((all) => all.map((one) => one.textContent));
  for (const [toolId, once] of [
    ['layer:text', ['Text', 'Color']],
    ['layer:shape', []],
  ] as const) {
    const { stepId } = await add(page, toolId);
    await select(page, stepId);
    await expect(panel.locator(`[data-step="${stepId}"]`)).toBeVisible();
    const folded = panel.locator('h3 button[aria-expanded="false"]');
    while (await folded.count()) await folded.first().click();
    for (const name of once) {
      expect(
        (await names()).filter((each) => each === name),
        `${toolId} ${name}`,
      ).toHaveLength(1);
    }
  }
  // Every shape there is, as a tile; the choice of it isn't in the form.
  const shapes = panel.getByRole('toolbar', { name: 'Shape' });
  await expect(shapes.getByRole('button')).toHaveCount(7);
  await shapes.getByRole('button', { name: 'Arrow' }).click();
  await expect(shapes.getByRole('button', { name: 'Arrow' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(await names()).not.toContain('Shape');
});

test('follows what is selected: its name and values, from the top, nothing half typed carried over', async ({
  page,
}) => {
  const blur = await add(page, 'layer:blur', { radius: 7 });
  const id = await opened(page, 'layer:selective-color');
  const panel = panelOf(page);
  // The values scroll themselves.
  const scroller = panel;
  await fold(page, 'Blues').click();
  await fold(page, 'Yellows').click();
  await scroller.evaluate((each) => {
    each.scrollTop = each.scrollHeight;
  });
  const typed = number(panel, 'Blues cyan');
  await typed.focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('-');
  await select(page, blur.stepId);
  const title = ui(page).column.getByRole('heading', { level: 2 });
  await expect(title).toHaveText('Blur');
  await expect(number(panel, 'Strength')).toHaveValue('7');
  expect(await scroller.evaluate((each) => each.scrollTop)).toBe(0);
  expect(await marks(panel)).toEqual(['radius']);

  // The photo's own, until a layer is selected again.
  const { layers } = ui(page);
  await layers.getByRole('listitem').last().getByRole('button').first().click();
  await expect(title).toHaveText('Photo');
  await select(page, id);
  await expect(title).toHaveText('Selective color');
  expect(await marks(panel)).toEqual([]);
});

test('a number only passed through stays as it is: a box shows it rounded', async ({
  page,
}) => {
  const placement = {
    x: 0.12345,
    y: 0.23456,
    width: 0.34567,
    height: 0.45678,
    rotation: 12.3456,
  };
  const id = await opened(page, 'layer:shape', { placement });
  const before = (await values(page, id)).placement;
  expect(before).toMatchObject(placement);
  await fold(page, 'Placement').click();
  for (const side of ['left', 'top', 'width', 'height', 'rotation']) {
    const box = number(panelOf(page), `Placement ${side}`);
    await box.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(box).not.toBeFocused();
  }
  expect((await values(page, id)).placement).toEqual(before);
});

test('several layers picked at once show no one layer’s values', async ({
  page,
}) => {
  const one = await opened(page, 'layer:path');
  const other = await add(page, 'layer:path', { fill: '#ff0000' });
  await call(page, 'select', { photoId: null, id: one, same: 'kind' });
  const { column, selectionBar } = ui(page);
  await expect(column.getByRole('heading', { level: 2 })).toHaveText(
    '2 selected',
  );
  await expect(selectionBar.getByLabel('Fill type')).toHaveCount(0);
  // One of them again: its own.
  await select(page, other.stepId);
  await expect(
    panelOf(page).locator(`[data-step="${other.stepId}"]`),
  ).toBeVisible();
});

test('works with the keyboard alone, says what changed, and keeps its place', async ({
  page,
}) => {
  await opened(page, 'layer:selective-color', { redsCyan: 10, bluesCyan: 20 });
  const panel = panelOf(page);
  const cyan = number(panel, 'Reds cyan');
  await expect(cyan).toHaveAccessibleDescription('Changed');
  await panel.getByRole('button', { name: 'Reset reds cyan' }).focus();
  await page.keyboard.press('Enter');
  await expect(cyan).toHaveValue('0');
  await expect(cyan).toBeFocused();
  await expect(cyan).toHaveAccessibleDescription('');

  const blues = fold(page, 'Blues');
  await blues.focus();
  await page.keyboard.press('Enter');
  await expect(blues).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Space');
  await expect(blues).toHaveAttribute('aria-expanded', 'false');
  // Tab: from the group's name to its reset.
  await page.keyboard.press('Tab');
  await expect(
    panel.getByRole('button', { name: 'Reset blues settings' }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(blues).toBeFocused();
  await expect(blues).toHaveAccessibleName('Blues');

  await cyan.fill('5');
  const all = panel.getByRole('button', { name: 'Reset values' });
  await all.focus();
  await page.keyboard.press('Enter');
  await expect(cyan).toHaveValue('0');
  await expect(all).toBeFocused();
  await expect(all).toHaveAttribute('aria-disabled', 'true');
});
