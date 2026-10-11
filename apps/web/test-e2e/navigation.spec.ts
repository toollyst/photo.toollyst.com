import type { Page } from '@playwright/test';

import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  photo,
  test,
  ui,
} from './fixtures';
import { buildSamples, serveSamples } from './samples';

/*
 * The studio's addresses: Home is the page's own (its shelf /recent or
 * /samples), a sample open is /samples/<id>, any other photo its work,
 * /works/<id>. Back and Forward
 * move between them; leaving asks when it would lose something.
 */

let files: Awaited<ReturnType<typeof buildSamples>>;

test.beforeAll(async ({ browser }, info) => {
  files = await buildSamples(browser, String(info.project.use.baseURL));
});

test.beforeEach(async ({ page }) => {
  await serveSamples(page, [
    {
      id: 'summer-crop',
      name: 'Summer crop',
      made: 'hand',
      file: files.hand,
      aspect: 1,
    },
  ]);
});

const WORK = /\/works\/[\w-]+$/;

/** What the studio shows, even under a dialog: `home` or `editor`. */
const showing = (page: Page) => page.locator('[data-studio]');

/** Recent off on this device, before the page loads. */
const recentOff = (page: Page) =>
  page.addInitScript(() => localStorage.setItem('toollyst:works', 'off'));

/** Whether closing the tab now would ask first (the page's beforeunload). */
const closingAsks = (page: Page) =>
  page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });

/** How many works Recent keeps. */
const keptWorks = async (page: Page) =>
  (
    (await callTool(page, 'list_recent', { name: null, limit: null }, 'ask'))
      .data.works as unknown[]
  ).length;

/** An edit by an agent, made at once (or proposed). */
const invert = (page: Page, mode: 'auto' | 'propose' = 'auto') =>
  callTool(
    page,
    'add_tool',
    { photoId: null, toolId: 'invert-colors', values: null },
    mode,
  );

/** Opens a photo from Home and edits it: a text layer. */
async function openEdited(page: Page, name = 'beach.png') {
  await openWithPicker(page, [photo(name)]);
  await page.keyboard.press('t');
  await expect(ui(page).layerRows).toHaveCount(2);
}

test('a photo opened from Home has its address; Back goes Home and Forward returns', async ({
  page,
}) => {
  const { home, editor, homeButton } = ui(page);
  await page.goto('/');
  await openEdited(page);
  await expect(page).toHaveURL(WORK);
  const address = page.url();

  await page.goBack();
  await expect(home).toBeVisible();
  await expect(page).toHaveURL('/');
  await page.goForward();
  await expect(editor).toBeVisible();
  await expect(page).toHaveURL(address);
  // Still the photo as it was: open in this window all along.
  await expect(ui(page).layerRows).toHaveCount(2);

  // The top bar's way Home is Back too: Forward opens the photo again.
  await homeButton.click();
  await expect(home).toBeVisible();
  await expect(page).toHaveURL('/');
  await page.goForward();
  await expect(editor).toBeVisible();
  await expect(page).toHaveURL(address);

  // Reloaded, the address opens the work again (the photo picked again,
  // as this browser keeps no handle to it).
  await expect.poll(() => keptWorks(page)).toBe(1);
  await page.reload();
  const ask = page.getByRole('dialog', { name: 'Pick the photo again' });
  await expect(ask).toBeVisible();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    ask.getByRole('button', { name: 'Pick the photo' }).click(),
  ]);
  await chooser.setFiles([photo('beach.png')]);
  await expect(editor).toBeVisible();
  await expect(ui(page).layerRows).toHaveCount(2);
  await expect(page).toHaveURL(address);
});

test('a sample is its own address until edited, then a work in Recent that opens without picking', async ({
  page,
}) => {
  const { home, editor, samples, recent, layerRows } = ui(page);
  await page.goto('/');
  await samples.getByRole('button', { name: /^Summer crop/ }).click();
  await expect(editor).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL('/samples/summer-crop');

  // Untouched, it is only the sample: Recent keeps nothing.
  await page.goBack();
  await expect(home).toBeVisible();
  await expect(home.getByRole('heading', { name: 'Samples' })).toBeVisible();
  await expect(ui(page).shelf).toHaveCount(0);
  await page.goForward();
  await expect(editor).toBeVisible();
  await expect(page).toHaveURL('/samples/summer-crop');

  // Edited, it is a work: its address says so, in place.
  const rows = await layerRows.count();
  await invert(page);
  await expect(layerRows).toHaveCount(rows + 1);
  await expect(page).toHaveURL(WORK);
  const address = page.url();
  await page.goBack();
  await expect(home).toBeVisible();
  await expect(page).toHaveURL('/');
  // The work, named as the sample's photo is.
  await expect(recent.getByRole('listitem')).toHaveCount(1);
  const card = recent.getByRole('button').first();

  // Its photo is the sample's, opened from the sample again.
  await page.reload();
  await card.click();
  await expect(editor).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole('dialog', { name: 'Pick the photo again' }),
  ).toHaveCount(0);
  await expect(layerRows).toHaveCount(rows + 1);
  await expect(page).toHaveURL(address);
});

