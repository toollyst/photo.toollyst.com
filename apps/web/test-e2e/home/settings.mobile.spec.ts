import { expectCountFits, holdModelDownloads } from '../files/held-download';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
  ui,
} from '../fixtures';
import { checker } from '../walk';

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

// A download's count fits the row on a phone, in either language, and its
// column holds its width while it counts.
for (const [path, item, count, further] of [
  ['/', 'Remove', '488 KB of 198.4 MB', /10\.5 MB of 198\.4 MB/],
  ['/ko', '지우기', '198.4 MB 중 488 KB', /198\.4 MB 중 10\.5 MB/],
] as const) {
  test(`a download's count fits a phone (${path})`, async ({ page }) => {
    const held = await holdModelDownloads(page);
    await page.goto(path);
    await ui(page)
      .home.getByRole('button', { name: /^(Settings|설정)$/ })
      .click();
    const settings = page.getByRole('dialog', { name: /^(Settings|설정)$/ });
    await settings
      .getByRole('tab', { name: /^(On this device|이 기기)/ })
      .click();
    const models = settings.getByRole('list', { name: /^(Models|모델)$/ });
    await expect(models).toHaveAttribute('aria-busy', 'false');
    const row = models
      .getByRole('listitem')
      .filter({ hasText: new RegExp(`^${item}`) });
    await row.getByRole('button').click();
    await held.send(500_000);
    await expect(row).toContainText(count);
    const { problems, check } = checker(page);
    await check('downloading');
    await expectNoHorizontalOverflow(page);
    const buttons = row.getByRole('button');
    await expect(buttons).toHaveCount(1);
    await expectCountFits(
      row,
      row.getByRole('progressbar'),
      buttons,
      () => held.send(10 * 1024 * 1024),
      further,
    );
    await check('downloading, further');
    await expectNoHorizontalOverflow(page);
    expect(problems).toEqual([]);
    await buttons.click();
    await expect(row.getByRole('progressbar')).toHaveCount(0);
  });
}
