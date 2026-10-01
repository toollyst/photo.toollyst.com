import type { Page } from '@playwright/test';

import {
  expectNoCutText,
  LONG_NAME,
  openWithPicker,
  photo,
  test,
  ui,
} from './fixtures';

/** Opens a photo with a very long name, then adds every tool and checks each form. */
async function walkThroughEverything(page: Page) {
  const { toolsPanel, stepsPanel, photosPanel } = ui(page);
  await page.goto('/');
  await expectNoCutText(page, 'on the start page');

  await openWithPicker(page, [
    photo(LONG_NAME, 640, 400),
    photo('second photo.png'),
  ]);
  await photosPanel
    .getByRole('button', { name: new RegExp(`^${LONG_NAME.slice(0, 20)}`) })
    .click();
  await expectNoCutText(page, 'with a long file name');

  const tools = await toolsPanel
    .getByRole('listitem')
    .getByRole('button')
    .allInnerTexts();
  for (const name of tools) {
    await toolsPanel
      .getByRole('button', { name: name.split('\n')[0].trim(), exact: false })
      .first()
      .click();
    await page.waitForTimeout(150);
    await expectNoCutText(page, `after adding ${name.split('\n')[0]}`);
  }

  await stepsPanel.getByRole('button', { name: /^Background/ }).click();
  await expectNoCutText(page, 'with the source selected');
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expectNoCutText(page, 'with the output selected');

  await page.keyboard.press('ControlOrMeta+k');
  await expectNoCutText(page, 'in the command palette');
  await page.keyboard.press('Escape');

  await page
    .getByRole('banner')
    .getByRole('button', { name: 'Send feedback' })
    .click();
  await expectNoCutText(page, 'in the feedback dialog');
  await page.keyboard.press('Escape');
}

for (const viewport of [
  { width: 1024, height: 700 },
  { width: 1440, height: 900 },
]) {
  test.describe(`at ${viewport.width}px`, () => {
    test.use({ viewport });
    test('no text is cut off anywhere', async ({ page }) => {
      // Adds every tool in turn, so it grows with the tool list.
      test.slow();
      await walkThroughEverything(page);
    });
  });
}
