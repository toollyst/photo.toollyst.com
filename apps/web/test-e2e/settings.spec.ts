import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  openWithPicker,
  photo,
  stubEraseModel,
  test,
  ui,
} from './fixtures';

/*
 * Settings: one dialog, its sections on the left and the picked one beside
 * them. On the web: General (the language), On this device (the models),
 * Your work (Recent and recipes), Keys and About. The AI is the app's.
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
  await expect(keys).toContainText('Duplicate⌘J');
  // ⌘, is the app's menu: a browser keeps it.
  await expect(keys).not.toContainText('⌘,');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
  await ui(page).topBar.getByRole('button', { name: 'Settings' }).click();
  await expect(dialog.getByRole('tab', { name: 'Keys' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('another language opens the page in it', async ({ page }) => {
  await page.goto('/tools');
  const dialog = await openSettings(page);
  await dialog.getByRole('combobox', { name: 'Language' }).selectOption('ko');
  await expect(page).toHaveURL(/\/ko\/tools$/);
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
  await expect(models.getByRole('listitem')).toHaveCount(5);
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

test('Your work keeps Recent, asking before it forgets, and lists recipes', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await openWithPicker(page, [photo('kept.png', 640, 400)]);
  await page.keyboard.press('t');
  await expect(ui(page).layerRows).toHaveCount(2);
  const saved = await callTool(
    page,
    'save_recipe',
    { photoId: null, name: LONG_NAME.slice(0, 80), ids: null },
    'auto',
  );
  expect(saved.isError, saved.text).toBeFalsy();
  await ui(page).homeButton.click();
  await expect(ui(page).recent.getByRole('listitem')).toHaveCount(1);

  const dialog = await openSettings(page, 'Your work');
  const keep = dialog.getByRole('switch', { name: /^Keep my work in Recent/ });
  await expect(keep).toBeChecked();
  await expect(dialog).toContainText('Keep my work in Recent · 1 work');
  const recipes = dialog.getByRole('list', { name: 'My recipes' });
  await expect(recipes.getByRole('listitem')).toHaveCount(1);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'your work');

  // A recipe's link, and deleting it with an Undo.
  await recipes.getByRole('button', { name: /^Copy a link to / }).click();
  await expect(page.getByText('Link copied')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    '#recipe=',
  );
  await recipes.getByRole('button', { name: /^Delete / }).click();
  await expect(recipes).toHaveCount(0);
  await expect(dialog.getByRole('status')).toHaveText(/^Deleted “/);
  await expectNoHorizontalOverflow(page);
  await dialog.getByRole('button', { name: 'Undo' }).click();
  await expect(recipes.getByRole('listitem')).toHaveCount(1);
  await expect(dialog.getByRole('status')).toHaveCount(0);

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
  await dialog.getByRole('button', { name: 'Send feedback' }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole('dialog', { name: 'Send feedback' }),
  ).toBeVisible();
});
