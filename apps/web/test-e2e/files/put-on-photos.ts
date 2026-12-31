import { expect, type Page } from '@playwright/test';

import { type Drawn, libraryOf } from '../home/library';

/*
 * What the specs of putting edits, or an action, on many photos share.
 */

/** Photos all of one gray, each by its number. */
export const grays = (...levels: number[]): Drawn[] =>
  levels.map((level, i) => ({
    name: `gray-${i}.png`,
    width: 640,
    height: 420,
    color: `rgb(${level} ${level} ${level})`,
  }));

/** How bright the middle of a photo's picture on Home is, 0–255. */
export const seenOnHome = (page: Page, name: string) =>
  libraryOf(page)
    .press(name)
    .locator('img')
    .evaluate(async (img: HTMLImageElement) => {
      // Another is put in its place meanwhile: asked again.
      if (
        !(await img.decode().then(
          () => true,
          () => false,
        ))
      )
        return -1;
      const canvas = new OffscreenCanvas(img.naturalWidth, img.naturalHeight);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(img, 0, 0);
      const { data } = context.getImageData(
        Math.round(canvas.width / 4),
        Math.round(canvas.height / 4),
        1,
        1,
      );
      return data[0];
    });

/** The dialog that shows what is put on photos before it is: pasting edits, or playing an action. */
export const dialogOf = (page: Page, name = 'Paste edits') => {
  const dialog = page.getByRole('dialog', { name });
  return {
    dialog,
    looks: dialog.locator('[data-paste-look]'),
    /** How bright the picture of the photo at `index` is. */
    seen: (index: number) =>
      dialog
        .locator('[data-paste-look]')
        .nth(index)
        .locator('canvas')
        .evaluate(
          (canvas: HTMLCanvasElement) =>
            canvas
              .getContext('2d')
              ?.getImageData(canvas.width / 4, canvas.height / 4, 1, 1)
              .data[0] ?? -1,
        ),
    /** The mean light of the picture of the photo at `index`, in stops. */
    light: (index: number) =>
      dialog
        .locator('[data-paste-look]')
        .nth(index)
        .locator('canvas')
        .evaluate((canvas: HTMLCanvasElement) => {
          const { data } =
            canvas
              .getContext('2d')
              ?.getImageData(0, 0, canvas.width, canvas.height) ?? {};
          let sum = 0;
          for (let i = 0; i < (data?.length ?? 0); i += 4) {
            const v = (data?.[i] ?? 0) / 255;
            sum += v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
          }
          return Math.log2(sum / ((data?.length ?? 0) / 4));
        }),
    ready: async () => {
      await expect(
        dialog.locator('[data-paste-look][aria-busy="true"]'),
      ).toHaveCount(0);
      await expect(dialog.locator('[data-paste-look] canvas')).not.toHaveCount(
        0,
      );
    },
    paste: (count: number) =>
      dialog.getByRole('button', {
        name: count === 1 ? 'Paste on 1 photo' : `Paste on ${count} photos`,
      }),
  };
};

export const notice = (page: Page, title: string | RegExp) =>
  page.locator('[data-slot="toast"]').filter({ hasText: title });

/** What the device keeps of a photo's layers, by its name. */
export const keptOf = (page: Page, name: string) =>
  page.evaluate(async (name) => {
    const root = await navigator.storage.getDirectory();
    const works = await root.getDirectoryHandle('works');
    const read = async (folder: FileSystemDirectoryHandle, file: string) => {
      const handle = await folder.getFileHandle(file);
      // Written over as it is read, it is read again as it is now.
      for (let tries = 0; ; tries++) {
        try {
          return JSON.parse(await (await handle.getFile()).text());
        } catch (error) {
          if (tries === 20) throw error;
          await new Promise((next) => setTimeout(next, 50));
        }
      }
    };
    for await (const folder of works.values()) {
      if (folder.kind !== 'directory') continue;
      if ((await read(folder, 'work.json')).name !== name) continue;
      return (await read(folder, 'document.json')).steps as {
        toolId: string;
        values: Record<string, unknown>;
      }[];
    }
    throw new Error(`no ${name}`);
  }, name);
