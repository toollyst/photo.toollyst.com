import {
  expect,
  keyShown,
  layerRows,
  openPhotos,
  photoName,
  solidPhoto,
  startWithAi,
  test,
} from './fixtures';

/*
 * The app is the studio (docs/release-plan.md): Home while nothing is open,
 * the Beginner editor once a photo is, the AI at Home's top and at the
 * dock's end. Light or dark, as the system is.
 */

const RED: [number, number, number] = [200, 40, 40];

test('the app opens on Home, light or dark as the system is', async ({
  page,
}) => {
  const theme = () =>
    page.evaluate(() => ({
      dark: document.documentElement.classList.contains('dark'),
      scheme: getComputedStyle(document.documentElement).colorScheme,
    }));
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.reload();
    await expect.poll(theme).toEqual({ dark: scheme === 'dark', scheme });
  }

  const home = page.getByRole('region', { name: 'Home' });
  await expect(
    home.getByRole('heading', { level: 1, name: 'What are we making?' }),
  ).toBeVisible();
  await expect(
    home.getByRole('button', { name: 'Start with AI' }),
  ).toBeVisible();
  await expect(
    home.getByRole('button', { name: `Open a photo ${keyShown('⌘O')}` }),
  ).toBeVisible();
  await expect(
    home.getByRole('button', { name: `New canvas ${keyShown('⌘N')}` }),
  ).toBeVisible();
  // Nothing made yet: Recent, empty.
  await expect(home.getByRole('heading', { name: /^Recent/ })).toBeVisible();
  await expect(home.getByText('Nothing here yet')).toBeVisible();
  await expect(home.getByRole('list', { name: 'Recent' })).toHaveCount(0);
});

test('Start with AI offers Claude Desktop and Claude Code, and can wait', async ({
  launch,
}) => {
  const { page } = await launch({
    env: { PHOTO_DESKTOP_CLAUDE_APP: 'none' },
  });
  await startWithAi(page);
  const choose = page.getByRole('dialog', { name: 'Start with AI' });
  await expect(
    choose.getByRole('button', { name: /^Claude Desktop/ }),
  ).toBeVisible();
  await expect(
    choose.getByRole('button', { name: /^Claude Code/ }),
  ).toBeVisible();

  // 04: not on this computer.
  await choose.getByRole('button', { name: /^Claude Desktop/ }).click();
  const find = page.getByRole('dialog', { name: 'Claude Desktop' });
  await expect(
    find.getByText('Claude Desktop isn’t on this computer yet.'),
  ).toBeVisible();
  await expect(find.getByRole('status')).toHaveText('Not found');
  await find.getByRole('button', { name: 'Back' }).click();

  // Not now: back to Home.
  await choose
    .getByRole('button', { name: 'Not now, I’ll edit by hand' })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'What are we making?' }),
  ).toBeVisible();
});

test('New canvas makes a blank photo in the editor', async ({ page }) => {
  await page
    .getByRole('button', { name: `New canvas ${keyShown('⌘N')}` })
    .click();
  const dialog = page.getByRole('dialog', { name: 'New canvas' });
  await dialog.getByRole('button', { name: /^Square/ }).click();
  await dialog.getByRole('button', { name: 'Black' }).click();
  await expect(dialog).toContainText('Square, 1080×1080, black background');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('region', { name: 'Photo' })).toContainText(
    '1080 × 1080',
  );
  await expect(layerRows(page)).toHaveCount(1);

  // ⌘N on Home asks again; Cancel leaves things as they were.
  await page.getByRole('button', { name: 'Toollyst Photo' }).click();
  await page.keyboard.press('ControlOrMeta+n');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
});

