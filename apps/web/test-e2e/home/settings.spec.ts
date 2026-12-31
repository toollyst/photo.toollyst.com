import { expectCountFits, holdModelDownloads } from '../files/held-download';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  keyShown,
  LONG_NAME,
  openWithPicker,
  photo,
  stubEraseModel,
  test,
  ui,
} from '../fixtures';
import { checker } from '../walk';

/*
 * Settings: one dialog, its sections on the left and the picked one beside
 * them. On the web: General (the language), On this device (the models),
 * Your work (Recent), Keys and About. The AI is the app's.
 */

const settings = (page: import('@playwright/test').Page) =>
  page.getByRole('dialog', { name: 'Settings' });

/** Opens Settings from the gear on Home, at a section. */
async function openSettings(
  page: import('@playwright/test').Page,
  section?: string,
) {
  await ui(page).home.getByRole('button', { name: 'Settings' }).click();
  await expect(settings(page)).toBeVisible();
  if (section) {
    await settings(page)
      .getByRole('tab', { name: new RegExp(`^${section}`) })
      .click();
  }
  return settings(page);
}

test('opens from Home and the editor, with the web’s sections', async ({
  page,
}) => {
  await page.goto('/');
  const dialog = await openSettings(page);
  await expect(dialog.getByRole('tab')).toHaveText([
    'General',
    'On this device',
    'Your work',
    'Keys',
    'About',
  ]);
  // General first, its language as the page's.
  await expect(dialog.getByRole('tab', { name: 'General' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(dialog.getByRole('combobox', { name: 'Language' })).toHaveValue(
    'en',
  );
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'settings');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // In the editor, beside Send feedback; where it was left.
  await openWithPicker(page, [photo(LONG_NAME, 640, 400)]);
  await ui(page).topBar.getByRole('button', { name: 'Settings' }).click();
  await dialog.getByRole('tab', { name: 'Keys' }).click();
  const keys = dialog.getByRole('tabpanel', { name: 'Keys' });
  for (const group of ['Tools', 'View', 'Layers', 'Photo']) {
    await expect(keys.getByRole('region', { name: group })).toBeVisible();
  }
  await expect(keys).toContainText('SelectV');
  await expect(keys).toContainText(`Duplicate${keyShown('⌘J')}`);
  // ⌘, is the app's menu: a browser keeps it.
  await expect(keys).not.toContainText(keyShown('⌘,'));
  // The section's own: the one before it may still be on its way out.
  await keys.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
  await ui(page).topBar.getByRole('button', { name: 'Settings' }).click();
  await expect(dialog.getByRole('tab', { name: 'Keys' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('Keys binds every command again: it works, asks before taking a key, resets, and stays', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('keys.png', 640, 400)]);
  const { layerRows, topBar, dock } = ui(page);
  await page.keyboard.press('t');
  await expect(layerRows).toHaveCount(2);
  // The text, picked from its row: the keys are the editor's, not the words'.
  const pickText = () => layerRows.first().getByRole('button').first().click();
  await pickText();

  const dialog = settings(page);
  const keys = dialog.getByRole('tabpanel', { name: 'Keys' });
  const openKeys = async () => {
    await topBar.getByRole('button', { name: 'Settings' }).click();
    await dialog.getByRole('tab', { name: 'Keys' }).click();
  };
  const row = (name: string) =>
    keys.getByRole('button', { name: new RegExp(`^${name} `) });
  await openKeys();
  await expect(keys.getByRole('button', { name: 'Reset all' })).toBeDisabled();
  await expect(row('Duplicate')).toHaveText(keyShown('⌘J'));
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'keys');

  // Pressed, it records the next keys: ⌥D for Duplicate.
  await row('Duplicate').click();
  await expect(row('Duplicate')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Alt+d');
  await expect(row('Duplicate')).toHaveAttribute('aria-pressed', 'false');
  await expect(row('Duplicate')).toHaveText(keyShown('⌥D'));
  await expect(
    keys.getByRole('button', { name: 'Reset Duplicate' }),
  ).toBeVisible();
  await expect(keys.getByRole('button', { name: 'Reset all' })).toBeEnabled();

  // Esc leaves a binding as it was, and keeps Settings open.
  await row('Text').click();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await expect(row('Text')).toHaveText('T');

  // In the editor: ⌥D duplicates, ⌘J no longer does.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await pickText();
  await page.keyboard.press('ControlOrMeta+j');
  await expect(layerRows).toHaveCount(2);
  await page.keyboard.press('Alt+d');
  await expect(layerRows).toHaveCount(3);
  // The menus say the new key.
  await layerRows.first().click({ button: 'right' });
  await expect(
    page.getByRole('menuitem', { name: /^Duplicate/ }),
  ).toContainText(keyShown('⌥D'));
  await page.keyboard.press('Escape');

  // A key another command has: it asks, and Use here takes it.
  await openKeys();
  await row('Lock').click();
  await page.keyboard.press('Alt+d');
  const ask = page.getByRole('dialog').filter({ hasText: 'is used by' });
  await expect(ask).toContainText(`${keyShown('⌥D')} is used by Duplicate.`);
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(row('Lock')).toHaveText('/');
  await row('Lock').click();
  await page.keyboard.press('Alt+d');
  await ask.getByRole('button', { name: 'Use here' }).click();
  await expect(row('Lock')).toHaveText(keyShown('⌥D'));
  await expect(row('Duplicate')).toHaveText('None');

  // A fixed key is not taken.
  await row('Crop').click();
  await page.keyboard.press('ArrowLeft');
  const kept = page.getByRole('dialog').filter({ hasText: 'is kept for' });
  await expect(kept).toContainText('← is kept for Move by 1 px (⇧ 10 px).');
  await kept.getByRole('button', { name: 'OK' }).click();
  await expect(row('Crop')).toHaveText('C');

  // ⌫ takes a key away: C no longer crops.
  await row('Crop').click();
  await page.keyboard.press('Backspace');
  await expect(row('Crop')).toHaveText('None');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.keyboard.press('c');
  await expect(dock.getByRole('button', { name: 'Crop' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );

  // Kept on the device: the same after a reload, on Home too.
  await page.goto('/');
  await openSettings(page, 'Keys');
  await expect(row('Lock')).toHaveText(keyShown('⌥D'));
  await expect(row('Crop')).toHaveText('None');

  // One back, then all.
  await keys.getByRole('button', { name: 'Reset Lock' }).click();
  await expect(row('Lock')).toHaveText('/');
  await keys.getByRole('button', { name: 'Reset all' }).click();
  await expect(row('Duplicate')).toHaveText(keyShown('⌘J'));
  await expect(row('Crop')).toHaveText('C');
  await expect(keys.getByRole('button', { name: 'Reset all' })).toBeDisabled();
  await page.reload();
  await openSettings(page, 'Keys');
  await expect(row('Duplicate')).toHaveText(keyShown('⌘J'));
});

test('another language opens the page in it', async ({ page }) => {
  await page.goto('/');
  const dialog = await openSettings(page);
  await dialog.getByRole('combobox', { name: 'Language' }).selectOption('ko');
  await expect(page).toHaveURL(/\/ko$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await ui(page).home.getByRole('button', { name: '설정' }).click();
  await expect(
    page
      .getByRole('dialog', { name: '설정' })
      .getByRole('combobox', { name: '언어' }),
  ).toHaveValue('ko');
});

test('On this device lists the models; one can go, a failed download says so', async ({
  page,
}) => {
  await stubEraseModel(page);
  // Downloads arrive broken: the check fails them.
  await page
    .context()
    .route('https://huggingface.co/**', (route) =>
      route.fulfill({ body: 'not the model' }),
    );
  await page.goto('/');
  const dialog = await openSettings(page, 'On this device');
  const models = dialog.getByRole('list', { name: 'Models' });
  await expect(models).toHaveAttribute('aria-busy', 'false');
  await expect(models.getByRole('listitem')).toHaveCount(12);
  const remove = models.getByRole('listitem').filter({ hasText: /^Remove/ });
  await expect(remove).toContainText('Big LaMa (512) · Apache-2.0');
  await expect(remove).toContainText('On device');
  await expect(dialog).toContainText(/Using [\d.]+ MB/);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'models');

  await remove.getByRole('button', { name: 'Remove the Remove model' }).click();
  await expect(
    remove.getByRole('button', { name: 'Download the Remove model' }),
  ).toBeVisible();

  const subject = models.getByRole('listitem').filter({ hasText: /^Subject/ });
  await subject
    .getByRole('button', { name: 'Download the Subject model' })
    .click();
  await expect(page.getByText('Couldn’t download it')).toBeVisible();
  await expect(
    subject.getByRole('button', { name: 'Download the Subject model' }),
  ).toHaveText('Try again');
});

test('a download’s count fits its column at the narrowest window, and holds its width', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  const held = await holdModelDownloads(page);
  await page.goto('/');
  const dialog = await openSettings(page, 'On this device');
  const models = dialog.getByRole('list', { name: 'Models' });
  await expect(models).toHaveAttribute('aria-busy', 'false');
  const row = models.getByRole('listitem').filter({ hasText: /^Remove/ });
  await row.getByRole('button', { name: 'Download the Remove model' }).click();
  await held.send(500_000);
  await expect(row).toContainText('488 KB of 198.4 MB');
  const { problems, check } = checker(page);
  await check('downloading');
  await expectNoHorizontalOverflow(page);
  const cancel = row.getByRole('button', {
    name: 'Stop downloading the Remove model',
  });
  await expectCountFits(
    row,
    row.getByRole('progressbar', { name: 'Downloading the Remove model' }),
    cancel,
    () => held.send(10 * 1024 * 1024),
    /10\.5 MB of 198\.4 MB/,
  );
  await check('downloading, further');
  await expectNoHorizontalOverflow(page);
  expect(problems).toEqual([]);

  await cancel.click();
  await expect(
    row.getByRole('button', { name: 'Download the Remove model' }),
  ).toBeVisible();
});

test('a section picked takes the last one’s place at once, never laid out beside it', async ({
  page,
}) => {
  await page.goto('/');
  const dialog = await openSettings(page, 'About');
  await expect(dialog.getByRole('tabpanel')).toHaveCount(1);
  // Every frame: how many sections show, and how wide each is.
  await page.evaluate(() => {
    const seen = new Set<string>();
    (window as unknown as { seen: Set<string> }).seen = seen;
    const look = () => {
      const widths = [...document.querySelectorAll('[role="tabpanel"]')]
        .map((panel) => Math.round(panel.getBoundingClientRect().width))
        .filter((width) => width > 0);
      seen.add(widths.join(' and '));
      requestAnimationFrame(look);
    };
    look();
  });
  for (const section of ['Your work', 'Keys', 'General']) {
    await dialog.getByRole('tab', { name: new RegExp(`^${section}`) }).click();
    await expect(dialog.getByRole('tabpanel')).toHaveCount(1);
  }
  const seen = await page.evaluate(() => [
    ...(window as unknown as { seen: Set<string> }).seen,
  ]);
  expect(seen).toHaveLength(1);
});

test('Your work keeps Recent, asking before it forgets', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [photo('kept.png', 640, 400)]);
  await page.keyboard.press('t');
  await expect(ui(page).layerRows).toHaveCount(2);
  await ui(page).homeButton.click();
  await expect(ui(page).recent.getByRole('listitem')).toHaveCount(1);

  const dialog = await openSettings(page, 'Your work');
  const keep = dialog.getByRole('switch', { name: /^Keep my work in Recent/ });
  await expect(keep).toBeChecked();
  await expect(dialog).toContainText('Keep my work in Recent · 1 work');
  await expect(dialog).not.toContainText('1 works');
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'your work');

  // Turning it off forgets the kept works: it asks first.
  await keep.click();
  const ask = page.getByRole('alertdialog', {
    name: 'Stop keeping your work?',
  });
  await expect(ask).toContainText(
    'The 1 work in Recent goes from this browser.',
  );
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(keep).toBeChecked();
  await keep.click();
  await ask.getByRole('button', { name: 'Stop keeping' }).click();
  await expect(keep).not.toBeChecked();
  await page.keyboard.press('Escape');
  await expect(ui(page).recent).toHaveCount(0);

  // Off after a reload too, and on again without asking.
  await page.reload();
  await openSettings(page, 'Your work');
  await expect(keep).not.toBeChecked();
  await keep.click();
  await expect(keep).toBeChecked();
});

test('About says the version and hands over to Send feedback', async ({
  page,
}) => {
  await page.goto('/');
  const dialog = await openSettings(page, 'About');
  await expect(dialog).toContainText('Web · updates with the page');
  await expect(dialog).toContainText(
    'Your photos are edited on this browser and never uploaded.',
  );
  // Whose work it is made with, their licenses a link away.
  await expect(dialog).toContainText(
    'This product includes Gain Map technology under license by Adobe.',
  );
  await expect(dialog.getByRole('link')).toHaveText([
    'jSquash (Apache 2.0)',
    'libavif (BSD)',
    'libaom (BSD)',
    'AOM Patent License 1.0',
  ]);
  await expectNoCutText(page, 'About');
  await dialog.getByRole('button', { name: 'Send feedback' }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole('dialog', { name: 'Send feedback' }),
  ).toBeVisible();
});
