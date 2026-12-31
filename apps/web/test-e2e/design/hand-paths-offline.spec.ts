import { start } from '../engine/agent';
import { expect, stubPaper, test } from '../fixtures';
import { paths, penOn, spot } from './pen';

/* With no connection the first time (docs/build/items/S-51.md): what was drawn waits, and is made once it is asked again. */

test('what is drawn while the shape tools can’t be loaded waits on the photo', async ({
  page,
  consoleErrors,
}) => {
  await page.route('https://cdn.jsdelivr.net/npm/paper@*/**', (route) =>
    route.abort(),
  );
  await start(page);
  await penOn(page, 'n');
  await page.mouse.move(...(await spot(page, [300, 300])));
  await page.mouse.down();
  await page.mouse.move(...(await spot(page, [600, 420])), { steps: 20 });
  await page.mouse.up();
  const ink = page.locator('[data-ink="1"]');
  await expect(page.getByText('What you drew waits')).toBeVisible();
  await expect(ink).toBeAttached();
  expect(await paths(page)).toHaveLength(0);
  // The browser says itself that it couldn't be fetched.
  expect(consoleErrors.every((error) => error.includes('paper'))).toBe(true);
  consoleErrors.length = 0;
  await page.unroute('https://cdn.jsdelivr.net/npm/paper@*/**');
  await stubPaper(page);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(async () => (await paths(page)).length).toBe(1);
  await expect(ink).toHaveCount(0);
});
