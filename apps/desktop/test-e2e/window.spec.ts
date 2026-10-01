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

test('a feedback email opens in the mail app, and the window stays', async ({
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
  await page
    .getByRole('banner')
    .getByRole('button', { name: 'Send feedback' })
    .click();
  await page
    .getByRole('textbox', { name: 'Message' })
    .fill('Hello from the app');
  // A plain click would wait for a navigation the app (rightly) never makes.
  await page
    .getByRole('button', { name: 'Open email app' })
    .evaluate((link: HTMLElement) => link.click());
  await expect
    .poll(() =>
      app.evaluate(() => (globalThis as { opened?: string[] }).opened),
    )
    .toEqual([expect.stringMatching(/^mailto:dev\.chamomile@gmail\.com\?/)]);
  expect(page.url()).toBe('app://photo/');
});
