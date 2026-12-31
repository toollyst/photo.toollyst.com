import type { Locator, Page } from '@playwright/test';

import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  openWithPicker,
  photo,
  settle,
  stubAgPsd,
  stubCutoutModel,
  test,
  ui,
} from '../fixtures';
import {
  faintTextContrasts,
  homeWithRecent,
  LONG_HANGUL,
  nameReach,
} from '../polish';

/*
 * The editor and Home, held to the UI rules (AGENTS.md › UI/UX 원칙) where a
 * review found them broken (RT-63 … RT-92): what a slow step says, what
 * Escape closes, names that are never cut, quiet text that still reads.
 */

/** Where an element is, failing when it is not on the page. */
async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('not on the page');
  return box;
}

const overlaps = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) =>
  a.x < b.x + b.width - 0.5 &&
  b.x < a.x + a.width - 0.5 &&
  a.y < b.y + b.height - 0.5 &&
  b.y < a.y + a.height - 0.5;

/** Back to Home from the editor, as the top bar's name does. */
async function goHome(page: Page) {
  await ui(page).homeButton.click();
  await expect(ui(page).home).toBeVisible();
}

test('RT-63: a slow layer says what it is doing on the canvas, without moving anything', async ({
  page,
}) => {
  // The subject model's runtime arrives late: the cut-out takes a while.
  await stubCutoutModel(page, { delay: 4000 });
  await page.goto('/');
  await openWithPicker(page, [photo('product.png', 320, 200)]);
  const { editor, stage } = ui(page);
  const before = await boxOf(stage);
  await callTool(
    page,
    'add_layer',
    { photoId: null, toolId: 'layer:cutout', values: null, layerId: null },
    'auto',
  );
  // The slow part is the runtime arriving: what the canvas says meanwhile.
  const status = editor
    .getByRole('status')
    .filter({ hasText: 'Loading the background remover…' });
  await expect(status).toBeVisible();
  // Over the photo, not in its flow: the photo stays where it was.
  expect(await boxOf(stage)).toEqual(before);
  await expectNoCutText(page, 'the canvas while a layer is slow');
  await expect(status).toBeHidden({ timeout: 20_000 });
});

test('RT-88: Escape in the font search closes the search, not All settings', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 400)]);
  const { selectionBar } = ui(page);
  await page.keyboard.press('t');
  await selectionBar.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'All settings' }).click();
  const panel = page.getByRole('dialog', { name: 'Text' });
  await expect(panel).toBeVisible();
  await panel.getByRole('combobox', { name: /^Font:/ }).click();
  const search = page.getByPlaceholder('Search fonts');
  await expect(search).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(search).toBeHidden();
  await expect(panel).toBeVisible();
  // A second Escape is the panel's own.
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});

test('RT-153: a long text grows its box to a cap, then scrolls inside', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 400)]);
  const { selectionBar } = ui(page);
  await page.keyboard.press('t');
  await selectionBar.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'All settings' }).click();
  const panel = page.getByRole('dialog', { name: 'Text' });
  const box = panel.getByRole('textbox', { name: 'Text', exact: true });
  // A story of 5,000 lines, pasted at once: in one go, not line by line
  // through the browser's editing (seconds that grow with the square).
  const story = Array.from({ length: 5_000 }, (_, i) => `line ${i}`).join('\n');
  const started = Date.now();
  await box.evaluate((field, text) => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    (field as HTMLTextAreaElement).select();
    field.dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, story);
  await expect(box).toHaveValue(story);
  expect(Date.now() - started).toBeLessThan(5_000);
  const sizes = await box.evaluate((field) => ({
    height: field.getBoundingClientRect().height,
    inside: field.scrollHeight,
    screen: window.innerHeight,
  }));
  expect(sizes.height).toBeLessThanOrEqual(sizes.screen * 0.4 + 1);
  expect(sizes.inside).toBeGreaterThan(sizes.height * 10);
  // What is under it stays in reach: the panel's own scroll holds no story.
  await expect(panel.getByRole('combobox', { name: /^Font:/ })).toBeVisible();
});

