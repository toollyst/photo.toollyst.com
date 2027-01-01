import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';

import { addLayer, newCanvas } from '../engine/agent';
import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  jpegWithExif,
  LONG_NAME,
  openPhotoCount,
  photo,
  stubRawDecoder,
  test,
  ui,
} from '../fixtures';
import { libraryOf } from './library';

/*
 * Bringing photos in (docs/build/items/S-40.md): a folder picked or
 * dropped, looked over before any comes in, none opened, none copied.
 */

// The photos' files are found again by their handles, which a private window
// of the browser the tests run in on GitHub can't read back: it goes down.
test.use({ diskProfile: true });

type Named = { name: string; buffer: Buffer };

/** A folder on the disk with these files, by their paths in it. */
function folder(at: string, files: Named[]) {
  for (const { name, buffer } of files) {
    const path = join(at, name);
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, buffer);
  }
  return at;
}

/** Picks a folder by the page's own folder input: its files aren't found again later. */
async function importFolder(page: Page, at: string) {
  await page.evaluate(() => {
    Object.assign(window, { showDirectoryPicker: undefined });
  });
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('menuitem', { name: 'A folder', exact: true }).click(),
  ]);
  await chooser.setFiles(at);
  const dialog = page.getByRole('dialog', { name: 'Import photos' });
  await expect(dialog).toBeVisible();
  return dialog;
}

/**
 * Picks a folder the browser hands the app itself, which finds its files
 * again: one put in the page's private files stands for the person's.
 */
