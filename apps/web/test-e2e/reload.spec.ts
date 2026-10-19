import type { Page } from '@playwright/test';

import { expect, openWithPicker, photo, test, ui } from './fixtures';

type Frame = {
  studio: string;
  dark: boolean;
  question: boolean;
  waysIn: string;
  /** Where Home's Recent starts, from the top of the window. */
  shelfTop: number;
  /** Recent's heading and count, once the works are known. */
  recent: string;
  /** Recent's empty state (no works yet), and its cards (some). */
  empty: boolean;
  cards: number;
};

// Dark from the system: the page must be dark from its first paint, never
// light first.
test.use({ colorScheme: 'dark' });

/**
 * Samples what is visible on every animation frame while the page loads, so a
 * test can assert that nothing switches after the first paint.
 */
async function recordReload(page: Page): Promise<Frame[]> {
  await page.addInitScript(() => {
    const frames: string[] = [];
    (window as unknown as { __frames: string[] }).__frames = frames;
    const shown = (el: Element | null) =>
      !!el && el.getClientRects().length > 0;
    const sample = () => {
      const home = document.querySelector('section[aria-label="Home"]');
      if (!home) return;
      const intro = home.querySelector('.home-intro');
      const ways = [...home.querySelectorAll('.home-intro button')]
        .filter(shown)
        .map((button) => (button as HTMLElement).innerText.trim())
        .join('|');
      const shelf = intro?.nextElementSibling;
      frames.push(
        JSON.stringify({
          studio:
            document
              .querySelector('[data-studio]')
              ?.getAttribute('data-studio') ?? '',
          dark: document.documentElement.classList.contains('dark'),
          question: (home as HTMLElement).innerText.includes(
            'What are we making?',
          ),
          waysIn: ways.replace(/\s+/g, ' '),
          shelfTop: Math.round(shelf?.getBoundingClientRect().top ?? -1),
          recent: (home.querySelector('h2')?.textContent ?? '').trim(),
          empty: (home as HTMLElement).innerText.includes('Nothing here yet'),
          cards: home.querySelectorAll('ul[aria-label="Recent"] > li').length,
        }),
      );
    };
    requestAnimationFrame(function tick(time) {
      sample();
      if (time < 5000) requestAnimationFrame(tick);
    });
  });
  await page.reload();
  await page.waitForTimeout(2500);
  const raw = await page.evaluate(
    () => (window as unknown as { __frames: string[] }).__frames,
  );
  const distinct = raw.filter((frame, i) => frame !== raw[i - 1]);
  return distinct.map((frame) => JSON.parse(frame) as Frame);
}

test('a fresh visit shows Home as it ends up from the first paint', async ({
  page,
}) => {
  await page.goto('/');
  const frames = await recordReload(page);
  expect(frames.length).toBeGreaterThan(0);
  const { shelfTop } = frames[0];
  for (const frame of frames) {
    expect(frame).toMatchObject({
      studio: 'home',
      dark: true,
      question: true,
      waysIn: 'Open a photo ⌘O|New canvas ⌘N',
      shelfTop,
      cards: 0,
    });
  }
  // Nothing kept: Recent says so, once the works are known.
  expect(frames.at(-1)).toMatchObject({ recent: 'Recent0', empty: true });
});

test('a returning visit with works never shows the empty Recent', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('kept.png')]);
  await page.keyboard.press('t');
  await expect(ui(page).layerRows).toHaveCount(2);
  await ui(page).topBar.getByRole('button', { name: 'Toollyst Photo' }).click();
  await expect(ui(page).recent.getByRole('listitem')).toHaveCount(1);

  const frames = await recordReload(page);
  expect(frames.length).toBeGreaterThan(0);
  const { shelfTop } = frames[0];
  for (const frame of frames) {
    expect(frame).toMatchObject({
      studio: 'home',
      dark: true,
      question: true,
      shelfTop,
      empty: false,
    });
  }
  expect(frames.at(-1)).toMatchObject({ recent: 'Recent1', cards: 1 });
});
