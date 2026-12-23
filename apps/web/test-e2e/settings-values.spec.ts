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
 * All settings and an effect's bar: what people set first on top, the rest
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

  const other = await add(page, 'layer:mixer');
  await select(page, other.stepId);
  await expect(fold(page, 'Red')).toHaveAttribute('aria-expanded', 'true');
  await select(page, id);
  await expect(fold(page, 'Blues')).toHaveAttribute('aria-expanded', 'true');
  await expect(fold(page, 'Reds')).toHaveAttribute('aria-expanded', 'false');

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

test('an option’s own settings never hide in a folded group, changed in the panel or in the bar', async ({
  page,
}) => {
  await opened(page, 'layer:gradient');
  await expect(fold(page, 'Noise')).toHaveCount(0);
  await panelOf(page)
    .getByRole('button', { name: 'Noise', exact: true })
    .click();
  await expect(group(page, 'Noise').getByLabel('Color model')).toBeVisible();

  // From the bar, the panel closed: open when it is next looked at.
  await page.keyboard.press('Escape');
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
  await panel.getByLabel('Method').selectOption('motion');
  await expect(number(panel, 'Strength')).toHaveCount(0);
  await panel.getByRole('button', { name: 'Reset values' }).click();
  await expect(panel.getByLabel('Method')).toHaveValue('gaussian');
  await expect(number(panel, 'Strength')).toHaveValue('1.5');
  const left = await values(page, id);
  expect(left.radius).toBeUndefined();
  expect(left.method).toBeUndefined();
});

test('no setting shows twice: the bar has the first group, and its name alone while the panel is open, never both for a frame', async ({
  page,
}) => {
  const { stepId } = await add(page, 'layer:selective-color');
  await select(page, stepId);
  const { selectionBar } = ui(page);
  const bar = selectionBar.getByRole('spinbutton');
  await expect(bar).toHaveCount(4);
  await expect(number(selectionBar, 'Reds cyan')).toBeVisible();
  // Every frame from here: whether a tall bar and the panel are both there.
  await page.evaluate(() => {
    const seen = { both: 0, neither: 0, frames: 0 };
    (window as unknown as { __seen: typeof seen }).__seen = seen;
    const look = () => {
      const panel = [
        ...document.querySelectorAll('section[role="dialog"]'),
      ].some((each) => each.querySelector('[data-step]'));
      const tall =
        (document.querySelector('[data-bar] > section:not([role])')
          ?.clientHeight ?? 0) > 100;
      seen.frames += 1;
      if (panel && tall) seen.both += 1;
      if (!panel && !tall) seen.neither += 1;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await openSettings(page);
  await expect(
    selectionBar.locator('> section:not([role])').getByRole('spinbutton'),
  ).toHaveCount(0);
  await expect(
    selectionBar.getByRole('button', { name: 'More' }),
  ).toBeVisible();
  await expect(number(panelOf(page), 'Reds cyan')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(panelOf(page)).toHaveCount(0);
  await expect(bar).toHaveCount(4);
  const seen = await page.evaluate(
    () => (window as unknown as { __seen: Record<string, number> }).__seen,
  );
  expect(seen.frames).toBeGreaterThan(5);
  expect(seen).toMatchObject({ both: 0, neither: 0 });
});

test('follows what is selected: its name and values, from the top, nothing half typed carried over', async ({
  page,
}) => {
  const blur = await add(page, 'layer:blur', { radius: 7 });
  const id = await opened(page, 'layer:selective-color');
  const panel = panelOf(page);
  const scroller = panel.locator('div.overflow-y-auto').first();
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
  await expect(panel).toHaveAccessibleName('Blur');
  await expect(number(panel, 'Strength')).toHaveValue('7');
  expect(await scroller.evaluate((each) => each.scrollTop)).toBe(0);
  expect(await marks(panel)).toEqual(['radius']);

  // The photo has no settings: no panel, until a layer is selected again.
  const { layers } = ui(page);
  await layers.getByRole('listitem').last().getByRole('button').first().click();
  await expect(panelOf(page)).toHaveCount(0);
  await select(page, id);
  await expect(panel).toHaveAccessibleName('Selective color');
  expect(await marks(panel)).toEqual([]);
  // Closed, it stays closed.
  await page.keyboard.press('Escape');
  await select(page, blur.stepId);
  await expect(panelOf(page)).toHaveCount(0);
});

test('several layers picked at once show no one layer’s values', async ({
  page,
}) => {
  const one = await opened(page, 'layer:path');
  const other = await add(page, 'layer:path', { fill: '#ff0000' });
  await call(page, 'select', { photoId: null, id: one, same: 'kind' });
  await expect(panelOf(page)).toHaveCount(0);
  await expect(ui(page).selectionBar.getByLabel('Fill type')).toHaveCount(0);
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