async function importOwnFolder(page: Page, name: string, files: Named[]) {
  await page.evaluate(
    async ({ name, files }) => {
      const root = await navigator.storage.getDirectory();
      const mine = await root.getDirectoryHandle(name, { create: true });
      for (const file of files) {
        const parts = file.name.split('/');
        let folder = mine;
        for (const part of parts.slice(0, -1)) {
          folder = await folder.getDirectoryHandle(part, { create: true });
        }
        const handle = await folder.getFileHandle(parts.at(-1) ?? '', {
          create: true,
        });
        const writable = await handle.createWritable();
        await writable.write(
          Uint8Array.from(atob(file.data), (char) => char.charCodeAt(0)),
        );
        await writable.close();
      }
      Object.assign(window, { showDirectoryPicker: async () => mine });
    },
    {
      name,
      files: files.map((file) => ({
        name: file.name,
        data: file.buffer.toString('base64'),
      })),
    },
  );
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('menuitem', { name: 'A folder', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Import photos' });
  await expect(dialog).toBeVisible();
  return dialog;
}

const TRIP: Named[] = [
  photo('IMG_2.png', 640, 400),
  photo('IMG_10.png', 400, 640),
  { ...photo('IMG_3.png', 500, 500), name: 'day 2/IMG_3.png' },
  { name: 'notes.txt', buffer: Buffer.from('not a photo') },
  { name: '._IMG_2.png', buffer: Buffer.from('hidden') },
];

const trip = (at: string) => folder(join(at, 'trip'), TRIP);

test('a folder is looked over, and what is left checked comes in with its keywords', async ({
  page,
}) => {
  await page.goto('/');
  const dialog = await importOwnFolder(page, 'trip', TRIP);
  const files = dialog.getByRole('checkbox');
  // As a person reads them, its subfolder too, nothing hidden.
  await expect(files).toHaveCount(3);
  expect(
    await files.evaluateAll((all) =>
      all.map((each) => each.getAttribute('data-candidate')),
    ),
  ).toEqual(['IMG_3.png', 'IMG_2.png', 'IMG_10.png']);
  await expect(files.first().locator('img')).toBeVisible();
  await dialog.getByRole('switch', { name: 'Subfolders too' }).click();
  await expect(files).toHaveCount(2);
  await dialog.getByRole('switch', { name: 'Subfolders too' }).click();
  await dialog.getByRole('checkbox', { name: 'IMG_10.png' }).click();
  await expect(dialog.getByText('2 of 3 selected')).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Keywords' }).fill('trip, Lisbon');
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'the Import screen');
  await dialog.getByRole('button', { name: 'Import 2 photos' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('2 photos imported')).toBeVisible();

  const { press, cells } = libraryOf(page);
  await expect(cells).toHaveCount(2);
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.getByRole('button', { name: /^Lisbon 2/ }).click();
  await expect(cells).toHaveCount(2);
  await page.keyboard.press('Escape');

  // It opens as a photo opened from its file.
  await press('IMG_2.png').click();
  await expect(ui(page).topBar.getByRole('heading', { level: 1 })).toHaveText(
    'IMG_2.png',
  );
});

test('files here already are left out, and come in again only when pressed', async ({
  page,
}, info) => {
  await page.goto('/');
  const at = trip(info.outputDir);
  const first = await importFolder(page, at);
  await first.getByRole('button', { name: 'Import 3 photos' }).click();
  await expect(page.getByText('3 photos imported')).toBeVisible();
  const again = await importFolder(page, at);
  await expect(
    again.getByRole('checkbox', { name: /here already$/ }),
  ).toHaveCount(3);
  await expect(again.getByText('0 of 3 selected')).toBeVisible();
  await expect(again.getByRole('button', { name: /^Import 0/ })).toBeDisabled();
  await again.getByRole('checkbox', { name: /IMG_3/ }).click();
  await again.getByRole('button', { name: 'Import 1 photo' }).click();
  await expect(page.getByText('1 photo imported')).toBeVisible();
  await expect(libraryOf(page).cells).toHaveCount(4);
});

test('a camera RAW comes in by its own picture, never decoded until it opens', async ({
  page,
}) => {
  const raws = await stubRawDecoder(page);
  await page.goto('/');
  const jpeg = await jpegWithExif(page);
  // A RAW as its camera lays it out: a TIFF that names its picture, held upright.
  const head = Buffer.alloc(8 + 2 + 3 * 12 + 4);
  head.write('II*\0', 0, 'latin1');
  head.writeUInt32LE(8, 4);
  head.writeUInt16LE(3, 8);
  const tag = (k: number, id: number, type: number, value: number) => {
    const from = 10 + k * 12;
    head.writeUInt16LE(id, from);
    head.writeUInt16LE(type, from + 2);
    head.writeUInt32LE(1, from + 4);
    head.writeUInt32LE(value, from + 8);
  };
  tag(0, 0x112, 3, 6);
  tag(1, 0x201, 4, 200);
  tag(2, 0x202, 4, jpeg.buffer.length);
  const raw = Buffer.concat([
    head,
    Buffer.alloc(200 - head.length),
    jpeg.buffer,
  ]);
  const dialog = await importOwnFolder(page, 'raws', [
    { name: 'DSC_1.NEF', buffer: raw },
  ]);
  await expect(dialog.getByRole('checkbox').locator('img')).toBeVisible();
  await dialog.getByRole('button', { name: 'Import 1 photo' }).click();
  await expect(page.getByText('1 photo imported')).toBeVisible();
  expect(raws.count).toBe(0);
  const { cells, press } = libraryOf(page);
  await expect(cells.locator('img')).toBeVisible();
  const box = await cells.boundingBox();
  // Turned as the RAW says.
  expect((box?.height ?? 0) > (box?.width ?? 0)).toBe(true);

  await press('DSC_1.NEF').click();
  await expect(ui(page).topBar).toBeVisible();
  await expect.poll(() => raws.count).toBeGreaterThan(0);
  // Its size was a guess until now: nothing is said of another shape.
  await expect(page.getByText('This photo has a different shape')).toHaveCount(
    0,
  );
  // Its picture on Home is the photo as it opened from then on.
  await ui(page).homeButton.click();
  await expect
    .poll(async () => {
      const now = await cells.boundingBox();
      return now ? now.width / now.height : 0;
    })
    .toBeCloseTo(2, 1);
});

test('several open together, the first of them shown', async ({ page }) => {
  await page.goto('/');
  const dialog = await importOwnFolder(page, 'trip', TRIP);
  await dialog.getByRole('button', { name: 'Import 3 photos' }).click();
  await expect(page.getByText('3 photos imported')).toBeVisible();
  const { press } = libraryOf(page);
  await press('IMG_10.png').click({ modifiers: ['ControlOrMeta'] });
  await press('IMG_3.png').click();
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect.poll(() => openPhotoCount(page)).toBe(2);
  await expect(ui(page).topBar.getByRole('heading', { level: 1 })).toHaveText(
    /^IMG_(10|3)\.png$/,
  );
});

test('stopped, what came in stays and nothing more does', async ({
  page,
}, info) => {
  await page.goto('/');
  const many = Array.from({ length: 120 }, (_, i) =>
    photo(`IMG_${i}.png`, 1600, 1200),
  );
  const dialog = await importFolder(
    page,
    folder(join(info.outputDir, 'many'), many),
  );
  await dialog.getByRole('button', { name: 'Import 120 photos' }).click();
  const { cells } = libraryOf(page);
  await expect(cells.first()).toBeAttached();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByText('The rest did not come in.')).toBeVisible();
  const heading = page.getByRole('heading', { name: /^Recent/ });
  const count = Number((await heading.innerText()).match(/\d+/)?.[0]);
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThan(120);
  await page.waitForTimeout(500);
  await expect(heading).toHaveText(new RegExp(`Recent\\s*${count}$`));
  // All of them are whole on the device.
  await page.reload();
  await expect(heading).toHaveText(new RegExp(`Recent\\s*${count}$`));
});

test('a file that is no photo is named, and the rest come in', async ({
  page,
}, info) => {
  await page.goto('/');
  const at = folder(join(info.outputDir, 'odd'), [
    photo('good.png', 64, 64),
    { name: 'broken.png', buffer: Buffer.from('nothing of a picture') },
    photo(LONG_NAME, 64, 64),
  ]);
  const dialog = await importFolder(page, at);
  await expectNoHorizontalOverflow(page);
  await dialog.getByRole('button', { name: 'Import 3 photos' }).click();
  await expect(page.getByText('2 photos imported')).toBeVisible();
  await expect(page.getByText('Couldn’t read broken.png.')).toBeVisible();
  await expect(libraryOf(page).cells).toHaveCount(2);
});

test('an agent’s import and the person’s are one library', async ({ page }) => {
  await page.goto('/');
  const data = photo('from-agent.png', 80, 60).buffer.toString('base64');
  const done = await callTool(
    page,
    'import_photos',
    {
      files: [{ name: 'from-agent.png', mimeType: 'image/png', data }],
      keywords: ['agent'],
    },
    'auto',
  );
  expect(JSON.stringify(done)).toContain('from-agent.png');
  await expect(libraryOf(page).press('from-agent.png')).toBeAttached();
});

/** Drops what is at a path on the disk, a folder too, as the system does. */
async function dropPath(page: Page, path: string) {
  const cdp = await page.context().newCDPSession(page);
  const data = { items: [], files: [path], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'dragOver', 'drop'] as const) {
    await cdp.send('Input.dispatchDragEvent', { type, x: 400, y: 300, data });
    // The page says it takes them a moment later, as a hand waits.
    await page.waitForTimeout(150);
  }
  await cdp.detach();
}

