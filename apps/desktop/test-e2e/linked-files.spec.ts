import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

import type { Page } from '@playwright/test';

import {
  expect,
  layerRows,
  openPhotos,
  photoName,
  quit,
  solidPhoto,
  tempFolder,
  test,
} from './fixtures';

/*
 * A work never keeps a copy of the person's files (AGENTS.md): a picture
 * put on a photo, or the pictures inside a drawing, are read from their
 * files again when the work opens. A file that moved is asked for first.
 */

const BLUE: [number, number, number] = [30, 60, 200];
const RED: [number, number, number] = [220, 30, 30];

/** Writes test files to a folder, as files on the disk. */
function onDisk(...files: { name: string; buffer: Buffer | string }[]) {
  const folder = tempFolder('photo-linked-');
  return files.map(({ name, buffer }) => {
    const path = join(folder, name);
    writeFileSync(path, buffer);
    return path;
  });
}

type Kept = {
  id: string;
  name: string;
  assets: string[];
  linked: Record<string, { ref: string; name: string; part: { kind: string } }>;
  /** When it last opened as another picture, unedited. */
  otherSince?: number;
  /** When it was written last. */
  written: number;
  /** The files kept in the work's own folder. */
  files: string[];
};

/** The works kept in the app's data folder, as written. */
function keptWorks(dataFolder: string): Kept[] {
  const root = join(dataFolder, 'files', 'works');
  if (!existsSync(root)) return [];
  return readdirSync(root).flatMap((id) => {
    const path = join(root, id, 'work.json');
    if (!existsSync(path)) return [];
    const record = JSON.parse(readFileSync(path, 'utf8'));
    const assets = join(root, id, 'assets');
    return [
      {
        ...record,
        written: statSync(path).mtimeMs,
        files: existsSync(assets) ? readdirSync(assets) : [],
      },
    ];
  });
}

/** The work named `name`, once it is kept with what `ready` asks of it. */
async function keptWork(
  dataFolder: string,
  name: string,
  ready: (work: Kept) => boolean,
): Promise<Kept> {
  let found: Kept | undefined;
  await expect
    .poll(
      () => {
        found = keptWorks(dataFolder).find((work) => work.name === name);
        return Boolean(found && ready(found));
      },
      { timeout: 15_000 },
    )
    .toBe(true);
  return found as Kept;
}

/** Puts a picture file on the photo with Add › Images › From your files. */
async function placeFromFiles(page: Page, path: string) {
  await page
    .getByRole('toolbar', { name: 'Tools', exact: true })
    .getByRole('button', { name: 'Add' })
    .click();
  const sheet = page.getByRole('dialog', { name: 'Add' });
  await sheet.getByRole('tab', { name: 'Images' }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    sheet.getByRole('button', { name: 'From your files' }).click(),
  ]);
  await chooser.setFiles(path);
}

/** The color in the middle of the picture the stage shows. */
function middleColor(page: Page) {
  // Its canvas alone: the ones the selection's line is drawn on aren't the window's to read.
  return page.locator('canvas[role="img"]').evaluateAll((canvases) => {
    const [largest] = (canvases as HTMLCanvasElement[]).sort(
      (a, b) => b.width * b.height - a.width * a.height,
    );
    const context = largest?.getContext('2d');
    if (!context) return null;
    const [r, g, b] = context.getImageData(
      Math.floor(largest.width / 2),
      Math.floor(largest.height / 2),
      1,
      1,
    ).data;
    return [r, g, b];
  });
}

const isRed = (color: number[] | null) =>
  !!color && color[0] > 180 && color[2] < 80;
const isBlue = (color: number[] | null) =>
  !!color && color[2] > 160 && color[0] < 80;

/** Opens the work named `name` from Home's Recent. */
async function openFromRecent(page: Page, name: string) {
  await page
    .getByRole('list', { name: 'Recent' })
    .getByRole('button', { name: new RegExp(`^${name}`) })
    .click();
}

