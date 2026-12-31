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
} from '../fixtures';

/*
 * The studio's addresses: Home is the page's own, an open photo its work,
 * /works/<id>. Back and Forward move between them; leaving asks when it
 * would lose something.
 */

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
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:filter',
      values: { look: 'invert' },
      layerId: null,
    },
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

test('a work’s address opens it, never showing Home first', async ({
  page,
}) => {
  // A work whose photo needs no picking again: a new canvas.
  const { newCanvas, editor, layerRows } = ui(page);
  await page.goto('/');
  await newCanvas.click();
  const dialog = page.getByRole('dialog', { name: 'New canvas' });
  await dialog.getByRole('button', { name: /^Custom/ }).click();
  await dialog.getByLabel('Width (px)').fill('640');
  await dialog.getByLabel('Height (px)').fill('480');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(editor).toBeVisible();
  await page.keyboard.press('t');
  await expect(layerRows).toHaveCount(2);
  await expect(page).toHaveURL(WORK);
  const address = page.url();
  await expect.poll(() => keptWorks(page)).toBe(1);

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
  await page.goto(address);
  await expect(editor).toBeVisible({ timeout: 15_000 });
  await expect(layerRows).toHaveCount(2);
  const frames = await page.evaluate(
    () => (window as unknown as { __frames: string[] }).__frames,
  );
  expect(frames).not.toContain('home');
  expect(frames.at(-1)).toBe('editor');
  await expect(page).toHaveURL(address);
});

test('an address that names nothing shows Home and says so', async ({
  page,
}) => {
  const { home } = ui(page);
  await page.goto('/works/no-such-work');
  await expect(home).toBeVisible();
  await expect(page.getByText('This photo isn’t in Recent')).toBeVisible();
  await expect(page).toHaveURL('/');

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