test('a folder dropped brings its photos to look over and its LUTs, from its subfolders too', async ({
  page,
}, info) => {
  await page.goto('/');
  await expect(ui(page).openPhoto).toBeVisible();
  const cube = `LUT_3D_SIZE 2\n${Array.from({ length: 8 }, (_, i) => `${i & 1} ${(i >> 1) & 1} ${i >> 2}`).join('\n')}\n`;
  const at = folder(join(info.outputDir, 'shoot'), [
    ...TRIP,
    { name: 'looks/warm/One.cube', buffer: Buffer.from(cube) },
  ]);
  await dropPath(page, at);
  const dialog = page.getByRole('dialog', { name: 'Import photos' });
  await expect(dialog.getByRole('checkbox')).toHaveCount(3);
  await expect(dialog.getByText(/From shoot\./)).toBeVisible();
  await expect(
    dialog.getByRole('switch', { name: 'Subfolders too' }),
  ).toBeVisible();
  await expect(page.getByText('1 LUT added')).toBeVisible();
  await dialog.getByRole('button', { name: 'Import 3 photos' }).click();
  await expect(page.getByText('3 photos imported')).toBeVisible();
  // One that has nothing says so.
  const none = folder(join(info.outputDir, 'none'), [
    { name: 'notes.txt', buffer: Buffer.from('words') },
  ]);
  await dropPath(page, none);
  await expect(
    page.getByText('Nothing in this folder opens here'),
  ).toBeVisible();
});

test('a preset goes on every photo that comes in, and shows on Home', async ({
  page,
}) => {
  await page.goto('/');
  const photoId = await newCanvas(page, 320, 240, '#808080', 'Grey');
  await addLayer(page, 'layer:adjust', { exposure: -100 }, null, photoId);
  const saved = await callTool(
    page,
    'copy_to_all_photos',
    {
      photoId,
      to: null,
      action: 'save_preset',
      preset: { name: 'Dark' },
      only: ['tone'],
    },
    'auto',
  );
  expect(saved.text).toContain('Dark');
  await ui(page).homeButton.click();
  const dialog = await importOwnFolder(page, 'trip', TRIP);
  await dialog.getByRole('combobox', { name: 'Preset' }).click();
  await page.getByRole('option', { name: 'Dark' }).click();
  await dialog.getByRole('button', { name: 'Import 3 photos' }).click();
  await expect(page.getByText('3 photos imported')).toBeVisible();
  const { cell, press } = libraryOf(page);
  /** How bright a photo's picture on Home is, 0–255. */
  const bright = async (name: string) => {
    const id = await press(name).locator('..').getAttribute('data-photo');
    const picture = cell(id ?? '').locator('img');
    await expect(picture).toBeAttached();
    return picture.evaluate(async (image: HTMLImageElement) => {
      await image.decode();
      const canvas = new OffscreenCanvas(32, 32);
      const context = canvas.getContext('2d');
      context?.drawImage(image, 0, 0, 32, 32);
      const { data } = context?.getImageData(0, 0, 32, 32) ?? {};
      if (!data) throw new Error('no picture');
      return [...data].reduce((sum, value) => sum + value, 0) / data.length;
    });
  };
  const dark = await bright('IMG_2.png');
  // The same without it.
  const plain = await importOwnFolder(page, 'other', [
    photo('plain.png', 640, 400),
  ]);
  await plain.getByRole('button', { name: 'Import 1 photo' }).click();
  await expect(page.getByText('1 photo imported')).toBeVisible();
  expect(dark).toBeLessThan((await bright('plain.png')) - 15);
  // Its layer is there to change by hand once it opens.
  await press('IMG_2.png').click();
  await expect(ui(page).layerRows.first()).toBeVisible();
});
