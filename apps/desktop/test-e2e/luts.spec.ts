import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import type { Locator, Page } from '@playwright/test';

import {
  expect,
  openPhotos,
  photoName,
  quit,
  solidPhoto,
  tempFolder,
  test,
} from './fixtures';

/*
 * The LUTs the person keeps in the app (docs/build/items/S-13.md): where
 * each file is, never a copy of it, still there with Recent off, after a
 * restart, and after its whole folder moved. And a photo matched to
 * another's colors, opened again alone.
 */

const GRAY: [number, number, number] = [120, 120, 120];
const FOLDERS = ['Film', 'Rec709', 'Black and white'];

/** A 2-point `.cube` that puts one light on every gray: `red` tells them apart. */
const cube = (red: number) =>
  [
    'LUT_3D_SIZE 2',
    ...[0, 1].flatMap((b) =>
      [0, 1].flatMap((g) => [0, 1].map((r) => `${r * red} ${g} ${b}`)),
    ),
  ].join('\n');

/** 300 LUTs in three folders of one, each its own table. */
function manyLuts(): string {
  const root = join(tempFolder('photo-luts-'), 'V-Log');
  for (let i = 0; i < 300; i++) {
    const path = join(
      root,
      FOLDERS[i % 3],
      `Look ${String(i).padStart(3, '0')}.cube`,
    );
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, cube(i / 300));
  }
  return root;
}

const column = (page: Page) =>
  page.getByRole('region', { name: 'Canvas' }).locator('[data-column]');
const cell = (page: Page, name: string) =>
  column(page).getByRole('gridcell', { name, exact: true }).first();
const group = (page: Page, name: string) =>
  column(page).getByRole('button', { name: new RegExp(`^${name} \\d+$`) });

/**
 * A press on what is there and still: a hidden window draws a frame a
 * second, and a click waits for two of them to be the same.
 */
const press = async (target: Locator) => {
  await expect(target).toBeVisible();
  await target.dispatchEvent('click');
};

async function noNotice(page: Page) {
  await expect(async () => {
    const close = page.locator('[data-slot="toast-close"]').first();
    if (await close.count()) await close.dispatchEvent('click');
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
      timeout: 1_000,
    });
  }).toPass({ timeout: 15_000 });
}

/** Opens a photo and its LUTs. */
async function openLuts(page: Page, name: string) {
  // Heard from the start: Playwright turns the event on while it is
  // listened to, and a folder given as it goes off is lost.
  page.on('filechooser', () => {});
  await openPhotos(page, [solidPhoto(name, 120, 80, GRAY)]);
  const section = column(page).getByRole('region', {
    name: 'LUT',
    exact: true,
  });
  // The app remembers it open.
  const head = section.locator('h3 button');
  await expect(head).toBeVisible();
  if ((await head.getAttribute('aria-expanded')) !== 'true') await press(head);
  await press(section.locator('[data-opens="luts"]'));
  await expect(column(page).getByRole('grid', { name: 'LUTs' })).toBeVisible();
}

async function addFolder(page: Page, folder: string) {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    column(page).getByRole('button', { name: 'Add folder' }).click(),
  ]);
  await chooser.setFiles(folder);
}

/** Finds one by its name alone. */
async function find(page: Page, name: string) {
  await column(page).getByRole('searchbox').fill(name);
  await expect(cell(page, name)).toBeVisible();
  return cell(page, name);
}

/** The red in the middle of the picture the stage shows. */
const middleRed = (page: Page) =>
  page.locator('canvas[role="img"]').evaluateAll((canvases) => {
    const [largest] = (canvases as HTMLCanvasElement[]).sort(
      (a, b) => b.width * b.height - a.width * a.height,
    );
    const at = largest
      ?.getContext('2d')
      ?.getImageData(largest.width / 2, largest.height / 2, 1, 1).data;
    return at?.[0] ?? null;
  });
const redOf = (index: number) => Math.round((GRAY[0] * index) / 300);

