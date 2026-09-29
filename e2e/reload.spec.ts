import type { Page } from '@playwright/test';

import { expect, pasteFiles, photo, test, ui } from './fixtures';

type Frame = {
  theme: string;
  historyIcon: string;
  status: string;
  photos: string;
  rightWidth: number;
  toolsHidden: boolean;
  startShown: boolean;
  canvasRestoring: boolean;
};

/**
 * Samples what is visible on every animation frame while the page loads, so a
 * test can assert that nothing switches after the first paint.
 */
async function recordReload(page: Page): Promise<Frame[]> {
  await page.addInitScript(() => {
    const frames: string[] = [];
    (window as unknown as { __frames: string[] }).__frames = frames;
    const visible = (selector: string) =>
      [...document.querySelectorAll(selector)]
        .filter((el) => el.getClientRects().length > 0)
        .map((el) => [...el.classList].find((c) => c.includes('-when-')))
        .join(',');
    const shown = (selector: string) =>
      [...document.querySelectorAll(selector)].some(
        (el) => el.getClientRects().length > 0,
      );
    const sample = () => {
      const footers = document.querySelectorAll('footer');
      const photos = document.querySelector('section[aria-label="Photos"]');
      const right = document.querySelector('.ws-right');
      const tools = document.querySelector('.ws-tools');
      if (!photos || !right || !tools || !footers.length) return;
      frames.push(
        JSON.stringify({
          theme: visible('[class*="theme-when-"]'),
          historyIcon: visible(
            'section[aria-label="Photos"] [class*="history-when-"]',
          ),
          status: (footers[footers.length - 1] as HTMLElement).innerText.split(
            '\n',
          )[0],
          photos: (photos as HTMLElement).innerText.replace(/\s+/g, ' '),
          rightWidth: Math.round(right.getBoundingClientRect().width),
          toolsHidden: getComputedStyle(tools).display === 'none',
          startShown: shown('.ws-start-content'),
          canvasRestoring: shown('.ws-canvas-restoring'),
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

test('a fresh visit shows its final state from the first paint', async ({
  page,
}) => {
  await page.goto('/');
  const frames = await recordReload(page);
  expect(frames.length).toBeGreaterThan(0);
  for (const frame of frames) {
    expect(frame).toMatchObject({
      theme: 'theme-when-system',
      historyIcon: expect.stringContaining('history-when-off'),
      status: 'History off · memory only',
      toolsHidden: false,
    });
    expect(frame.photos).toContain('No photos yet');
    expect(frame.photos).not.toContain('Restoring');
    expect(frame).toMatchObject({ startShown: true, canvasRestoring: false });
  }
});

test('a returning visit shows the saved theme, layout and history from the first paint', async ({
  page,
}) => {
  const { photoRows, historyStatus } = ui(page);
  await page.goto('/');

  // Saved state: dark theme, Tools hidden, a wider right column, history on with a photo.
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('option', { name: 'Dark', exact: true }).click();
  await page.keyboard.press('ControlOrMeta+Shift+Digit3');
  await page
    .getByRole('separator', { name: 'Resize the right column' })
    .focus();
  await page.keyboard.press('ArrowLeft');
  await pasteFiles(page, [photo('saved.png')]);
  await expect(photoRows).toHaveCount(1);
  await historyStatus.click();
  await page.getByRole('button', { name: 'Turn on history' }).click();
  await expect(photoRows.filter({ hasText: 'Saved' })).toHaveCount(1);

  const frames = await recordReload(page);
  expect(frames.length).toBeGreaterThan(0);
  for (const frame of frames) {
    expect(frame).toMatchObject({
      theme: 'theme-when-dark',
      historyIcon: 'history-when-on,history-when-on',
      status: 'History on · Saved',
      rightWidth: 324,
      // The saved photo was open, so the start page never flashes first.
      startShown: false,
      toolsHidden: true,
    });
    // Photos load after the page: "restoring" first, never "No photos yet".
    expect(frame.photos).not.toContain('No photos yet');
  }
  expect(frames[0].photos).toContain('Restoring saved photos');
  expect(frames.at(-1)?.photos).toContain('saved.png');
  expect(frames[0].canvasRestoring).toBe(true);
  expect(frames.at(-1)?.canvasRestoring).toBe(false);

  // Clean up browser storage for other tests.
  await historyStatus.click();
  await page.getByRole('button', { name: 'Delete and turn off' }).click();
  await expect(historyStatus).toHaveText('History off · memory only', {
    useInnerText: true,
  });
});
