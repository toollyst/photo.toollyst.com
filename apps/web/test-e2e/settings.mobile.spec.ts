import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
  ui,
} from './fixtures';

// Settings on a phone: its sections in a row on top, each one fitting.

for (const path of ['/', '/ko']) {
  test(`Settings fits a phone (${path})`, async ({ page }) => {
    await page.goto(path);
    await ui(page)
      .home.getByRole('button', { name: /^(Settings|설정)$/ })
      .click();
    const settings = page.getByRole('dialog', { name: /^(Settings|설정)$/ });
    const sections = settings.getByRole('tab');
    await expect(sections).toHaveCount(5);
    for (let section = 0; section < 5; section++) {
      await sections.nth(section).click();
      await expect(sections.nth(section)).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, `section ${section}`);
    }
  });
}