test('a picture put on a photo is read from its file again, never copied', async ({
  launch,
  dataFolder,
}) => {
  const { app, page } = await launch();
  await openPhotos(page, [solidPhoto('beach.png', 120, 80, BLUE)]);
  const [logo] = onDisk(solidPhoto('logo.png', 40, 30, RED));
  await placeFromFiles(page, logo);
  await expect(layerRows(page)).toHaveCount(2);
  await expect.poll(() => middleColor(page).then(isRed)).toBe(true);

  const work = await keptWork(
    dataFolder,
    'beach.png',
    (each) => Object.keys(each.linked).length === 1,
  );
  const [link] = Object.values(work.linked);
  expect(link).toMatchObject({ name: 'logo.png', part: { kind: 'whole' } });
  expect(work.assets).toEqual([]);
  expect(work.files).toEqual([]);

  // Next time, the picture comes from its file.
  await quit(app);
  const again = await launch();
  await openFromRecent(again.page, 'beach.png');
  await expect(photoName(again.page)).toHaveText('beach.png');
  await expect(layerRows(again.page)).toHaveCount(2);
  await expect.poll(() => middleColor(again.page).then(isRed)).toBe(true);
});

test('a picture undone is there by Redo after the app was quit, read from its file; gone from there, nothing asks for it', async ({
  launch,
  dataFolder,
}) => {
  const first = await launch();
  await openPhotos(first.page, [solidPhoto('beach.png', 120, 80, BLUE)]);
  const [logo] = onDisk(solidPhoto('logo.png', 40, 30, RED));
  await placeFromFiles(first.page, logo);
  await expect.poll(() => middleColor(first.page).then(isRed)).toBe(true);
  const undo = (page: Page) =>
    page
      .getByRole('toolbar', { name: 'Tools', exact: true })
      .getByRole('button', { name: 'Undo' });
  await undo(first.page).click();
  await expect(layerRows(first.page)).toHaveCount(1);
  await quit(first.app);
  const work = await keptWork(dataFolder, 'beach.png', () => true);
  expect(Object.keys(work.linked)).toHaveLength(1);
  expect(work.files).toEqual([]);

  /** Opened again as it was left, one Redo and one Undo. */
  const redone = async (shows: (color: number[] | null) => boolean) => {
    const { app, page } = await launch();
    await openFromRecent(page, 'beach.png');
    await expect(photoName(page)).toHaveText('beach.png');
    await expect(layerRows(page)).toHaveCount(1);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect(layerRows(page)).toHaveCount(2);
    await expect.poll(() => middleColor(page).then(shows)).toBe(true);
    await undo(page).click();
    await expect(layerRows(page)).toHaveCount(1);
    await expect(page.getByRole('dialog', { name: /Where is/ })).toHaveCount(0);
    await quit(app);
  };
  await redone(isRed);
  renameSync(logo, `${logo}.moved.png`);
  await redone(isBlue);
});

test('a picture whose file is as it was is the one the work was left with, and saved anew another', async ({
  launch,
  dataFolder,
}) => {
  const first = await launch();
  await openPhotos(first.page, [solidPhoto('beach.png', 120, 80, BLUE)]);
  const [logo] = onDisk(solidPhoto('logo.png', 40, 30, RED));
  await placeFromFiles(first.page, logo);
  await keptWork(
    dataFolder,
    'beach.png',
    (each) => Object.keys(each.linked).length === 1,
  );
  await quit(first.app);
  /** The work opened again, drawn as `shows` says, and kept: since when it is another picture. */
  const opened = async (shows: (color: number[] | null) => boolean) => {
    const { app, page } = await launch();
    const before = Date.now();
    await openFromRecent(page, 'beach.png');
    await expect.poll(() => middleColor(page).then(shows)).toBe(true);
    const { otherSince } = await keptWork(
      dataFolder,
      'beach.png',
      ({ written }) => written > before,
    );
    await quit(app);
    return otherSince;
  };
  expect(await opened(isRed)).toBeUndefined();
  writeFileSync(logo, solidPhoto('logo.png', 40, 30, BLUE).buffer);
  const since = await opened(isBlue);
  expect(since).toBeGreaterThan(0);
  expect(await opened(isBlue)).toBe(since);
});

