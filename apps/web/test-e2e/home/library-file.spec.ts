import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';

import {
  callTool,
  dragFiles,
  expect,
  expectNoHorizontalOverflow,
  test,
  ui,
} from '../fixtures';
import { importDrawn, libraryOf } from './library';

/*
 * The library carried to another computer in a file, and joined to the one
 * there (docs/build/items/N-27.md).
 */

test.use({ diskProfile: true });

/** The folder the picker hands out from now on. */
const pick = (page: Page, folder: string) =>
  page.evaluate(async (folder) => {
    let at = await navigator.storage.getDirectory();
    for (const part of folder.split('/')) {
      at = await at.getDirectoryHandle(part, { create: true });
    }
    Object.assign(window, { showDirectoryPicker: async () => at });
  }, folder);

/**
 * Another computer: nothing of the app on it, the person's photos in
 * another folder when `carried`, or nowhere.
 */
async function another(page: Page, carried: boolean) {
  await page.evaluate(async (carried) => {
    const root = await navigator.storage.getDirectory();
    if (carried) {
      const mine = await root.getDirectoryHandle('mine');
      const disk = await root.getDirectoryHandle('disk', { create: true });
      const there = await disk.getDirectoryHandle('2026', { create: true });
      for await (const entry of mine.values()) {
        const file = await (entry as FileSystemFileHandle).getFile();
        const to = await there.getFileHandle(entry.name, { create: true });
        const writable = await to.createWritable();
        await writable.write(file);
        await writable.close();
      }
    }
    for (const name of ['mine', 'works', 'library']) {
      await root.removeEntry(name, { recursive: true }).catch(() => {});
    }
    for (const { name } of await indexedDB.databases()) {
      if (name) indexedDB.deleteDatabase(name);
    }
  }, carried);
  await page.goto('/');
}

/** The dialog, and no notice. */
const shown = (page: Page) => page.locator('[data-slot="dialog-content"]');

const menu = async (page: Page, item: string) => {
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('menuitem', { name: item }).click();
};

/** The library's file, downloaded. */
async function exported(page: Page) {
  await menu(page, 'Export the library…');
  const dialog = page.getByRole('dialog', { name: 'Export the library' });
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(
    /^Toollyst photos \d{4}-\d\d-\d\d\.toollyst-photos$/,
  );
  return readFile(await file.path());
}

async function bringIn(page: Page, file: Buffer) {
  const chooser = page.waitForEvent('filechooser');
  await menu(page, 'A library’s file…');
  await (await chooser).setFiles({
    name: 'Toollyst photos.toollyst-photos',
    mimeType: '',
    buffer: file,
  });
}

const edit = async (page: Page, exposure: number) => {
  const done = await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:adjust',
      values: { exposure },
      layerId: null,
    },
    'auto',
  );
  expect(done.isError, done.text).toBeFalsy();
};

/** The color in a photo's picture on Home says whether it was edited. */
async function colorOf(page: Page) {
  const { data } = await callTool(
    page,
    'sample',
    {
      photoId: null,
      points: [{ x: 0.3, y: 0.3 }],
      size: null,
      region: null,
      upTo: null,
    },
    'ask',
  );
  const { samples } = data as { samples: { rgb: number[] }[] };
  return samples[0].rgb;
}

const PHOTOS = [
  { name: 'sea.jpg', width: 1200, height: 800, color: '#3c78b4' },
  { name: 'hill.jpg', width: 1200, height: 800, color: '#508040' },
];

