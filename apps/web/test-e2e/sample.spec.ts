import type { Page } from '@playwright/test';

import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openPhotoCount,
  photo,
  test,
  ui,
} from './fixtures';
import { AI_ASKED, buildSamples, serveSamples } from './samples';

/*
 * Samples (designs 18–21): a finished piece on Home, opened with how it was
 * made. One made with AI shows its request and replays its steps over the
 * editor; one made by hand plays its steps in place and goes on the
 * person's own photo.
 */

let files: Awaited<ReturnType<typeof buildSamples>>;

test.beforeAll(async ({ browser }, info) => {
  files = await buildSamples(browser, String(info.project.use.baseURL));
});

test.beforeEach(async ({ page }) => {
  await serveSamples(page, [
    { id: 'beach-poster', name: 'Beach poster', made: 'ai', file: files.ai },
    {
      id: 'summer-crop',
      name: 'Summer crop',
      made: 'hand',
      file: files.hand,
      aspect: 1,
    },
  ]);
  await page.goto('/');
});

/** Opens a sample from Home's Samples. */
async function openSample(page: Page, label: RegExp) {
  const { samples, editor } = ui(page);
  await samples.getByRole('button', { name: label }).click();
  await expect(editor).toBeVisible({ timeout: 15_000 });
}

test('Home lists the samples, each saying how it was made', async ({
  page,
}) => {
  const { samples, home } = ui(page);
  await expect(home.getByRole('heading', { name: 'Samples' })).toBeVisible();
  await expect(samples.getByRole('listitem')).toHaveCount(2);
  await expect(samples).toContainText('Made with AI');
  await expect(samples).toContainText('Edited by hand');
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'Samples');
});

test('a sample made with AI shows its request, and replays how it was made', async ({
  page,
}) => {
  await openSample(page, /^Beach poster, made with AI/);
  const card = page.getByLabel('Sample', { exact: true });
  await expect(card).toContainText('One prompt · 4 steps');
  await expect(card).toContainText(AI_ASKED);
  await expectNoCutText(page, 'AI sample');

  await page.getByRole('button', { name: 'Watch how it was made' }).click();
  // The card steps aside for the replay.
  await expect(page.getByText('Sample · made with AI')).toBeHidden();
  const steps = page.getByRole('group', { name: 'Steps' });
  await expect(steps.getByRole('button')).toHaveCount(4);
  await steps.getByRole('button', { name: 'Black and white' }).click();
  await expect(page.getByText('Replay · 1 of 4')).toBeVisible();
  await expect(
    page.getByText('First, a calmer black and white.'),
  ).toBeVisible();
  await expect(page.getByText(AI_ASKED).first()).toBeVisible();
  await expect(
    steps.getByRole('button', { name: 'Black and white' }),
  ).toHaveAttribute('aria-current', 'step');
  // The water runs the window's full width, not a canvas's own 2:1 shape.
  const water = page.locator('canvas[aria-hidden]');
  await expect(water).toHaveCount(1);
  expect((await water.boundingBox())?.width).toBe(page.viewportSize()?.width);

  await steps.getByRole('button', { name: 'The party’s name' }).click();
  await expect(page.getByText('Replay · 2 of 4')).toBeVisible();
  await expect(page.getByText('Now the name of the party, big.')).toBeVisible();
  await expectNoHorizontalOverflow(page);

  // Each step names the tool it called; only the latest three show, so
  // what the AI says stays in view.
  const done = page.locator('li[data-step="done"]');
  await steps.getByRole('button', { name: 'The date' }).click();
  await expect(page.getByText('Replay · 4 of 4')).toBeVisible();
  await expect(done).toHaveCount(3);
  await expect(done.first()).toContainText('The party’s name');
  await expect(done.nth(1)).toContainText('Checked the words');
  await expect(done.nth(1)).toContainText('check');
  await expect(page.getByText('And the date, under the name.')).toBeVisible();

  // Esc goes back to the sample, as it is.
  await page.keyboard.press('Escape');
  await expect(steps).toBeHidden();
  await expect(page.getByText('Sample · made with AI')).toBeVisible();
});

