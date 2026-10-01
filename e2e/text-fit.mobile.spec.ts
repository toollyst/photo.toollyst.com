import {
  expectNoCutText,
  LONG_NAME,
  openWithPicker,
  photo,
  test,
  ui,
} from './fixtures';

test('no text is cut off in any phone view', async ({ page }) => {
  // Adds every tool in turn, so it grows with the tool list.
  test.slow();
  const nav = page.getByRole('navigation', { name: 'Sections' });
  const view = (name: string) =>
    nav.getByRole('button', { name, exact: true }).click();
  await page.goto('/');
  await expectNoCutText(page, 'on the start page');
  await openWithPicker(page, [photo(LONG_NAME, 640, 400)]);

  await view('Tools');
  // The tool buttons; the icon-only stars beside them have no text.
  const tools = (
    await ui(page)
      .toolsPanel.getByRole('listitem')
      .getByRole('button')
      .allInnerTexts()
  ).filter((name) => name.trim());
  for (const name of tools) {
    await view('Tools');
    await ui(page)
      .toolsPanel.getByRole('button', { name: name.split('\n')[0].trim() })
      .first()
      .click();
    await page.waitForTimeout(150);
    for (const section of ['Properties', 'Photos', 'Canvas']) {
      await view(section);
      await expectNoCutText(
        page,
        `in ${section} after adding ${name.split('\n')[0]}`,
      );
    }
  }
});
