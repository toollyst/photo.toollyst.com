import { expect, type Page } from '@playwright/test';

/*
 * A library of many photos put on the device as the app keeps it, for the
 * specs of Home's photos: works with records and thumbnails, no files.
 */

/** The shapes its photos take in turn, over a height of 373. */
const SHAPES = [560, 249, 497, 373, 560];

/** Puts `count` works on the device, and more of what the files of some say; load the page again to see them. */
export async function keepLibrary(
  page: Page,
  count: number,
  files: Record<number, Record<string, unknown>> = {},
) {
  await page.evaluate(
    async ({ count, shapes, files }) => {
      const root = await navigator.storage.getDirectory();
      const works = await root.getDirectoryHandle('works', { create: true });
      const picture = async (width: number, hue: number) => {
        const canvas = new OffscreenCanvas(width, 373);
        const context = canvas.getContext('2d');
        if (!context) throw new Error('no canvas');
        for (let k = 0; k < 300; k++) {
          const at = [(k * 97) % width, (k * 61) % 373];
          context.fillStyle = `hsl(${hue + (k % 60)} 45% ${30 + (k % 40)}%)`;
          context.fillRect(at[0], at[1], 60, 60);
        }
        return canvas.convertToBlob({ type: 'image/webp', quality: 0.82 });
      };
      const thumbs = await Promise.all(
        Array.from({ length: 40 }, (_, i) => picture(shapes[i % 5], i * 9)),
      );
      const write = async (
        folder: FileSystemDirectoryHandle,
        name: string,
        data: Blob | string,
      ) => {
        const file = await folder.getFileHandle(name, { create: true });
        const writable = await file.createWritable();
        await writable.write(data);
        await writable.close();
      };
      const day = 86_400_000;
      const start = Date.UTC(2026, 0, 1);
      const one = async (i: number) => {
        const id = `kept-${String(i).padStart(5, '0')}`;
        const name = `IMG_${String(i).padStart(4, '0')}.jpg`;
        const folder = await works.getDirectoryHandle(id, { create: true });
        await write(folder, 'thumb', thumbs[i % 40]);
        // Every tenth keeps pixels of its own, each more than the one before.
        const assets = i % 10 === 0 ? ['pixels'] : [];
        if (assets.length) {
          const own = await folder.getDirectoryHandle('assets', {
            create: true,
          });
          await write(own, 'pixels', 'x'.repeat(100_000 + (i % 200) * 1000));
        }
        const taken = new Date(start + (i % 300) * day).toISOString();
        await write(
          folder,
          'work.json',
          JSON.stringify({
            version: 3,
            id,
            name,
            createdAt: start + i,
            updatedAt: start + i,
            width: shapes[i % 5] * 10,
            height: 3730,
            source: {
              kind: 'file',
              ref: null,
              name,
              type: 'image/jpeg',
              size: 1_000_000 + i,
              modified: start,
            },
            editedBy: null,
            thumb: { type: 'image/webp', width: shapes[i % 5], height: 373 },
            assets,
            linked: {},
            edited: i % 3 === 0,
            info: {
              rating: i % 6,
              flag: [null, 'pick', null, 'reject'][i % 4],
              label: null,
              keywords: i % 7 ? ['trip'] : ['trip', 'paris'],
              title: null,
              caption: null,
              creator: null,
              copyright: null,
            },
            file: {
              camera: ['FUJIFILM X-T5', 'Canon EOS R5', 'Canon EOS R5 Mark II'][
                i % 3
              ],
              taken: taken.slice(0, 19),
              ...files[i],
            },
          }),
        );
      };
      for (let i = 0; i < count; i += 64) {
        await Promise.all(
          Array.from({ length: Math.min(64, count - i) }, (_, k) => one(i + k)),
        );
      }
    },
    { count, shapes: SHAPES, files },
  );
}

/** What a photo's record on the device says of it; null while it is being written. */
export const infoOf = (page: Page, id: string) =>
  page.evaluate(async (id) => {
    const root = await navigator.storage.getDirectory();
    const works = await root.getDirectoryHandle('works');
    const folder = await works.getDirectoryHandle(id);
    const file = await (await folder.getFileHandle('work.json')).getFile();
    const text = await file.text().catch(() => null);
    return text ? (JSON.parse(text).info as Record<string, unknown>) : null;
  }, id);

/** Home's photos on the page, and how many there are of them. */
export const libraryOf = (page: Page) => {
  const list = page.getByRole('list', { name: 'Recent' });
  return {
    list,
    cells: page.locator('[data-photo]'),
    cell: (id: string) => page.locator(`[data-photo="${id}"]`),
    press: (name: string) =>
      list.getByRole('button', { name: new RegExp(`^${name}`) }),
  };
};