test('all of it is on another computer, and the photos are found in a folder there', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, PHOTOS);
  const library = libraryOf(page);
  await library.press('sea.jpg').dblclick();
  await expect(ui(page).stage).toBeVisible();
  await edit(page, 40);
  const edited = await colorOf(page);
  await page.goBack();
  await expect(library.cells).toHaveCount(2);
  const recent = await callTool(
    page,
    'list_recent',
    { name: null, limit: null },
    'ask',
  );
  const works = recent.data.works as { workId: string; name: string }[];
  const sea = works.find(({ name }) => name === 'sea.jpg')?.workId ?? '';
  await callTool(
    page,
    'collection',
    {
      action: 'create',
      collectionId: null,
      name: 'Summer',
      workIds: [sea],
      filter: null,
    },
    'auto',
  );
  const file = await exported(page);

  await another(page, true);
  await expect(library.cells).toHaveCount(0);
  await bringIn(page, file);
  const dialog = shown(page);
  await expect(dialog).toContainText('All are new here.');
  await dialog.getByRole('button', { name: 'Bring in' }).click();
  await expect(dialog).toContainText('2 photos came in.');
  await expect(dialog).toContainText('2 photos aren’t where they were');
  await expect(library.cells).toHaveCount(2);

  // A folder they aren't in, then the disk they are on.
  await pick(page, 'empty/none');
  await dialog.getByRole('button', { name: 'Look in a folder…' }).click();
  await expect(dialog).toContainText('2 photos aren’t where they were');
  await pick(page, 'disk');
  await dialog.getByRole('button', { name: 'Look in a folder…' }).click();
  await expect(dialog).toContainText('2 were found.');
  await dialog.getByRole('button', { name: 'Done' }).click();

  await library.press('sea.jpg').dblclick();
  await expect(ui(page).stage).toBeVisible();
  expect(await colorOf(page)).toEqual(edited);
  // What was done there is undone here.
  await expect(
    page.getByRole('button', { name: 'Undo', exact: true }),
  ).toBeEnabled();
  const all = await callTool(page, 'list_collections', {}, 'ask');
  expect(all.data.collections).toMatchObject([
    { name: 'Summer', works: [sea] },
  ]);
});

test('with the photos in a folder beside it, by the keyboard; they are the very ones there', async ({
  page,
}) => {
  // Where the export's folder is picked, from the first load on.
  await page.addInitScript(() => {
    const usb = async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle('usb', {
        create: true,
      });
    Object.assign(window, { showDirectoryPicker: usb });
  });
  await page.goto('/');
  await importDrawn(page, PHOTOS);
  const library = libraryOf(page);
  await page.getByRole('button', { name: 'Import', exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem', { name: 'Export the library…' }).focus();
  await page.keyboard.press('Enter');
  const saving = page.getByRole('dialog', { name: 'Export the library' });
  await saving.getByRole('switch', { name: 'The photos themselves' }).focus();
  await page.keyboard.press('Space');
  await saving.getByRole('button', { name: 'Choose a folder…' }).focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByText('2 photos are in the library’s file'),
  ).toBeVisible();
  const there = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const usb = await root.getDirectoryHandle('usb');
    const names: string[] = [];
    let file: File | null = null;
    for await (const entry of usb.values()) {
      if (entry.kind === 'file') {
        file = await (entry as FileSystemFileHandle).getFile();
        names.push(entry.name);
        continue;
      }
      for await (const inside of (
        entry as FileSystemDirectoryHandle
      ).values()) {
        names.push(`${entry.name}/${inside.name}`);
      }
    }
    const bytes = new Uint8Array((await file?.arrayBuffer()) ?? []);
    return { names: names.sort(), bytes: [...bytes] };
  });
  const base = `Toollyst photos ${there.names[0].slice(16, 26)}`;
  expect(there.names).toEqual([
    `${base}.toollyst-photos`,
    `${base}/hill.jpg`,
    `${base}/sea.jpg`,
  ]);

  await another(page, false);
  await bringIn(page, Buffer.from(there.bytes));
  const dialog = shown(page);
  await dialog.getByRole('button', { name: 'Bring in' }).click();
  await pick(page, 'usb');
  await dialog.getByRole('button', { name: 'Look in a folder…' }).click();
  await expect(dialog).toContainText('2 were found.');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await library.press('sea.jpg').dblclick();
  await expect(ui(page).stage).toBeVisible();
  // Written anew on the way, and known to be the same all the same.
  await expect(page.getByText('The photo changed')).toHaveCount(0);
});