test('RT-90: Export shows that it is working while the file is made', async ({
  page,
}) => {
  await stubAgPsd(page);
  // Photoshop's writer arrives late: the PSD takes a while.
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/ag-psd@*/**', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      await route.fallback();
    });
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 400)]);
  await ui(page).topBar.getByRole('button', { name: 'Export' }).click();
  const panel = page.getByRole('dialog', { name: 'Export' });
  await panel.getByRole('radio', { name: /^PSD/ }).click();
  const save = panel.getByRole('button', { name: 'Save…' });
  const copy = panel.getByRole('button', { name: 'Copy' });
  const before = [await boxOf(save), await boxOf(copy)];
  const download = page.waitForEvent('download');
  await save.click();
  await expect(panel.locator('[aria-busy="true"]')).toHaveCount(1);
  await expect(save.locator('[data-slot="spinner"]')).toBeVisible();
  // The spinner stands where the icon was: the buttons stay as they were.
  expect([await boxOf(save), await boxOf(copy)]).toEqual(before);
  expect((await download).suggestedFilename()).toMatch(/\.psd$/);
});

test('RT-91: the ruler’s name stays put while its value changes', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 400)]);
  await ui(page).dock.getByRole('button', { name: 'Adjust' }).click();
  const pop = page.getByRole('dialog', { name: 'Adjust' });
  const ruler = pop.getByRole('slider');
  await expect(ruler).toHaveAttribute('aria-valuenow', '0');
  await settle(page);
  // The name and value over the ruler, and the name's own words.
  const label = pop.locator(':has(+ [role="slider"])');
  const where = () =>
    label.evaluate((el) => {
      const range = document.createRange();
      const name = [...el.childNodes].find(
        (node) => node.nodeType === Node.TEXT_NODE,
      );
      if (!name) throw new Error('no name');
      range.selectNodeContents(name);
      const words = range.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return [box.x, box.width, words.x].map((n) => Math.round(n * 2) / 2);
    });
  const before = await where();
  await ruler.focus();
  for (const [press, value] of [
    ['ArrowRight', '1'],
    ['Shift+ArrowRight', '11'],
    ['End', '100'],
    ['Home', '-100'],
  ]) {
    await page.keyboard.press(press);
    await expect(ruler).toHaveAttribute('aria-valuenow', value);
    expect(await where()).toEqual(before);
  }
});

test('RT-85: a long Hangul name is whole on the top bar and over the photo, at the narrowest window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/');
  await openWithPicker(page, [photo(LONG_HANGUL, 640, 400)]);
  const { topBar, homeButton, stage } = ui(page);
  const title = topBar.getByRole('heading', { level: 1 });
  // Never cut by character count: the whole name, wrapped where it must.
  await expect(title).toHaveText(LONG_HANGUL);
  await expect(stage.getByText(LONG_HANGUL)).toBeVisible();
  const name = await boxOf(title);
  for (const neighbour of [
    homeButton,
    topBar.getByRole('button', { name: 'Export' }),
    topBar.getByText('Edited', { exact: false }),
  ]) {
    if (!(await neighbour.isVisible())) continue;
    expect(overlaps(name, await boxOf(neighbour))).toBe(false);
  }
  // Whole, or behind a scrollbar that says there is more.
  expect(await nameReach(title)).toBeNull();
  expect(
    await nameReach(
      stage.locator('p').filter({ has: page.getByText(LONG_HANGUL) }),
    ),
  ).toBeNull();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'a long Hangul name');
});

test('RT-92: a long name on Home’s shortest card is never cut', async ({
  page,
}) => {
  // A panorama: the shortest a card gets, half its width.
  const card = await homeWithRecent(page, LONG_NAME);
  await card.hover();
  await settle(page);
  // Its name and when, whole or behind a scrollbar that says there is more.
  const caption = card.locator(':scope > span[aria-hidden]').filter({
    hasText: 'IMG2026',
  });
  expect(await nameReach(caption)).toBeNull();
});

test('RT-66: Remove from Recent says it is done', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [photo('kept.png')]);
  await page.keyboard.press('t');
  await goHome(page);
  const card = ui(page).recent.getByRole('button', { name: /^kept\.png/ });
  await card.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Remove from Recent' }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByText('Removed kept.png from Recent')).toBeVisible();
});

test('RT-87: Keys keeps its how-to behind a ?', async ({ page }) => {
  await page.goto('/');
  await ui(page).home.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByRole('tab', { name: 'Keys' }).click();
  await expect(dialog.getByText(/^Click a key to change it/)).toBeHidden();
  await dialog.getByRole('button', { name: 'How to change a key' }).click();
  await expect(page.getByText(/^Click a key to change it/)).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`RT-82: quiet text reads at 4.5:1 or more in ${scheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/');
    await openWithPicker(page, [photo('photo.png', 640, 400)]);
    await goHome(page);
    // Home's counts, Settings' headings and notes, New canvas' headings.
    const found = [...(await faintTextContrasts(page))];
    await ui(page).home.getByRole('button', { name: 'Settings' }).click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    for (const tab of ['Your work', 'Keys', 'On this device']) {
      await settings.getByRole('tab', { name: new RegExp(`^${tab}`) }).click();
      await settle(page);
      found.push(...(await faintTextContrasts(page)));
    }
    await page.keyboard.press('Escape');
    await expect(settings).toBeHidden();
    await ui(page).newCanvas.click();
    await expect(
      page.getByRole('dialog', { name: 'New canvas' }),
    ).toBeVisible();
    await settle(page);
    found.push(...(await faintTextContrasts(page)));
    expect(found.length).toBeGreaterThan(0);
    expect(found.filter((each) => each.ratio < 4.5)).toEqual([]);
  });
}

test('RT-113: ⌘Z and ⇧⌘Z leave the photo alone behind a modal dialog', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 400)]);
  const { topBar, layerRows } = ui(page);
  await page.keyboard.press('t');
  await expect(layerRows).toHaveCount(2);
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await topBar.getByRole('button', { name: 'Settings' }).click();
  await expect(settings).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
  await expect(layerRows).toHaveCount(2);
  // With nothing over it, the keys are the photo's again.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(layerRows).toHaveCount(1);
  await topBar.getByRole('button', { name: 'Settings' }).click();
  await expect(settings).toBeVisible();
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
  await expect(layerRows).toHaveCount(1);
});