test('a picture that moved is asked for before the work opens: found, or left out', async ({
  launch,
  dataFolder,
}) => {
  const first = await launch();
  await openPhotos(first.page, [solidPhoto('beach.png', 120, 80, BLUE)]);
  const [logo] = onDisk(solidPhoto('logo.png', 40, 30, RED));
  await placeFromFiles(first.page, logo);
  await keptWork(
    dataFolder,
    'beach.png',
    (each) => Object.keys(each.linked).length === 1,
  );
  await quit(first.app);
  const moved = `${logo}.moved.png`;
  renameSync(logo, moved);

  // Left out: the work opens without it, and keeps asking for it.
  const second = await launch();
  await openFromRecent(second.page, 'beach.png');
  const ask = second.page.getByRole('dialog', {
    name: 'Where is logo.png?',
  });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Open without it' }).click();
  await expect(photoName(second.page)).toHaveText('beach.png');
  await expect(layerRows(second.page)).toHaveCount(2);
  await expect.poll(() => middleColor(second.page).then(isBlue)).toBe(true);
  await quit(second.app);

  // Found: the picture is back, and the work finds it there from now on.
  const third = await launch();
  await openFromRecent(third.page, 'beach.png');
  const again = third.page.getByRole('dialog', {
    name: 'Where is logo.png?',
  });
  const [chooser] = await Promise.all([
    third.page.waitForEvent('filechooser'),
    again.getByRole('button', { name: 'Find it' }).click(),
  ]);
  await chooser.setFiles(moved);
  await expect(again).toBeHidden();
  await expect(photoName(third.page)).toHaveText('beach.png');
  await expect.poll(() => middleColor(third.page).then(isRed)).toBe(true);
  await keptWork(dataFolder, 'beach.png', (each) =>
    Object.values(each.linked).some((link) => link.ref === moved),
  );
});

test('the pictures inside a drawing are read from the drawing again', async ({
  launch,
  dataFolder,
}) => {
  const picture = solidPhoto('inside.png', 40, 30, RED).buffer;
  const [drawing] = onDisk({
    name: 'badge.svg',
    buffer: `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="rgb(30,60,200)"/><image href="data:image/png;base64,${picture.toString('base64')}" x="100" y="75" width="200" height="150"/></svg>`,
  });
  const { app, page } = await launch({ files: [drawing] });
  await expect(photoName(page)).toHaveText('badge.png');
  await expect.poll(() => middleColor(page).then(isRed)).toBe(true);
  const work = await keptWork(
    dataFolder,
    'badge.png',
    (each) => Object.keys(each.linked).length === 1,
  );
  expect(Object.values(work.linked)[0]).toMatchObject({
    name: 'badge.svg',
    part: { kind: 'svg' },
  });
  expect(work.files).toEqual([]);

  await quit(app);
  const again = await launch();
  await openFromRecent(again.page, 'badge.png');
  await expect(photoName(again.page)).toHaveText('badge.png');
  await expect.poll(() => middleColor(again.page).then(isRed)).toBe(true);
});

test('removing one work from Recent leaves another on the same photo able to open it', async ({
  launch,
  dataFolder,
}) => {
  const { app, page } = await launch();
  const [photo] = onDisk(solidPhoto('shared.png', 80, 60, BLUE));
  // The same photo, opened twice: two works.
  for (let i = 0; i < 2; i++) {
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: /^Open a photo/ }).click(),
    ]);
    await chooser.setFiles(photo);
    await expect(photoName(page)).toHaveText('shared.png');
    await page.getByRole('button', { name: 'Toollyst Photo' }).click();
  }
  await expect
    .poll(() => keptWorks(dataFolder).filter((w) => w.name === 'shared.png'))
    .toHaveLength(2);

  const cards = page
    .getByRole('list', { name: 'Recent' })
    .getByRole('button', { name: /^shared\.png/ });
  await cards.first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Remove from Recent' }).click();
  await expect(cards).toHaveCount(1);
  // Once its notice goes, taken off the disk too, its references let go of.
  await page
    .locator('[data-slot="toast-close"]')
    .first()
    .dispatchEvent('click');
  await expect
    .poll(() => keptWorks(dataFolder).filter((w) => w.name === 'shared.png'))
    .toHaveLength(1);
  await quit(app);

  const again = await launch();
  await openFromRecent(again.page, 'shared.png');
  await expect(photoName(again.page)).toHaveText('shared.png');
  await expect(
    again.page.getByRole('dialog', { name: 'Pick the photo again' }),
  ).toHaveCount(0);
});

