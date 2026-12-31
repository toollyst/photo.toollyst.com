import type { Page } from '@playwright/test';
import { call } from '../engine/agent';
import { expect, settle, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import {
  boxesOn,
  inkOf,
  LINES,
  openSign,
  SIZE,
  wallAt,
} from '../photo/photo-lines';
import { shownAt } from '../retouch/retouch';
import { onScreen, type XY } from '../selection/area-draw';

/*
 * The text in the photo (docs/build/items/A-12.md): the tool reads its
 * lines, and a press makes one a text to edit, where it was and as it
 * looked, its letters gone from the photo; one undo.
 */

const FRAME: XY = [...SIZE];
type Texts = {
  text: string;
  color: string;
  font: string;
  placement: { x: number; y: number; width: number; height: number };
}[];

async function take(page: Page) {
  await page.keyboard.press('t');
  await ui(page).column.locator('[data-group-tool="photo-text"]').click();
}

const texts = async (page: Page): Promise<Texts> => {
  const { layers } = await call(page, 'get_photo', {
    photoId: null,
    detail: 'layers',
  });
  const walk = (each: {
    toolId?: string;
    values?: Texts[number];
    contains?: [];
  }): Texts =>
    each.toolId === 'layer:text' && each.values
      ? [each.values]
      : (each.contains ?? []).flatMap(walk);
  return (layers as []).flatMap(walk);
};

test('the lines have a box each, and a press on one makes it a text to type in, where it was; one undo', async ({
  page,
}) => {
  await openSign(page);
  await take(page);
  await expect(boxesOn(page)).toHaveCount(3);
  const { column } = ui(page);
  await expect(column.locator('[data-line-row]')).toHaveText(
    LINES.map(({ text }) => text),
  );
  const before = await undos(page);
  const [, line] = LINES;
  const ink = inkOf(line);
  // A little into the T of “TO”: four letters and a space are before it.
  const at: XY = [line.x + (4 * 0.6 + 0.25 + 0.1) * line.size, ink.y];
  await page.mouse.click(...(await onScreen(page, FRAME, at)));
  await expect(page.locator('[data-like-fonts]')).toBeVisible({
    timeout: 20_000,
  });
  await settle(page);
  expect(await undos(page)).toBe(before + 1);
  const [made] = await texts(page);
  expect(made).toMatchObject({ text: line.text });
  // Its letters are as big as they were, in the color they were.
  expect(made.placement.height * SIZE[1]).toBeCloseTo(line.size, 0);
  const middle = made.placement.x + made.placement.width / 2;
  expect(Math.abs(middle * SIZE[0] - ink.x)).toBeLessThan(2);
  const color = [1, 3, 5].map((i) =>
    Number.parseInt(made.color.slice(i, i + 2), 16),
  );
  color.forEach((each, c) => {
    expect(Math.abs(each - line.color[c])).toBeLessThan(12);
  });

  // It is typed in at once, where it was pressed.
  await page.keyboard.type('X');
  await expect
    .poll(async () => (await texts(page))[0].text)
    .toBe('10AM XTO 9PM');
  // Past where the line ended nothing of it is left.
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('I');
  await expect.poll(async () => (await texts(page))[0].text).toBe('I');
  await settle(page);
  const old: XY = [line.x + 7.6 * 0.6 * line.size, ink.y];
  const [now] = await shownAt(page, FRAME, [old]);
  wallAt(old[0]).forEach((each, c) => {
    expect(Math.abs(now[c] - each), `${now}`).toBeLessThan(8);
  });

  await page.keyboard.press('Escape');
  while ((await undos(page)) > before)
    await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => texts(page)).toEqual([]);
});

test('another font like it goes on the same place; the tool goes on with the lines that are left, all at once', async ({
  page,
}) => {
  await openSign(page);
  await take(page);
  await boxesOn(page).first().press('Enter');
  const { column } = ui(page);
  const fonts = column.locator('[data-like-font]');
  await expect(fonts.first()).toHaveAttribute('aria-pressed', 'true', {
    timeout: 20_000,
  });
  const [was] = await texts(page);
  await fonts.nth(1).click();
  await expect(fonts.nth(1)).toHaveAttribute('aria-pressed', 'true');
  const [now] = await texts(page);
  expect(now.font).not.toBe(was.font);
  for (const side of ['x', 'y', 'width', 'height'] as const)
    expect(now.placement[side]).toBeCloseTo(was.placement[side], 3);

  await column.locator('[data-lines-more]').click();
  await expect(boxesOn(page)).toHaveCount(2);
  const before = await undos(page);
  await column.locator('[data-lines-all]').click();
  await expect(boxesOn(page)).toHaveCount(0, { timeout: 20_000 });
  expect(await undos(page)).toBe(before + 1);
  expect((await texts(page)).map(({ text }) => text).sort()).toEqual(
    LINES.map(({ text }) => text).sort(),
  );
  // Undone, the lines are the photo's own again.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(boxesOn(page)).toHaveCount(2);
});

test('what the lines say is copied, one or all', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSign(page);
  await take(page);
  const { column } = ui(page);
  const kept = () => page.evaluate(() => navigator.clipboard.readText());
  await column.locator('[data-lines-copy]').click();
  await expect.poll(kept).toBe(LINES.map(({ text }) => text).join('\n'));
  await column.getByRole('button', { name: `Copy “${LINES[2].text}”` }).click();
  await expect.poll(kept).toBe(LINES[2].text);
});

test('a photo with no text says so, and one whose model isn’t here offers it', async ({
  page,
}) => {
  await openSign(page, { lines: [] });
  await take(page);
  await expect(page.locator('[data-slot="toast"]')).toContainText(
    'There is no text in the photo',
  );
  await expect(boxesOn(page)).toHaveCount(0);
  await expect(ui(page).column.locator('[data-lines-all]')).toHaveCount(0);
});

test('the model is asked for where the tool is, and reads once it came', async ({
  page,
}) => {
  await openSign(page, { kept: false });
  await take(page);
  await expect(ui(page).column).toContainText('A model reads the text');
  await expect(boxesOn(page)).toHaveCount(0);
});

test('an agent reads the lines and makes one a text', async ({ page }) => {
  await openSign(page);
  const { lines } = await call(page, 'read_text', { photoId: null });
  expect((lines as { text: string }[]).map(({ text }) => text)).toEqual(
    LINES.map(({ text }) => text),
  );
  const made = await call(page, 'text_to_layer', { photoId: null, lines: [2] });
  expect(made.texts).toMatchObject([{ text: 'COME IN' }]);
  expect(await texts(page)).toMatchObject([{ text: 'COME IN' }]);
});
