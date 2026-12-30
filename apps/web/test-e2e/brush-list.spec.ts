import { type AbrObject, abrFile, prc, pxl } from '@photo/test-assets/abr';
import type { Page } from '@playwright/test';

import { chip, takeBrush } from './brush';
import { dragFiles, expect, expectNoCutText, test, ui } from './fixtures';
import {
  drawn,
  openWall,
  retouched,
  setLine,
  shownAt,
  stroke,
  WALL,
} from './retouch';
import { selectArea } from './selection';

/* The brushes to paint with: ours, the person's own, and those of a file (docs/build/items/S-74.md). */

const LONG = `Dry chalk for the sky ${'and the sea '.repeat(6)}`.trim();

/** All the brushes to pick from. */
async function openList(page: Page) {
  await ui(page).column.locator('[data-brush-in-hand]').click();
  await expect(ui(page).column.locator('[data-brush-list]')).toBeVisible();
}

/** The brush the last stroke was painted with. */
const lastBrush = async (page: Page) =>
  JSON.stringify((await retouched(page))[0].strokes.at(-1));

test('each brush shows its own stroke, and paints with it', async ({
  page,
}) => {
  await openWall(page);
  await takeBrush(page);
  await openList(page);
  const { column } = ui(page);
  const tiles = column.locator('[data-brush]');
  expect(await tiles.count()).toBeGreaterThanOrEqual(20);
  for (const tile of await tiles.all()) {
    await tile.scrollIntoViewIfNeeded();
    await expect(tile.locator('canvas[data-drawn]')).toBeVisible();
  }
  // No two are the same picture.
  const pictures = await tiles.evaluateAll((all) =>
    all.map(
      (tile) =>
        (
          tile.querySelector('canvas') as HTMLCanvasElement | null
        )?.toDataURL() ?? '',
    ),
  );
  expect(new Set(pictures).size).toBe(pictures.length);
  await expectNoCutText(page);
  await page.screenshot({ path: 'test-results/brush-list.png' });

  const chalk = column.locator('[data-brush="ours:chalk"]');
  await chalk.click();
  await expect(chalk).toHaveAttribute('aria-pressed', 'true');
  await stroke(page, WALL, [
    [200, 300],
    [700, 300],
  ]);
  await drawn(page);
  expect(await lastBrush(page)).toContain('made:chalk');
});

test('a brush is changed, kept by a name, and there for another photo and after a reload', async ({
  page,
}) => {
  await openWall(page);
  await takeBrush(page);
  const { column } = ui(page);
  await openList(page);
  await column.locator('[data-brush="ours:chalk"]').click();
  await chip(page, 'Back to the brush').click();
  await chip(page, 'Change this brush').click();
  const editor = column.locator('[data-brush-editor]');
  const shown = () =>
    editor
      .locator('canvas')
      .evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL());
  await expect(editor.locator('canvas[data-drawn]')).toBeVisible();
  const before = await shown();
  await setLine(page, 'Spacing', 180);
  await expect.poll(shown).not.toBe(before);
  for (const fold of await editor.locator('[data-brush-fold]').all()) {
    const trigger = fold.getByRole('button').first();
    if ((await trigger.getAttribute('aria-expanded')) === 'false') {
      await trigger.click();
    }
  }
  await expectNoCutText(page);
  await page.screenshot({ path: 'test-results/brush-editor.png' });

  await chip(page, 'Keep as my brush').click();
  const name = editor.getByRole('textbox', { name: 'Name of the brush' });
  await expect(name).toHaveValue('Chalk');
  await name.fill(LONG);
  await name.press('Enter');
  await chip(page, 'Back to the brush').click();
  await openList(page);
  const own = column.locator('[data-brush^="own:"]');
  await expect(own).toHaveCount(1);
  await expect(own).toContainText(LONG);
  await expect(own).toHaveAttribute('aria-pressed', 'true');
  await expectNoCutText(page);

  await page.reload();
  await openWall(page);
  await takeBrush(page);
  await openList(page);
  await own.click();
  await expect(own).toHaveAttribute('aria-pressed', 'true');
  await stroke(page, WALL, [
    [200, 300],
    [700, 300],
  ]);
  await drawn(page);
  expect(await lastBrush(page)).toContain('"spacing":180');
  // All of them stay to try another.
  await expect(own).toBeVisible();

  // Gone, and back.
  await chip(page, 'Back to the brush').click();
  await chip(page, 'Change this brush').click();
  await editor.getByRole('button', { name: /^Remove/ }).click();
  await openList(page);
  await expect(own).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).last().click();
  await expect(own).toHaveCount(1);
});

const leaf: AbrObject = {
  is: 'sampledBrush',
  Dmtr: pxl(60),
  Rndn: prc(100),
  'Nm  ': 'Leaf tip',
  Spcn: prc(110),
  Intr: true,
  flipX: false,
  flipY: false,
  sampledData: 'leaf-1',
};

/** A square with its lower half thin paint. */
const square = {
  id: 'leaf-1',
  width: 60,
  height: 60,
  data: Uint8Array.from({ length: 3600 }, (_, i) => (i < 1800 ? 255 : 90)),
};

test('a Photoshop brush file dropped on the photo brings its brushes', async ({
  page,
}) => {
  await openWall(page);
  await takeBrush(page);
  const bytes = abrFile({
    brushes: [{ is: 'brushPreset', 'Nm  ': 'Falling squares', Brsh: leaf }],
    tips: [square],
    patterns: [],
  });
  await dragFiles(ui(page).stage, [
    {
      name: 'mine.abr',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(bytes),
    },
  ]);
  await expect(page.getByText('1 brush added')).toBeVisible();
  const { column } = ui(page);
  await openList(page);
  const own = column.locator('[data-brush^="own:"]');
  await expect(own).toContainText('Falling squares');
  await own.click();
  await expect(own).toHaveAttribute('aria-pressed', 'true');
  await chip(page, 'Back to the brush').click();
  await setLine(page, 'Steady hand', 0);
  // As wide as it was in Photoshop.
  await expect(
    column.getByRole('spinbutton', { name: 'Brush size' }),
  ).toHaveValue('60');
  await stroke(page, WALL, [[450, 300]]);
  await drawn(page);
  await page.mouse.move(2, 2);
  const [full, thin, off] = await shownAt(page, WALL, [
    [450, 285],
    [450, 315],
    [450, 340],
  ]);
  expect(Math.min(...full)).toBeGreaterThan(248);
  expect(Math.min(...thin)).toBeLessThan(230);
  expect(Math.min(...off)).toBeLessThan(200);

  // It is the photo's once painted with, wherever the brush goes.
  const kept = await lastBrush(page);
  expect(kept).toContain('asset:tip-60x60-');
});

test('what is selected becomes a brush, as large as it is', async ({
  page,
}) => {
  await openWall(page);
  await selectArea(page, { kind: 'rect', xy: [0.1, 0.1, 0.2, 0.2] });
  await takeBrush(page);
  await openList(page);
  await chip(page, 'Brush of the selection').click();
  const own = ui(page).column.locator('[data-brush^="own:"]');
  await expect(own).toHaveAttribute('aria-pressed', 'true');
  await chip(page, 'Back to the brush').click();
  await expect(
    ui(page).column.getByRole('spinbutton', { name: 'Brush size' }),
  ).toHaveValue('180');
});