test('a photo edited both here and there is kept as both, or as the person says', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, [PHOTOS[0]]);
  const library = libraryOf(page);
  const open = async () => {
    await library.press('sea.jpg').dblclick();
    await expect(ui(page).stage).toBeVisible();
  };
  await open();
  await edit(page, 40);
  const first = await colorOf(page);
  await page.goBack();
  const file = await exported(page);
  await open();
  await callTool(page, 'undo', { photoId: null, redo: false }, 'auto');
  await edit(page, -40);
  const later = await colorOf(page);
  expect(later).not.toEqual(first);
  await page.goBack();
  await expect(library.cells).toHaveCount(1);

  await bringIn(page, file);
  const dialog = shown(page);
  await expect(dialog).toContainText('1 was edited both here and there.');
  await dialog.getByRole('button', { name: 'Bring in' }).click();
  await expect(dialog).toContainText('1 is kept as a copy too.');
  await expect(dialog).toContainText('The library is here');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(library.cells).toHaveCount(2);
  await library.press('sea copy.jpg').dblclick();
  await expect(ui(page).stage).toBeVisible();
  expect(await colorOf(page)).toEqual(first);
  await page.goBack();
  await open();
  expect(await colorOf(page)).toEqual(later);
  await page.goBack();

  await bringIn(page, file);
  await dialog.getByRole('radio', { name: 'The one here' }).click();
  await dialog.getByRole('button', { name: 'Bring in' }).click();
  await expect(dialog).toContainText('1 stayed as it is.');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(library.cells).toHaveCount(2);
});

test('an agent makes the file and brings one in', async ({ page }) => {
  await page.goto('/');
  await importDrawn(page, PHOTOS);
  const made = await callTool(
    page,
    'export_photos',
    {
      photoIds: null,
      library: true,
      preset: null,
      settings: null,
      save: null,
    },
    'ask',
  );
  expect(made.isError, made.text).toBeFalsy();
  const [resource] = made.content as unknown as {
    resource?: { blob: string };
  }[];
  const data = resource.resource?.blob;
  expect(data).toBeTruthy();
  await another(page, false);
  const done = await callTool(
    page,
    'import_photos',
    {
      files: [
        {
          name: 'x.toollyst-photos',
          mimeType: 'application/vnd.toollyst.photos+zip',
          data,
        },
      ],
      preset: null,
      amount: null,
      duplicates: null,
    },
    'propose',
  );
  expect(done.isError, done.text).toBeFalsy();
  const [library] = done.data.libraries as { came: string[] }[];
  expect(library.came).toHaveLength(2);
  await expect(libraryOf(page).cells).toHaveCount(2);
});

test('dropped, what isn’t a library says so', async ({ page }) => {
  await page.goto('/');
  await importDrawn(page, [PHOTOS[0]]);
  await dragFiles(page.getByRole('region', { name: 'Home' }), [
    {
      name: 'Old.toollyst-photos',
      mimeType: '',
      buffer: Buffer.from('not a library'),
    },
  ]);
  await expect(shown(page)).toContainText('It is not a library of photos.');
});

test.describe('on a phone, in Korean and in the dark', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    colorScheme: 'dark',
  });

  test('the dialogs are within the page', async ({ page }) => {
    await page.goto('/');
    await importDrawn(page, PHOTOS);
    await page.goto('/ko');
    await page.getByRole('button', { name: '가져오기', exact: true }).tap();
    await page.getByRole('menuitem', { name: '라이브러리 내보내기…' }).tap();
    await expect(shown(page)).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '가져오기', exact: true }).tap();
    await page.getByRole('menuitem', { name: '없어진 사진 찾기…' }).tap();
    await expect(shown(page)).toContainText('모든 사진이 제자리에 있습니다');
    await expectNoHorizontalOverflow(page);
  });
});