test('Recent and Samples are addresses too: Back from a sample finds Samples where it was', async ({
  page,
}) => {
  const many = Array.from({ length: 16 }, (_, index) => ({
    id: `sample-${index + 1}`,
    name: `Sample ${index + 1}`,
    made: 'hand' as const,
    file: files.hand,
    aspect: 0.6,
  }));
  await serveSamples(page, many);
  const { home, editor, samples, homeButton } = ui(page);
  const tab = (name: 'Recent' | 'Samples') =>
    home.getByRole('tab', { name: new RegExp(`^${name}`) });
  const scroller = home.locator('.home-scroll');
  const scrollTop = () => scroller.evaluate((element) => element.scrollTop);

  // A work, so Home has both shelves.
  await page.goto('/');
  await openEdited(page);
  await homeButton.click();
  await expect(page).toHaveURL('/');
  await expect(tab('Recent')).toHaveAttribute('aria-selected', 'true');

  await tab('Samples').click();
  await expect(page).toHaveURL('/samples');
  const card = samples.getByRole('button', { name: /^Sample 14,/ });
  await card.scrollIntoViewIfNeeded();
  const top = await scrollTop();
  expect(top).toBeGreaterThan(200);
  await card.click();
  await expect(editor).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL('/samples/sample-14');

  // Every frame of Home again: the samples drawn, scrolled where they were.
  await page.evaluate(() => {
    const frames: string[] = [];
    (window as unknown as { __frames: string[] }).__frames = frames;
    const start = performance.now();
    requestAnimationFrame(function tick(time) {
      const home = document.querySelector<HTMLElement>(
        'section[aria-label="Home"]',
      );
      if (home?.checkVisibility()) {
        const scroller = home.querySelector('.home-scroll');
        const cards = home.querySelectorAll(
          'ul[aria-label="Samples"] > li',
        ).length;
        frames.push(`${cards}:${Math.round(scroller?.scrollTop ?? 0)}`);
      }
      if (time - start < 1500) requestAnimationFrame(tick);
    });
  });
  await page.goBack();
  await expect(home).toBeVisible();
  await expect(page).toHaveURL('/samples');
  await expect(tab('Samples')).toHaveAttribute('aria-selected', 'true');
  await expect(card).toBeInViewport();
  expect(Math.abs((await scrollTop()) - top)).toBeLessThan(2);
  await page.waitForTimeout(1600);
  const frames = await page.evaluate(
    () => (window as unknown as { __frames: string[] }).__frames,
  );
  expect(frames.length).toBeGreaterThan(0);
  for (const frame of frames) {
    const [cards, at] = frame.split(':').map(Number);
    expect(cards).toBeGreaterThan(0);
    expect(Math.abs(at - top)).toBeLessThan(2);
  }

  // Back and Forward walk the shelves; a reload keeps the one it names.
  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect(tab('Recent')).toHaveAttribute('aria-selected', 'true');
  await page.goForward();
  await expect(page).toHaveURL('/samples');
  await expect(tab('Samples')).toHaveAttribute('aria-selected', 'true');
  await page.reload();
  await expect(tab('Samples')).toHaveAttribute('aria-selected', 'true');
  await tab('Recent').click();
  await expect(page).toHaveURL('/recent');
  await page.goto('/ko/samples');
  await expect(home.getByRole('tab', { name: /^샘플/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('a sample’s address opens it, never showing Home first', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const frames: string[] = [];
    (window as unknown as { __frames: string[] }).__frames = frames;
    const shown = (selector: string) => {
      const element = document.querySelector(selector);
      return (
        !!element &&
        element.checkVisibility({
          visibilityProperty: true,
          opacityProperty: true,
        })
      );
    };
    requestAnimationFrame(function tick(time) {
      frames.push(
        shown('section[aria-label="Home"]')
          ? 'home'
          : shown('section[aria-label="Canvas"]')
            ? 'editor'
            : 'nothing',
      );
      if (time < 6000) requestAnimationFrame(tick);
    });
  });
  await page.goto('/samples/summer-crop');
  await expect(ui(page).editor).toBeVisible({ timeout: 15_000 });
  const frames = await page.evaluate(
    () => (window as unknown as { __frames: string[] }).__frames,
  );
  expect(frames).not.toContain('home');
  expect(frames.at(-1)).toBe('editor');
  await expect(page).toHaveURL('/samples/summer-crop');
});

test('an address that names nothing shows Home and says so', async ({
  page,
}) => {
  const { home } = ui(page);
  await page.goto('/works/no-such-work');
  await expect(home).toBeVisible();
  await expect(page.getByText('This photo isn’t in Recent')).toBeVisible();
  await expect(page).toHaveURL('/');

  await page.goto('/samples/no-such-sample');
  await expect(home).toBeVisible();
  await expect(page.getByText('This sample isn’t here')).toBeVisible();
  // Home on its Samples, where another one is.
  await expect(page).toHaveURL('/samples');

  // In Korean, Home in Korean.
  await page.goto('/ko/works/no-such-work');
  await expect(home).toBeVisible();
  await expect(page).toHaveURL('/ko');
});

test('going Home with Recent off asks first, and Back can’t slip past it', async ({
  page,
}) => {
  const { home, editor, homeButton } = ui(page);
  await recentOff(page);
  await page.goto('/');
  await openEdited(page);
  const address = page.url();
  const ask = page.getByRole('alertdialog', { name: 'Recent is off' });

  // The top bar: Stay keeps the photo.
  await homeButton.click();
  await expect(ask).toBeVisible();
  await expect(ask).toContainText('when you close this tab');
  await expectNoCutText(page, 'leave dialog');
  await expectNoHorizontalOverflow(page);
  await ask.getByRole('button', { name: 'Stay' }).click();
  await expect(ask).toBeHidden();
  await expect(editor).toBeVisible();
  await expect(page).toHaveURL(address);

  // Back: the photo stays while the person says.
  await page.goBack();
  await expect(ask).toBeVisible();
  await expect(showing(page)).toHaveAttribute('data-studio', 'editor');
  await expect(page).toHaveURL(address);
  await ask.getByRole('button', { name: 'Leave anyway' }).click();
  await expect(home).toBeVisible();
  await expect(page).toHaveURL('/');

  // Let go as it was: Forward and Back again ask nothing.
  await page.goForward();
  await expect(editor).toBeVisible();
  await page.goBack();
  await expect(home).toBeVisible();
  await expect(ask).toHaveCount(0);

  // Another edit asks again; Export… opens Export and stays.
  await page.goForward();
  await expect(editor).toBeVisible();
  await invert(page);
  await expect(ui(page).layerRows).toHaveCount(3);
  await homeButton.click();
  await ask.getByRole('button', { name: 'Export…' }).click();
  await expect(ask).toBeHidden();
  await expect(page.getByRole('radiogroup', { name: 'Format' })).toBeVisible();
  await page.keyboard.press('Escape');

  // Turn on Recent: kept, and Home lists it.
  await homeButton.click();
  await ask.getByRole('button', { name: 'Turn on Recent' }).click();
  await expect(home).toBeVisible();
  await expect(
    ui(page).recent.getByRole('button', { name: /^beach\.png/ }),
  ).toBeVisible();
});

test('going Home after a failed save asks first', async ({ page }) => {
  await page.addInitScript(() => {
    // The device refuses every write: out of space.
    FileSystemFileHandle.prototype.createWritable = () =>
      Promise.reject(new DOMException('Full', 'QuotaExceededError'));
  });
  await page.goto('/');
  await openEdited(page);
  await expect(page.getByText('Couldn’t save your work')).toBeVisible();
  await ui(page).homeButton.click();
  const ask = page.getByRole('alertdialog', {
    name: 'Your latest edits aren’t saved',
  });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Leave anyway' }).click();
  await expect(ui(page).home).toBeVisible();
});

test('closing the tab asks only when it would lose something', async ({
  page,
  leavePrompts,
}) => {
  await page.goto('/');
  expect(await closingAsks(page)).toBe(false);

  // A photo as it opened, kept in Recent: nothing to lose.
  await openWithPicker(page, [photo('calm.png')]);
  await expect.poll(() => closingAsks(page)).toBe(false);

  // Edited, kept, but this browser can't find the photo itself again.
  await page.keyboard.press('t');
  await expect(ui(page).layerRows).toHaveCount(2);
  await expect.poll(() => closingAsks(page)).toBe(true);

  // The browser's own dialog, on a real reload.
  expect(leavePrompts).toEqual([]);
  await page.reload();
  expect(leavePrompts).toEqual([expect.stringMatching(WORK)]);
});

test('closing the tab asks while an agent’s changes wait', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [photo('calm.png')]);
  await expect.poll(() => closingAsks(page)).toBe(false);
  await invert(page, 'propose');
  expect(await closingAsks(page)).toBe(true);
});

test('closing the tab asks while Recent is off and a photo was edited', async ({
  page,
}) => {
  await recentOff(page);
  await page.goto('/');
  await openWithPicker(page, [photo('calm.png')]);
  expect(await closingAsks(page)).toBe(false);
  await page.keyboard.press('t');
  await expect(ui(page).layerRows).toHaveCount(2);
  expect(await closingAsks(page)).toBe(true);
});
