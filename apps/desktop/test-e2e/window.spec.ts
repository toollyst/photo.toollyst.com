import { expect, test } from './fixtures';

/* The window itself: what it may load, and links that leave the app. */

test('the window’s pages carry a content security policy', async ({ page }) => {
  const policy = await page.evaluate(async () =>
    (await fetch('/')).headers.get('content-security-policy'),
  );
  expect(policy).toContain("default-src 'self'");
  expect(policy).toContain("object-src 'none'");
  expect(policy).toContain('https://fonts.googleapis.com');
});

test('an email link opens in the mail app, and the window stays', async ({
  launch,
}) => {
  const { app, page } = await launch();
  // The mail app is the system's: record what would open instead.
  await app.evaluate(({ shell }) => {
    const opened: string[] = [];
    (globalThis as { opened?: string[] }).opened = opened;
    shell.openExternal = async (url: string) => {
      opened.push(url);
    };
  });
  await expect(
    page.getByRole('heading', { name: 'What are we making?' }),
  ).toBeVisible();
  // A link the page follows, as the feedback dialog's "Open email app" is.
  await page.evaluate(() => {
    const link = document.createElement('a');
    link.href = 'mailto:dev.chamomile@gmail.com?subject=Hello';
    document.body.append(link);
    link.click();
    link.remove();
  });
  await expect
    .poll(() =>
      app.evaluate(() => (globalThis as { opened?: string[] }).opened),
    )
    .toEqual(['mailto:dev.chamomile@gmail.com?subject=Hello']);
  // Read at once: the locators would wait for a navigation that never ends.
  expect(page.url()).toBe('app://photo/');
  expect(
    await page.evaluate(() => document.querySelector('h1')?.textContent),
  ).toBe('What are we making?');
});