test('a folder that moved: one photo picked again finds the others that went with it, and no stranger', async ({
  launch,
  dataFolder,
}) => {
  const root = tempFolder('photo-moved-');
  const trip = join(root, 'trip');
  mkdirSync(join(trip, 'day 2'), { recursive: true });
  const put = (name: string, color: [number, number, number], width = 300) => {
    const path = join(trip, name);
    writeFileSync(path, solidPhoto(name, width, 200, color).buffer);
    return path;
  };
  const names = ['a.png', 'b.png', 'day 2/c.png', 'other.png'];
  const paths = names.map((name, i) => put(name, i ? BLUE : RED, 300 + i * 10));
  const first = await launch();
  await expect(async () => {
    const [chooser] = await Promise.all([
      first.page.waitForEvent('filechooser', { timeout: 2_000 }),
      first.page.getByRole('button', { name: /^Open a photo/ }).click(),
    ]);
    await chooser.setFiles(paths);
  }).toPass({ timeout: 20_000 });
  await expect(photoName(first.page)).toHaveText('other.png');
  for (const name of ['a.png', 'b.png', 'c.png', 'other.png']) {
    await keptWork(dataFolder, name, () => true);
  }
  await quit(first.app);

  // The folder goes elsewhere under another name; one is another photo by now.
  const moved = join(root, 'archive', 'summer');
  mkdirSync(join(root, 'archive'));
  renameSync(trip, moved);
  writeFileSync(
    join(moved, 'other.png'),
    solidPhoto('other.png', 90, 40, RED).buffer,
  );

  const { page } = await launch();
  await openFromRecent(page, 'a.png');
  const ask = page.getByRole('dialog', { name: 'Pick the photo again' });
  await expect(ask).toBeVisible();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    ask.getByRole('button', { name: 'Pick the photo' }).click(),
  ]);
  await chooser.setFiles(join(moved, 'a.png'));
  await expect(photoName(page)).toHaveText('a.png');
  await expect(page.getByText('2 more photos found')).toBeVisible();
  const home = page.getByRole('button', { name: 'Toollyst Photo' });
  for (const [name, size] of [
    ['b.png', '310 × 200'],
    ['c.png', '320 × 200'],
  ]) {
    await home.click();
    await openFromRecent(page, name);
    await expect(photoName(page)).toHaveText(name);
    await expect(page.getByText(size, { exact: true })).toBeVisible();
  }
  await home.click();
  await openFromRecent(page, 'other.png');
  await expect(ask).toBeVisible();
});

test('a picture changed in another app is said once the window is back, and read again where it was', async ({
  launch,
}) => {
  const { page } = await launch();
  await openPhotos(page, [solidPhoto('calm.png', 200, 100, [240, 240, 240])]);
  const [red] = onDisk(solidPhoto('red.png', 80, 60, RED));
  await placeFromFiles(page, red);
  await expect(layerRows(page)).toHaveCount(2);
  await expect.poll(async () => isRed(await middleColor(page))).toBe(true);

  const back = () =>
    page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const said = page.getByText('red.png was changed in another app');
  // Nothing changed, nothing said.
  await back();
  await page.waitForTimeout(300);
  await expect(said).toHaveCount(0);

  writeFileSync(red, solidPhoto('red.png', 160, 120, BLUE).buffer);
  await back();
  await expect(said).toBeVisible({ timeout: 2000 });
  // Said once, not at each look away.
  await back();
  await page.waitForTimeout(200);
  await expect(said).toHaveCount(1);
  await page.getByRole('button', { name: 'Read again' }).click();
  await expect.poll(async () => isBlue(await middleColor(page))).toBe(true);
  await expect(said).toHaveCount(0);
  await expect(layerRows(page)).toHaveCount(2);
});

test('the photo itself changed in another app is opened anew, its layers on it', async ({
  launch,
  dataFolder,
}) => {
  const { page } = await launch();
  const [blue] = onDisk(solidPhoto('calm.png', 200, 100, BLUE));
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: /^Open a photo/ }).click(),
  ]);
  await chooser.setFiles(blue);
  await expect(photoName(page)).toHaveText('calm.png');
  const [small] = onDisk(solidPhoto('small.png', 4, 4, [0, 0, 0]));
  await placeFromFiles(page, small);
  await expect(layerRows(page)).toHaveCount(2);
  await keptWork(dataFolder, 'calm.png', (work) =>
    Object.values(work.linked).some(({ name }) => name === 'small.png'),
  );

  writeFileSync(blue, solidPhoto('calm.png', 300, 100, RED).buffer);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(
    page.getByText('calm.png was changed in another app'),
  ).toBeVisible({ timeout: 2000 });
  await page.getByRole('button', { name: 'Read again' }).click();
  await expect(layerRows(page)).toHaveCount(2);
  const corner = () =>
    page.locator('canvas[role="img"]').evaluateAll((canvases) => {
      const [largest] = (canvases as HTMLCanvasElement[]).sort(
        (a, b) => b.width * b.height - a.width * a.height,
      );
      const data = largest?.getContext('2d')?.getImageData(2, 2, 1, 1).data;
      return data ? [...data].slice(0, 3) : null;
    });
  await expect.poll(async () => isRed(await corner())).toBe(true);
  await expect(photoName(page)).toHaveText('calm.png');
});