test('an opened photo shows in the Beginner editor, the AI at the dock’s end', async ({
  page,
}) => {
  await openPhotos(page, [solidPhoto('red.png', 80, 60, RED)]);
  await expect(photoName(page)).toHaveText('red.png');
  await expect(page.getByRole('region', { name: 'Photo' })).toContainText(
    '80 × 60',
  );
  await expect(layerRows(page)).toHaveCount(1);
  const dock = page.getByRole('toolbar', { name: 'Tools', exact: true });
  for (const name of ['Select', 'Hand tool', 'Brush', 'Text', 'Add']) {
    await expect(dock.getByRole('button', { name, exact: true })).toBeVisible();
  }
  // The tools on the photo are in the column.
  const tools = page.getByRole('toolbar', { name: 'Photo tools' });
  for (const name of ['Erase', 'Crop']) {
    await expect(
      tools.getByRole('button', { name, exact: true }),
    ).toBeVisible();
  }
  await expect(dock.getByRole('button').last()).toHaveAccessibleName(
    'AI · not connected',
  );
  // The AI is a group of its own, past Undo and Redo.
  const end = await dock.evaluate((bar) =>
    [...bar.children]
      .slice(-3)
      .map((child) =>
        child.getAttribute('aria-hidden') === 'true'
          ? '|'
          : child.getAttribute('aria-label'),
      ),
  );
  expect(end).toEqual(['Redo', '|', 'AI · not connected']);
  await dock.getByRole('button').last().click();
  const ai = page.getByRole('dialog', { name: 'AI' });
  await expect(ai).toContainText('No AI connected');
  await ai.getByRole('button', { name: 'Connect an AI' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Start with AI' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Home again, with the photo on Recent.
  await page.getByRole('button', { name: 'Toollyst Photo' }).click();
  await expect(
    page.getByRole('list', { name: 'Recent' }).getByRole('button'),
  ).toHaveAccessibleName(/^red\.png, /);
});

test('a photo has its address: Back, Forward and a reload find it again', async ({
  page,
}) => {
  await openPhotos(page, [solidPhoto('red.png', 80, 60, RED)]);
  await page.keyboard.press('t');
  await expect(layerRows(page)).toHaveCount(2);
  await expect(page).toHaveURL(/^app:\/\/photo\/works\/[\w-]+$/);
  const address = page.url();

  // Home is Back; Recent keeps it.
  await page.getByRole('button', { name: 'Toollyst Photo' }).click();
  await expect(page).toHaveURL('app://photo/');
  await expect(
    page.getByRole('list', { name: 'Recent' }).getByRole('button'),
  ).toHaveAccessibleName(/^red\.png, /);
  await page.goForward();
  await expect(photoName(page)).toHaveText('red.png');
  await expect(page).toHaveURL(address);

  // The app serves its studio there: the work opens from its address, its
  // photo found where it is on the disk.
  await page.reload();
  await expect(photoName(page)).toHaveText('red.png');
  await expect(layerRows(page)).toHaveCount(2);
  await expect(page).toHaveURL(address);
});

test('Help › Send Feedback… opens the feedback form', async ({ launch }) => {
  const { app, page } = await launch();
  await app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu()?.getMenuItemById('feedback')?.click(),
  );
  const form = page.getByRole('dialog', { name: 'Send feedback' });
  await expect(form).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(form).toBeHidden();
});

test('Settings… (⌘,) opens Settings with the app’s sections', async ({
  launch,
}) => {
  const { app, page } = await launch();
  const accelerator = await app.evaluate(
    ({ Menu }) =>
      Menu.getApplicationMenu()?.getMenuItemById('settings')?.accelerator,
  );
  expect(accelerator).toBe('CommandOrControl+,');
  await app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu()?.getMenuItemById('settings')?.click(),
  );
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await expect(settings.getByRole('tab')).toHaveText([
    'AI',
    'On this device',
    'Your work',
    'Keys',
    'About',
  ]);
  // No AI yet: the section says so, and connecting one starts with AI.
  await expect(settings).toContainText('No AI is connected.');
  await settings.getByRole('tab', { name: 'Keys' }).click();
  await expect(settings.getByRole('tabpanel', { name: 'Keys' })).toContainText(
    `Settings${keyShown('⌘,')}`,
  );
  await settings.getByRole('tab', { name: 'About' }).click();
  await expect(settings).toContainText(
    /Version \d+\.\d+\.\d+ · updates when it starts/,
  );
  await expect(settings).toContainText(
    'Your photos are edited on this app and never uploaded.',
  );
  await settings.getByRole('tab', { name: 'AI' }).click();
  await settings.getByRole('button', { name: 'Connect an AI…' }).click();
  await expect(settings).toBeHidden();
  await expect(
    page.getByRole('dialog', { name: 'Start with AI' }),
  ).toBeVisible();
});