/** Home with `count` photos kept, scrolled to them. */
export async function withLibrary(
  page: Page,
  count: number,
  files: Record<number, Record<string, unknown>> = {},
) {
  await page.goto('/');
  await keepLibrary(page, count, files);
  await page.reload();
  const library = libraryOf(page);
  await expect(library.cells.first()).toBeVisible();
  await page.evaluate(() => {
    const home = document.querySelector('.home-scroll');
    const bar = document.querySelector('.home-scroll h2');
    if (home && bar) {
      home.scrollTop += bar.getBoundingClientRect().top - 20;
    }
  });
  return library;
}

/** A photo made in the page: its size, and which it is. */
export type Drawn = {
  name: string;
  width: number;
  height: number;
  /** All of it of one colour. */
  color?: string;
  /** A red block in it, this far from its left, 0–1. */
  red?: number;
};

/**
 * Brings in photos whose files the app finds again: drawn in the page (each
 * its own colour, a line on every edge, one white pixel in its middle) and
 * put in a folder of the page's private files, which stands for one of the
 * person's.
 */
export async function importDrawn(page: Page, photos: readonly Drawn[]) {
  await page.evaluate(async (photos) => {
    const root = await navigator.storage.getDirectory();
    const mine = await root.getDirectoryHandle('mine', { create: true });
    const draw = async (i: number, photo: Drawn) => {
      const { name, width, height, color, red } = photo;
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.fillStyle = color ?? `hsl(${(i * 47) % 360} 60% 45%)`;
      context.fillRect(0, 0, width, height);
      context.fillStyle = `hsl(${(i * 47) % 360} 60% 25%)`;
      for (let k = 0; k < (color ? 0 : 40); k++) {
        const side = width / 40;
        context.fillRect(
          k * side,
          ((k * 7) % 11) * (height / 11),
          side / 2,
          side,
        );
      }
      context.strokeStyle = 'white';
      context.lineWidth = 8;
      context.strokeRect(4, 4, width - 8, height - 8);
      context.fillStyle = 'black';
      context.fillRect(width / 2 - 20, height / 2 - 20, 40, 40);
      context.fillStyle = 'white';
      context.fillRect(width / 2, height / 2, 1, 1);
      if (red !== undefined) {
        context.fillStyle = 'rgb(160 40 40)';
        context.fillRect(width * red, height * 0.3, width * 0.2, height * 0.4);
      }
      const type = name.endsWith('.png') ? 'image/png' : 'image/jpeg';
      return canvas.convertToBlob({ type, quality: 0.92 });
    };
    /** Those of one colour that are the same but for their names: drawn once. */
    const drawn = new Map<string, Blob>();
    for (const [i, photo] of photos.entries()) {
      const { name, ...look } = photo;
      const same = photo.color && JSON.stringify(look);
      const blob = (same && drawn.get(same)) || (await draw(i, photo));
      if (same) drawn.set(same, blob);
      const file = await mine.getFileHandle(name, { create: true });
      const writable = await file.createWritable();
      await writable.write(blob);
      await writable.close();
    }
    Object.assign(window, { showDirectoryPicker: async () => mine });
  }, photos);
  await importMine(page);
}

/** Brings in files as they are, from that folder. */
export async function importFiles(
  page: Page,
  files: readonly { name: string; bytes: Buffer }[],
) {
  for (const { name, bytes } of files) {
    await page.evaluate(
      async ({ name, base64 }) => {
        const root = await navigator.storage.getDirectory();
        const mine = await root.getDirectoryHandle('mine', { create: true });
        const data = await (
          await fetch(`data:application/octet-stream;base64,${base64}`)
        ).blob();
        const file = await mine.getFileHandle(name, { create: true });
        const writable = await file.createWritable();
        await writable.write(data);
        await writable.close();
        Object.assign(window, { showDirectoryPicker: async () => mine });
      },
      { name, base64: bytes.toString('base64') },
    );
  }
  await importMine(page);
}

/** Imports what is in the folder that stands for the person's. */
async function importMine(page: Page) {
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('menuitem', { name: 'A folder', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Import photos' });
  await dialog.getByRole('button', { name: /^Import \d+ photos?$/ }).click();
  await expect(page.getByText(/^\d+ photos? imported$/)).toBeVisible({
    timeout: 60_000,
  });
}

/** A photo's file no longer where its work says it is, so that it can't be read; or back. */
export const hidePhoto = (page: Page, name: string, hidden: boolean) =>
  page.evaluate(
    async ({ name, hidden }) => {
      const root = await navigator.storage.getDirectory();
      const works = await root.getDirectoryHandle('works');
      for await (const folder of works.values()) {
        if (folder.kind !== 'directory') continue;
        const at = folder as FileSystemDirectoryHandle;
        const kept = await at.getFileHandle('work.json');
        const text = await (await kept.getFile()).text();
        const record = JSON.parse(text);
        if (record.name !== name) continue;
        // The file it refers to isn't where it was.
        record.source.ref = hidden
          ? `gone:${record.source.ref}`
          : record.source.ref.replace(/^gone:/, '');
        const writable = await kept.createWritable();
        await writable.write(JSON.stringify(record));
        await writable.close();
        return;
      }
      throw new Error(`no ${name}`);
    },
    { name, hidden },
  );
