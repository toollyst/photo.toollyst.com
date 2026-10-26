import { makePng } from '@photo/test-assets';
import type { Page } from '@playwright/test';

import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';

/*
 * Every sample on one page (the design canvas, 940): one big to replay,
 * the kinds to show and a card for each, leading to its replay.
 */

test('the samples page shows every sample, one big to replay', async ({
  page,
}) => {
  await page.goto('/samples');
  await expect(page).toHaveTitle(/^Samples made by AI · Toollyst Photo$/);
  await expect(
    page.getByRole('heading', { level: 1, name: /^Samples/ }),
  ).toBeVisible();
  // One card for each sample, each to its replay, in one list.
  const cards = page
    .getByRole('region', { name: '22 samples' })
    .getByRole('link');
  await expect(cards).toHaveCount(22);
  await expect(
    page.getByRole('region', { name: '22 samples' }).getByRole('list'),
  ).toHaveCount(1);
  // One recorded with a feature the app no longer has is not shown.
  await expect(page.locator('a[href="/samples/eiffel-crowd"]')).toHaveCount(0);
  await expect(cards.filter({ hasText: 'A 3D esports logo' })).toHaveAttribute(
    'href',
    '/samples/volt-3d',
  );
  // The same big one in the HTML and after, to replay.
  await expect(page.getByRole('link', { name: 'Replay' })).toHaveAttribute(
    'href',
    '/samples/dusk-house',
  );
  await expect(
    page.getByRole('button', { name: 'Coming soon for Mac and Windows' }),
  ).toBeDisabled();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page);
});

test('the kinds narrow the samples, and All brings them back', async ({
  page,
}) => {
  await page.goto('/samples');
  const kinds = page
    .getByRole('group', { name: 'Show' })
    .filter({ visible: true });
  const design = kinds.getByRole('button', { name: /^Design/ });
  await design.click();
  await expect(design).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('region', { name: '12 samples' }).getByRole('link'),
  ).toHaveCount(12);
  await expect(
    page.getByRole('link', { name: /^A listing photo at dusk/ }),
  ).toHaveCount(0);
  await kinds.getByRole('button', { name: /^All/ }).click();
  await expect(
    page.getByRole('region', { name: '22 samples' }).getByRole('link'),
  ).toHaveCount(22);
});

test('Surprise me shows another sample big, to replay', async ({ page }) => {
  await page.goto('/samples');
  const replay = page.getByRole('link', { name: 'Replay' });
  await page
    .getByRole('button', { name: 'Surprise me' })
    .filter({ visible: true })
    .click();
  await expect(replay).not.toHaveAttribute('href', '/samples/dusk-house');
  await replay.click();
  await expect(
    page.getByRole('heading', { level: 1, name: /, made by AI\.$/ }),
  ).toBeVisible();
});

for (const [path, surprise, now] of [
  ['/samples', 'Surprise me', 'Now showing '],
  ['/ko/samples', '아무거나', '지금 보는 샘플: '],
] as const)
  test(`Surprise me tells a reader which sample it shows: ${path}`, async ({
    page,
  }) => {
    await page.goto(path);
    const figure = page
      .getByRole('region', { name: /^(Samples|샘플)/ })
      .locator('figure');
    const said = figure.locator('[aria-live="polite"]');
    // Nothing is said until it is asked.
    await expect(said).toHaveText('');
    const caption = figure.locator('figcaption > span').last();
    const first = await caption.textContent();
    await page
      .getByRole('button', { name: surprise })
      .filter({ visible: true })
      .click();
    await expect(caption).not.toHaveText(first ?? '');
    await expect(said).toHaveText(`${now}${await caption.textContent()}`);
  });

/** The big picture on screen: its sample and file ("dusk-house/09.webp"). */
const bigPicture = (page: Page) =>
  page
    .getByRole('region', { name: /^Samples/ })
    .locator('figure')
    .evaluate((figure) =>
      [...figure.querySelectorAll('img')]
        .filter((img) => img.classList.contains('opacity-100'))
        .map((img) => new URL(img.src).pathname.split('/').slice(-2).join('/')),
    );

test('Surprise me keeps the big picture until the next one is drawn', async ({
  page,
}) => {
  // Every picture but the first big one's is slow to come.
  const waiting: (() => void)[] = [];
  let hold = true;
  const picture = makePng(48, 60);
  await page.route(
    'https://cdn.jsdelivr.net/gh/toollyst/assets@*/photo/replays/**',
    async (route) => {
      if (hold && !route.request().url().includes('/dusk-house/'))
        await new Promise<void>((go) => waiting.push(go));
      await route.fulfill({ contentType: 'image/png', body: picture });
    },
  );
  await page.goto('/samples');
  const figure = page
    .getByRole('region', { name: /^Samples/ })
    .locator('figure');
  const replay = page.getByRole('link', { name: 'Replay' });
  await expect
    .poll(() => bigPicture(page))
    .toEqual([expect.stringMatching(/^dusk-house\//)]);
  await page
    .getByRole('button', { name: 'Surprise me' })
    .filter({ visible: true })
    .click();
  // The next is on its way; the one shown stays, and so does its replay.
  await expect(figure.locator('img')).toHaveCount(2);
  expect(await bigPicture(page)).toEqual([
    expect.stringMatching(/^dusk-house\//),
  ]);
  await expect(replay).toHaveAttribute('href', '/samples/dusk-house');
  hold = false;
  for (const go of waiting) go();
  await expect(replay).not.toHaveAttribute('href', '/samples/dusk-house');
  await expect
    .poll(() => bigPicture(page))
    .toEqual([expect.not.stringMatching(/^dusk-house\//)]);
});

test('a card leads to its sample’s replay', async ({ page }) => {
  await page.goto('/samples');
  await page.getByRole('link', { name: /^A 3D esports logo/ }).click();
  await expect(page).toHaveURL(/\/samples\/volt-3d$/);
});

test('the Korean samples page is Korean', async ({ page }) => {
  await page.goto('/ko/samples');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await expect(
    page.getByRole('heading', { level: 1, name: /^샘플/ }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: '다시 보기' })).toHaveAttribute(
    'href',
    '/ko/samples/dusk-house',
  );
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page);
});
