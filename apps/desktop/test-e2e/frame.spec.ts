import { connectHttp } from '@photo/director-mcp-http/testing';
import type { ElectronApplication, Locator, Page } from '@playwright/test';

import {
  connectClaudeCode,
  expect,
  layerRows,
  openPhotos,
  solidPhoto,
  test,
} from './fixtures';

/*
 * Where the AI stands in the editor's frame (docs/build/items/S-01.md, 지킬
 * 것 6 and row 18 of the table of places): its orb at the dock's end, its
 * scene over the photo alone, what it proposes kept whatever is pressed
 * beside it, and Escape taking the scene before anything in the hand.
 */

const RED: [number, number, number] = [200, 40, 40];

const add = {
  photoId: null,
  toolId: 'layer:filter',
  values: { look: 'invert' },
  layerId: null,
};

const dock = (page: Page) =>
  page.getByRole('toolbar', { name: 'Tools', exact: true });
const orb = (page: Page) => dock(page).getByRole('button', { name: /^AI · / });
const column = (page: Page) => page.locator('aside[data-column]');
const scene = (page: Page) => page.locator('[data-ai-scene]');
const review = (page: Page) =>
  page.getByRole('status').filter({ hasText: 'Suggested' });

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('not on the page');
  return box;
}

/** The window another size, as a person drags it. */
async function resize(
  app: ElectronApplication,
  page: Page,
  width: number,
  height: number,
) {
  await app.evaluate(
    ({ BrowserWindow }, [width, height]) => {
      const [window] = BrowserWindow.getAllWindows();
      window.setMinimumSize(1, 1);
      window.setContentSize(width, height);
    },
    [width, height],
  );
  await expect
    .poll(() => page.evaluate(() => [innerWidth, innerHeight]))
    .toEqual([width, height]);
}

test('18. the AI’s orb stands at the dock’s end, what it says clear of the column', async ({
  launch,
}) => {
  const { app, page } = await launch();
  await openPhotos(page, [solidPhoto('red.png', 300, 200, RED)]);
  await resize(app, page, 1280, 800);
  const last = await dock(page).evaluate((bar) =>
    bar.lastElementChild?.getAttribute('aria-label'),
  );
  expect(last).toBe('AI · not connected');
  await orb(page).click();
  const said = page.getByRole('dialog', { name: 'AI' });
  await expect(said).toBeVisible();
  const [beside, bar] = [await boxOf(column(page)), await boxOf(dock(page))];
  // Once it has risen into place.
  await expect
    .poll(async () => {
      const popover = await boxOf(said);
      return {
        column: popover.x + popover.width <= beside.x,
        dock: popover.y + popover.height <= bar.y,
      };
    })
    .toEqual({ column: true, dock: true });
  await page.keyboard.press('Escape');
  await expect(said).toBeHidden();
  // Nowhere in the editor is there a line to talk to it: that is its app's.
  await expect(
    page.getByRole('region', { name: 'Canvas' }).getByRole('textbox'),
  ).toHaveCount(0);
});

test('its scene is over the photo alone; the column pressed closes it, and the suggestion waits', async ({
  launch,
}) => {
  test.setTimeout(60_000);
  const { app, page } = await launch();
  await openPhotos(page, [solidPhoto('red.png', 300, 200, RED)]);
  const { url, token } = await connectClaudeCode(page);
  const agent = await connectHttp(url, token);
  await expect(scene(page)).toBeVisible();
  await agent.callTool('add_layer', add);
  await expect(review(page)).toHaveText('Suggested · 1 change');

  for (const [width, height, upright] of [
    [1280, 800, false],
    [820, 1180, true],
  ] as const) {
    await resize(app, page, width, height);
    if (!(await scene(page).isVisible())) {
      await orb(page).click();
      await page.getByRole('button', { name: 'Review' }).click();
    }
    await expect(review(page)).toBeVisible();
    // The words' own fade over: they are where they stay.
    await expect(scene(page)).toHaveCSS('opacity', '1');
    const where = `${width}×${height}`;
    const [over, beside] = [
      await boxOf(scene(page)),
      await boxOf(column(page)),
    ];
    expect(over.x, where).toBe(0);
    expect(over.y, where).toBe(48);
    if (upright) {
      expect(over.width, where).toBe(width);
      expect(over.y + over.height, where).toBe(beside.y);
    } else {
      expect(over.x + over.width, where).toBe(beside.x);
      expect(over.y + over.height, where).toBe(height);
    }
    for (const name of ['Keep all', 'Discard']) {
      const button = await boxOf(page.getByRole('button', { name }));
      expect(button.x + button.width, where).toBeLessThanOrEqual(
        over.x + over.width,
      );
      expect(button.y + button.height, where).toBeLessThanOrEqual(
        over.y + over.height,
      );
    }
    // On a slider of the photo's values: nothing is set by it.
    const slider = column(page).getByRole('slider').first();
    const { x, y, width: wide, height: tall } = await boxOf(slider);
    await page.mouse.click(x + wide / 2 + 20, y + tall / 2);
    await expect(scene(page)).toHaveCount(0);
    await expect(layerRows(page)).toHaveCount(1);
    await orb(page).click();
    await expect(
      page.getByText('The AI’s suggestion waits: 1 change.'),
    ).toBeVisible();
    await page.keyboard.press('Escape');
  }
  await orb(page).click();
  await page.getByRole('button', { name: 'Review' }).click();
  await page.getByRole('button', { name: 'Keep all' }).click();
  await expect(layerRows(page)).toHaveCount(2);
  await agent.close();
});

test('Escape closes the scene and leaves what is painted; the next one drops it', async ({
  launch,
}) => {
  const { page } = await launch();
  await openPhotos(page, [solidPhoto('red.png', 300, 200, RED)]);
  const { url, token } = await connectClaudeCode(page);
  const agent = await connectHttp(url, token);
  await expect(scene(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(scene(page)).toHaveCount(0);
  // The waiting screen fades slowly in a window out of sight, over the photo.
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.keyboard.press('j');
  const handles = page.getByTestId('brush-handles');
  await expect(handles).toBeVisible();
  const photo = await boxOf(
    page.getByRole('region', { name: 'Photo' }).first(),
  );
  const stroke = async (y: number) => {
    await page.mouse.move(photo.x + photo.width * 0.3, photo.y + y);
    await page.mouse.down();
    await page.mouse.move(photo.x + photo.width * 0.6, photo.y + y, {
      steps: 5,
    });
    await page.mouse.up();
  };
  await stroke(photo.height * 0.3);
  await expect(handles).toHaveAttribute('data-strokes', '1');
  await stroke(photo.height * 0.6);
  await expect(handles).toHaveAttribute('data-strokes', '2');

  await agent.callTool('add_layer', add);
  await expect(review(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(scene(page)).toHaveCount(0);
  await expect(handles).toHaveAttribute('data-strokes', '2');
  await page.keyboard.press('Escape');
  await expect(handles).toHaveAttribute('data-strokes', '0');
  await page.keyboard.press('Escape');
  await expect(handles).toHaveCount(0);
  await agent.close();
});
