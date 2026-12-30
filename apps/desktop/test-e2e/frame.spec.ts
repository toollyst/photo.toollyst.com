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
      await page.getByRole('button', { name: 'Review', exact: true }).click();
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
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await page.getByRole('button', { name: 'Keep all' }).click();
  await expect(layerRows(page)).toHaveCount(2);
  await agent.close();
});

/** Every word of the scene in sight and its buttons, by what they say, where they stand. */
const wordsOf = (page: Page) =>
  scene(page).evaluate((root) => {
    const found: { said: string; box: [number, number, number, number] }[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const said = node.textContent?.trim();
      const parent = node.parentElement;
      if (!said || !parent || parent.closest('button, [aria-hidden="true"]')) {
        continue;
      }
      const range = document.createRange();
      range.selectNodeContents(node);
      const { left, top, right, bottom } = range.getBoundingClientRect();
      if (right > left) found.push({ said, box: [left, top, right, bottom] });
    }
    for (const button of root.querySelectorAll('button')) {
      if (!button.textContent?.trim()) continue;
      const { left, top, right, bottom } = button.getBoundingClientRect();
      found.push({ said: button.innerText, box: [left, top, right, bottom] });
    }
    return found;
  });

test('in a narrow window the scene’s words and buttons run into none of each other', async ({
  launch,
}) => {
  const { app, page } = await launch();
  await openPhotos(page, [solidPhoto('red.png', 300, 200, RED)]);
  const { url, token } = await connectClaudeCode(page);
  const agent = await connectHttp(url, token);
  await expect(scene(page)).toBeVisible();
  await agent.callTool('add_layer', add);
  await expect(review(page)).toHaveText('Suggested · 1 change');
  // From two rows at the bottom to one, and with the words in the middle.
  for (const [width, height] of [
    [390, 844],
    [360, 640],
    [639, 800],
    [660, 800],
    [1280, 800],
  ] as const) {
    await resize(app, page, width, height);
    await expect(scene(page)).toHaveCSS('opacity', '1');
    const where = `${width}×${height}`;
    await expect
      .poll(async () => {
        const words = await wordsOf(page);
        const seen = words.map(({ said }) => said).join(' ');
        const into = words.flatMap((a, index) =>
          words
            .slice(index + 1)
            .filter(
              (b) =>
                a.box[0] < b.box[2] - 1 &&
                b.box[0] < a.box[2] - 1 &&
                a.box[1] < b.box[3] - 1 &&
                b.box[1] < a.box[3] - 1,
            )
            .map((b) => `"${a.said}" into "${b.said}"`),
        );
        const outside = words
          .filter(({ box }) => box[0] < -1 || box[2] > width + 1)
          .map(({ said }) => `"${said}" past the window`);
        return {
          said: ['Suggested', 'Add Filter', 'Keep all', 'Discard'].filter(
            (each) => !seen.includes(each),
          ),
          wrong: [...into, ...outside],
        };
      }, where)
      .toEqual({ said: [], wrong: [] });
  }
  await agent.close();
});

test('Escape closes the scene and leaves what is painted; the next one puts the tool down', async ({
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

  // The eraser, what is painted waiting for its button.
  await page.keyboard.press('j');
  const eraser = page.locator('[data-retouch-stage]');
  await expect(eraser).toBeVisible();
  await page.locator('[data-erase-gathers]').click();
  const waits = async (count: number) => {
    const strokes = page.locator('canvas[data-strokes-over]');
    if (!count) await expect(strokes).toHaveCount(0);
    else {
      await expect(strokes).toHaveAttribute('data-strokes-over', `${count}`);
    }
  };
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
  await waits(1);
  await stroke(photo.height * 0.6);
  await waits(2);

  await agent.callTool('add_layer', add);
  await expect(review(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(scene(page)).toHaveCount(0);
  await waits(2);
  // Put down with no model here to fill them: they go, and it says so.
  await page.keyboard.press('Escape');
  await expect(eraser).toHaveCount(0);
  await waits(0);
  await expect(page.getByText('Nothing was erased')).toBeVisible();
  await agent.close();
});
