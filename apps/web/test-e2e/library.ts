import type { Page } from '@playwright/test';

/*
 * A library of many photos put on the device as the app keeps it, for the
 * specs of Home's photos: works with records and thumbnails, no files.
 */

/** The shapes its photos take in turn, over a height of 373. */
const SHAPES = [560, 249, 497, 373, 560];

/** Puts `count` works on the device; load the page again to see them. */
export async function keepLibrary(page: Page, count: number) {
  await page.evaluate(
    async ({ count, shapes }) => {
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
    { count, shapes: SHAPES },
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