test('300 in folders stay with Recent off and after a restart, without a copy, taken off and back, and found again where their folder moved', async ({
  launch,
  dataFolder,
}) => {
  test.setTimeout(120_000);
  const luts = manyLuts();
  const first = await launch();
  await first.page.evaluate(() =>
    localStorage.setItem('toollyst:works', 'off'),
  );
  await first.page.reload();
  await openLuts(first.page, 'one.png');
  await addFolder(first.page, luts);
  await expect(first.page.getByText('300 LUTs added')).toBeVisible({
    timeout: 30_000,
  });
  await noNotice(first.page);
  await find(first.page, 'Look 151');
  await press(
    cell(first.page, 'Look 151').getByRole('button', { name: 'Star' }),
  );
  await press(cell(first.page, 'Look 151'));
  await expect.poll(() => middleRed(first.page)).toBe(redOf(151));
  // Only what the app worked out of them is in its folder.
  const kept = join(dataFolder, 'files', 'luts');
  await expect.poll(() => readdirSync(join(kept, 'small')).length).toBe(300);
  expect(existsSync(join(kept, 'tables'))).toBe(false);
  // The photo closed, and the app: nothing lets go of where they are.
  await first.page
    .getByRole('region', { name: 'Canvas' })
    .getByRole('button', { name: 'Toollyst Photo' })
    .click();
  await first.page.getByRole('button', { name: 'Leave anyway' }).click();
  await quit(first.app);

  const second = await launch();
  await openLuts(second.page, 'two.png');
  const { page } = second;
  await expect(group(page, 'Starred')).toHaveText(/1$/);
  for (const name of FOLDERS) {
    await page
      .getByRole('region', { name: 'Canvas' })
      .getByRole('searchbox')
      .fill(name);
    await expect(group(page, `V-Log / ${name}`)).toHaveText(/100$/);
  }
  await press(await find(page, 'Look 210'));
  await expect.poll(() => middleRed(page)).toBe(redOf(210));

  // A folder off the list and back, its star with it; the photo's color stays.
  await column(page).getByRole('searchbox').fill('Rec709');
  const heading = group(page, 'V-Log / Rec709');
  await heading.locator('..').getByRole('button', { name: 'More' }).click();
  await page
    .getByRole('menuitem', { name: 'Take all of these off the list' })
    .click();
  await expect(heading).toHaveCount(0);
  expect(await middleRed(page)).toBe(redOf(210));
  await page
    .locator('[data-slot="toast"]', {
      hasText: '100 LUTs were taken off the list',
    })
    .getByRole('button', { name: 'Undo' })
    .click();
  await expect(heading).toHaveText(/100$/);
  await column(page).getByRole('searchbox').fill('');
  await expect(group(page, 'Starred')).toHaveText(/1$/);

  // Moved with its folder: the photo as it was, and what to do is said.
  const moved = join(tempFolder('photo-moved-'), 'V-Log');
  renameSync(luts, moved);
  await press(await find(page, 'Look 030'));
  await expect(
    page.getByText('The file of Look 030 isn’t where it was'),
  ).toBeVisible();
  await expect(cell(page, 'Look 030')).toContainText('File not found');
  expect(await middleRed(page)).toBe(redOf(210));
  await noNotice(page);
  await addFolder(page, moved);
  await expect(page.getByText('These LUTs are in already')).toBeVisible({
    timeout: 30_000,
  });
  await expect(cell(page, 'Look 030')).not.toContainText('File not found');
  await column(page).getByRole('searchbox').fill('V-Log');
  for (const name of ['Film', 'Rec709']) {
    await column(page).getByRole('searchbox').fill(name);
    await expect(group(page, `V-Log / ${name}`)).toHaveText(/100$/);
  }
  await press(await find(page, 'Look 030'));
  await expect.poll(() => middleRed(page)).toBe(redOf(30));
  await find(page, 'Look 151');
  await expect(group(page, 'Starred')).toBeVisible();
  const index = JSON.parse(readFileSync(join(kept, 'index.json'), 'utf8'));
  expect(index.luts).toHaveLength(300);
});

test('a photo matched to one matched to another opens again alone in the same colors', async ({
  launch,
}) => {
  test.setTimeout(90_000);
  const { app, page } = await launch();
  await openPhotos(page, [
    solidPhoto('first.png', 80, 60, [200, 60, 60]),
    solidPhoto('second.png', 80, 60, [90, 90, 90]),
    solidPhoto('third.png', 80, 60, [60, 90, 140]),
  ]);
  const strip = page.getByRole('navigation', { name: 'Open photos' });
  const matchTo = async (name: string, reference: string) => {
    await strip.getByRole('button', { name, exact: true }).click();
    await expect(photoName(page)).toHaveText(name);
    await page
      .getByRole('toolbar', { name: 'Tools', exact: true })
      .getByRole('button', { name: 'Add' })
      .click();
    const sheet = page.getByRole('dialog', { name: 'Add' });
    await sheet.getByRole('tab', { name: 'Adjustments' }).click();
    await sheet
      .getByRole('button', { name: 'Match color', exact: true })
      .click();
    const part = column(page).locator('[data-match]');
    const choice = part.getByRole('button', { name: reference, exact: true });
    if ((await choice.getAttribute('aria-pressed')) !== 'true') {
      await choice.click();
    }
    await expect(choice).toHaveAttribute('aria-pressed', 'true');
  };
  await matchTo('second.png', 'first.png');
  await matchTo('third.png', 'second.png');
  // Its red is the first one's by way of the second's.
  await expect.poll(() => middleRed(page)).toBeGreaterThan(100);
  // Drawn to its end, and kept.
  let matched: number | null = null;
  await expect(async () => {
    matched = await middleRed(page);
    await page.waitForTimeout(1000);
    expect(await middleRed(page)).toBe(matched);
  }).toPass({ timeout: 15_000 });
  await quit(app);

  const again = await launch();
  await again.page
    .getByRole('list', { name: 'Recent' })
    .getByRole('button', { name: /^third\.png/ })
    .click();
  await expect(photoName(again.page)).toHaveText('third.png');
  await expect.poll(() => middleRed(again.page)).toBe(matched);
  // The two it is matched by are here for it, not in the strip.
  await expect(
    again.page.getByRole('navigation', { name: 'Open photos' }),
  ).toHaveCount(0);
});