test('stepping through a replay never blanks what the AI says, and the lines slide', async ({
  page,
}) => {
  await openSample(page, /^Beach poster, made with AI/);
  await page.getByRole('button', { name: 'Watch how it was made' }).click();
  const steps = page.getByRole('group', { name: 'Steps' });
  await steps.getByRole('button', { name: 'Black and white' }).click();
  await expect(
    page.getByText('First, a calmer black and white.'),
  ).toBeVisible();
  // Its words are all in.
  await page.waitForTimeout(1200);

  // Each frame across the next step: how much of a sentence shows, at most.
  type Seen = { shown: number[]; stop: boolean };
  await page.evaluate((asked) => {
    const seen: Seen = { shown: [], stop: false };
    (window as unknown as { __seen: Seen }).__seen = seen;
    const opacity = (element: Element) =>
      Number(getComputedStyle(element).opacity);
    requestAnimationFrame(function tick() {
      const sentences = [...document.querySelectorAll('[aria-live] p')].filter(
        (p) => !p.textContent?.includes(asked),
      );
      seen.shown.push(
        Math.max(
          0,
          ...sentences.map((p) => {
            const words = [...p.querySelectorAll('span')].map(opacity);
            return opacity(p) * (words.length ? Math.max(...words) : 1);
          }),
        ),
      );
      if (!seen.stop) requestAnimationFrame(tick);
    });
  }, AI_ASKED);
  await steps.getByRole('button', { name: 'The party’s name' }).click();
  await expect(page.getByText('Now the name of the party, big.')).toBeVisible();
  await page.waitForTimeout(1000);
  const { shown } = await page.evaluate(() => {
    const { __seen } = window as unknown as { __seen: Seen };
    __seen.stop = true;
    return __seen;
  });
  expect(shown.length).toBeGreaterThan(10);
  expect(Math.min(...shown)).toBeGreaterThan(0.3);

  // A line that stays slides up to its new place instead of jumping.
  await steps.getByRole('button', { name: 'Checked the words' }).click();
  await page.waitForTimeout(1200);
  type Watch = { slid: boolean[]; stop: boolean };
  await page.evaluate(() => {
    const watch: Watch = { slid: [], stop: false };
    (window as unknown as { __watch: Watch }).__watch = watch;
    requestAnimationFrame(function tick() {
      const kept = [...document.querySelectorAll('li[data-step]')].find((li) =>
        li.textContent?.includes('The party’s name'),
      ) as HTMLElement | undefined;
      watch.slid.push(!!kept && getComputedStyle(kept).translate !== 'none');
      if (!watch.stop) requestAnimationFrame(tick);
    });
  });
  await steps.getByRole('button', { name: 'The date' }).click();
  await expect(page.getByText('And the date, under the name.')).toBeVisible();
  await page.waitForTimeout(1000);
  const { slid } = await page.evaluate(() => {
    const { __watch } = window as unknown as { __watch: Watch };
    __watch.stop = true;
    return __watch;
  });
  expect(slid.some(Boolean)).toBe(true);
  // And it ends where it belongs.
  expect(slid.at(-1)).toBe(false);
});

test('a sample opens with nothing selected: its card comes first', async ({
  page,
}) => {
  // Its last step added text, which was selected as it was made.
  await openSample(page, /^Beach poster, made with AI/);
  await expect(page.getByText('Sample · made with AI')).toBeVisible();
  await expect(ui(page).selectionBar).toHaveCount(0);
});

test('a sample made days ago says so in days', async ({ page }) => {
  await page.clock.setFixedTime(Date.now() + 3 * 24 * 60 * 60_000);
  await openSample(page, /^Beach poster, made with AI/);
  await expect(ui(page).editor.getByText('Edited 3 days ago')).toBeVisible();
});

test('on the web, Make one with my photo leads to the Mac app', async ({
  page,
}) => {
  await openSample(page, /^Beach poster, made with AI/);
  await page.getByRole('button', { name: 'Make one with my photo' }).click();
  await expect(page).toHaveURL(/\/desktop$/);
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Free photo editor app for Mac',
    }),
  ).toBeVisible();
});

test('a sample made by hand plays its steps, and a layer shows when it came', async ({
  page,
}) => {
  const { layerRows } = ui(page);
  await openSample(page, /^Summer crop, edited by hand/);
  const card = page.getByLabel('Sample', { exact: true });
  await expect(card).toContainText('2 steps · press a layer to see it then');

  await card.getByRole('button', { name: 'Play the steps' }).click();
  await expect(card).toContainText('After step 1 of 2');
  await card.getByRole('button', { name: 'Pause' }).click();
  await expect(
    card.getByRole('button', { name: 'Play the steps' }),
  ).toBeVisible();

  // The caption came in the second step.
  await layerRows.first().getByRole('button').first().click();
  await expect(card).toContainText('After step 2 of 2');
});

test('Use these on my photo puts the sample’s layers on a picked photo, the crop cut again', async ({
  page,
}) => {
  await openSample(page, /^Summer crop, edited by hand/);
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Use these on my photo' }).click(),
  ]);
  await chooser.setFiles([photo('mine.png', 300, 300)]);
  await expect.poll(() => openPhotoCount(page)).toBe(2);
  await expect(ui(page).topBar.getByRole('heading', { level: 1 })).toHaveText(
    'mine.png',
  );
  const mine = (
    await callTool(
      page,
      'get_photo',
      { photoId: null, detail: 'layers' },
      'ask',
    )
  ).data as {
    canvas?: { toolId: string; values?: { area?: unknown } }[];
    layers: unknown[];
  };
  expect(JSON.stringify(mine.layers)).toContain('Summer');
  const crop = mine.canvas?.find((step) => step.toolId === 'crop-image');
  expect(crop).toBeTruthy();
  // The sample's frame meant nothing on this photo: the whole of it.
  expect(JSON.stringify(crop?.values ?? {})).not.toContain('0.25');
});
