import type { Page } from '@playwright/test';

import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  test,
} from '../fixtures';
import { hidePhoto, importDrawn, libraryOf } from '../home/library';
import { grays, keptOf, notice } from './put-on-photos';

/*
 * Photos made into files with settings (docs/build/items/S-45.md): seen as
 * they will be, written one by one in a folder the person picks, what went
 * wrong told by name and done again alone.
 */

// The files imported are found again when a work opens.
test.use({ diskProfile: true });

/** The folder the person picks: one of the page's own, which a page can write in as in any. */
const FOLDER = 'My exports';

const withFolder = (page: Page) =>
  page.addInitScript((name) => {
    Object.assign(window, {
      showDirectoryPicker: async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle(name, {
          create: true,
        }),
    });
  }, FOLDER);

type Written = { path: string; size: number; width: number; height: number };

/** Every file in the folder, by its path, with how large its picture is. */
const written = (page: Page): Promise<Written[]> =>
  page.evaluate(async (name) => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle(name, { create: true });
    const files: Written[] = [];
    const walk = async (at: FileSystemDirectoryHandle, path: string) => {
      for await (const each of at.values()) {
        const place = path ? `${path}/${each.name}` : each.name;
        if (each.kind === 'directory') {
          await walk(each as FileSystemDirectoryHandle, place);
          continue;
        }
        // One being put in its place may be gone from the name it was listed by.
        const file = await (each as FileSystemFileHandle)
          .getFile()
          .catch(() => null);
        if (!file) continue;
        const picture = await createImageBitmap(file).catch(() => null);
        files.push({
          path: place,
          size: file.size,
          width: picture?.width ?? 0,
          height: picture?.height ?? 0,
        });
      }
    };
    await walk(folder, '');
    return files.sort((a, b) => a.path.localeCompare(b.path));
  }, FOLDER);

const paths = async (page: Page) =>
  (await written(page)).map(({ path }) => path);

/** The color of a file's picture at 0–1 places. */
const colorOf = (page: Page, path: string, places: [number, number][]) =>
  page.evaluate(
    async ({ folder, path, places }) => {
      let at = await (
        await navigator.storage.getDirectory()
      ).getDirectoryHandle(folder);
      const parts = path.split('/');
      const name = parts.pop() as string;
      for (const each of parts) at = await at.getDirectoryHandle(each);
      const file = await (await at.getFileHandle(name)).getFile();
      const picture = await createImageBitmap(file);
      const canvas = new OffscreenCanvas(picture.width, picture.height);
      const context = canvas.getContext('2d');
      context?.drawImage(picture, 0, 0);
      return places.map(([x, y]) => [
        ...(context?.getImageData(
          Math.floor(x * picture.width),
          Math.floor(y * picture.height),
          1,
          1,
        ).data ?? []),
      ]);
    },
    { folder: FOLDER, path, places },
  );

const dialogOf = (page: Page) => {
  const dialog = page.locator('[data-slot="dialog-content"]').filter({
    has: page.getByRole('heading', { name: 'Export', exact: true }),
  });
  const preset = (name: string) =>
    dialog.locator('button[aria-pressed]').filter({ hasText: name });
  return {
    dialog,
    preset,
    preview: dialog.locator('[data-export-preview]'),
    name: dialog.locator('[data-export-name]'),
    ready: async () => {
      await expect(dialog.locator('[data-export-preview]')).toHaveAttribute(
        'aria-busy',
        'false',
        { timeout: 20_000 },
      );
      await expect(dialog.locator('[data-export-picture]')).toBeVisible();
    },
    choose: async (what: string, option: string) => {
      await dialog.getByRole('combobox', { name: what }).click();
      await page.getByRole('option', { name: option, exact: true }).click();
    },
    pickFolder: async () => {
      await dialog.getByRole('button', { name: 'Pick a folder…' }).click();
      await expect(dialog.locator('[data-export-folder]')).toHaveText(FOLDER);
    },
    submit: (label: string) => dialog.getByRole('button', { name: label }),
  };
};

/** Home with every photo picked and the dialog open. */
async function asked(page: Page) {
  await libraryOf(page).cells.first().locator('[data-photo-press]').focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+Shift+e');
  const made = dialogOf(page);
  await made.ready();
  return made;
}

test('three presets at once, one of them changed, each in a folder of its own: as they were shown', async ({
  page,
}) => {
  await withFolder(page);
  await page.goto('/');
  await importDrawn(
    page,
    grays(120, 90, 60).map((each) => ({ ...each, width: 1600, height: 1000 })),
  );
  const made = await asked(page);
  const { dialog, preset, name, preview } = made;
  await made.pickFolder();
  await preset('For email').click();
  await dialog.getByRole('checkbox', { name: 'Export with Instagram' }).click();
  await dialog
    .getByRole('checkbox', { name: 'Export with Full size JPEG' })
    .click();
  // One that is on with others is changed as it is alone.
  await dialog.getByRole('checkbox', { name: 'Export with For email' }).click();
  await dialog.getByRole('checkbox', { name: 'Export with For email' }).click();
  await dialog.getByRole('spinbutton', { name: 'Pixels on it' }).fill('800');
  await page.keyboard.press('Tab');
  await expect(preset('For email')).toContainText('changed');
  await made.ready();
  await expect(preview).toContainText('800 × 500');
  await expect(name).toHaveText(/^gray-\d\.jpg$/);
  const said = await preview.locator('p').nth(1).textContent();
  const shown = (await name.textContent()) as string;
  await made.submit('Export 9 files').click();
  await expect(dialog).toBeHidden();
  const done = notice(page, '9 files exported');
  await expect(done).toContainText(`In ${FOLDER}.`);
  const files = await written(page);
  expect(files.map(({ path }) => path)).toEqual(
    ['For email', 'Full size JPEG', 'Instagram'].flatMap((folder) =>
      [0, 1, 2].map((i) => `${folder}/gray-${i}.jpg`),
    ),
  );
  const sizeOf = (path: string) => files.find((each) => each.path === path);
  expect(sizeOf('For email/gray-0.jpg')).toMatchObject({
    width: 800,
    height: 500,
  });
  expect(sizeOf('Instagram/gray-0.jpg')).toMatchObject({ width: 1080 });
  expect(sizeOf('Full size JPEG/gray-0.jpg')).toMatchObject({ width: 1600 });
  // The very file that was shown, as large as it was said to be.
  const { size } = sizeOf(`For email/${shown}`) as Written;
  expect(said).toContain(
    size < 1024 ? `${size} B` : `${Math.round(size / 1024)} KB`,
  );
});

test('a file that is there already is told of, and renamed, replaced or left as asked', async ({
  page,
}) => {
  await withFolder(page);
  await page.goto('/');
  await importDrawn(page, grays(120, 90));
  let made = await asked(page);
  await made.pickFolder();
  await made.submit('Export 2 photos').click();
  await expect(notice(page, '2 files exported')).toBeVisible();
  expect(await paths(page)).toEqual(['gray-0.jpg', 'gray-1.jpg']);
  const before = await written(page);

  // The folder is the one of last time, and what is in it is known.
  made = await asked(page);
  await expect(made.dialog.locator('[data-export-folder]')).toHaveText(FOLDER);
  await expect(made.dialog).toContainText(
    '2 files by these names are there already.',
  );
  await made.submit('Export 2 photos').click();
  await expect
    .poll(() => paths(page))
    .toEqual(['gray-0-2.jpg', 'gray-0.jpg', 'gray-1-2.jpg', 'gray-1.jpg']);

  made = await asked(page);
  await made.choose('If one is there', 'Leave it, skip');
  await made.submit('Export 2 photos').click();
  await expect(notice(page, 'their files are there already')).toBeVisible();
  expect(await paths(page)).toHaveLength(4);

  made = await asked(page);
  await made.choose('If one is there', 'Replace it');
  await made.choose('Size by', 'Long side');
  await made.dialog
    .getByRole('spinbutton', { name: 'Pixels on it' })
    .fill('200');
  await page.keyboard.press('Tab');
  await made.submit('Export 2 photos').click();
  await expect
    .poll(async () =>
      (await written(page)).find(({ path }) => path === 'gray-0.jpg'),
    )
    .toMatchObject({ width: 200 });
  // Both in their places, nothing half written beside them.
  await expect.poll(() => paths(page)).toHaveLength(4);
  expect(before.find(({ path }) => path === 'gray-0.jpg')?.width).toBe(640);
});

test('one that can’t be read is told by its name, the others are there, and only it is done again under its number', async ({
  page,
}) => {
  await withFolder(page);
  await page.goto('/');
  await importDrawn(
    page,
    grays(...Array.from({ length: 12 }, (_, i) => 40 + i * 15)),
  );
  const made = await asked(page);
  await made.pickFolder();
  await made.dialog
    .getByRole('textbox', { name: 'File names' })
    .fill('trip-{n:2}-{name}');
  await hidePhoto(page, 'gray-5.png', true);
  await made.submit('Export 12 photos').click();
  await expect(notice(page, '11 files exported')).toBeVisible({
    timeout: 30_000,
  });
  const failed = notice(page, '1 photo wasn’t exported');
  await expect(failed).toContainText('gray-5.png: Its file isn’t where it was');
  const first = await paths(page);
  expect(first).toHaveLength(11);
  const missing = Array.from({ length: 12 }, (_, i) =>
    String(i + 1).padStart(2, '0'),
  ).find((n) => !first.some((path) => path.startsWith(`trip-${n}`)));
  await hidePhoto(page, 'gray-5.png', false);
  await failed.getByRole('button', { name: 'Try again' }).click();
  await expect(notice(page, '1 file exported')).toBeVisible();
  expect(await paths(page)).toEqual(
    [...first, `trip-${missing}-gray-5.jpg`].sort(),
  );
});

test('stopped, every file that is there is whole', async ({ page }) => {
  await withFolder(page);
  await page.goto('/');
  await importDrawn(
    page,
    grays(...Array.from({ length: 24 }, (_, i) => 40 + i * 5)).map((each) => ({
      ...each,
      width: 2400,
      height: 1600,
    })),
  );
  const made = await asked(page);
  await made.pickFolder();
  await made.submit('Export 24 photos').click();
  const busy = notice(page, 'Exporting…');
  await expect(busy).toContainText(/[2-9]\d* of 24/, { timeout: 20_000 });
  await busy.getByRole('button', { name: 'Stop' }).click();
  await expect(busy).toBeHidden();
  const files = await written(page);
  expect(files.length).toBeGreaterThan(0);
  expect(files.length).toBeLessThan(24);
  for (const file of files) expect(file).toMatchObject({ width: 2400 });
  await expect(notice(page, /files? exported/)).toContainText(
    String(files.length),
  );
});

test('a watermark goes where the picture is pressed, and is there in the file', async ({
  page,
}) => {
  await withFolder(page);
  await page.goto('/');
  await importDrawn(page, grays(40));
  const made = await asked(page);
  const { dialog } = made;
  await made.pickFolder();
  await made.choose('Format', 'PNG');
  await made.choose('Watermark', 'Text');
  await dialog.getByRole('textbox', { name: 'Watermark text' }).fill('■■■■');
  await dialog
    .getByRole('spinbutton', { name: 'Size', exact: true })
    .fill('30');
  await page.keyboard.press('Tab');
  await made.ready();
  const picture = dialog.locator('[data-export-picture]');
  const box = await picture.boundingBox();
  if (!box) throw new Error('no picture');
  await picture.click({
    position: { x: box.width * 0.2, y: box.height * 0.2 },
  });
  await expect(dialog.getByRole('radio', { name: 'Top left' })).toBeChecked();
  await made.ready();
  /** How light the canvas is in its corners. */
  const corners = () =>
    picture.evaluate((canvas: HTMLCanvasElement) => {
      const context = canvas.getContext('2d');
      const most = (x: number, y: number) => {
        const w = Math.round(canvas.width / 4);
        const h = Math.round(canvas.height / 4);
        const { data } = context?.getImageData(
          Math.round(w / 8 + x * (canvas.width - 1.25 * w)),
          Math.round(h / 8 + y * (canvas.height - 1.25 * h)),
          w,
          h,
        ) ?? { data: [] as number[] };
        let light = 0;
        for (let i = 0; i < data.length; i += 4)
          light = Math.max(light, data[i]);
        return light;
      };
      return [most(0, 0), most(1, 1)];
    });
  await expect.poll(async () => (await corners())[0]).toBeGreaterThan(120);
  expect((await corners())[1]).toBeLessThan(60);
  await made.submit('Export 1 photo').click();
  await expect(notice(page, '1 file exported')).toBeVisible();
  const [file] = await written(page);
  expect(file.path).toBe('gray-0.png');
  const spots = Array.from({ length: 30 }, (_, i): [number, number] => [
    0.04 + (i % 10) * 0.03,
    0.06 + Math.floor(i / 10) * 0.06,
  ]);
  const marked = await colorOf(page, file.path, spots);
  expect(Math.max(...marked.map(([red]) => red))).toBeGreaterThan(120);
  const [clear] = await colorOf(page, file.path, [[0.9, 0.9]]);
  expect(clear[0]).toBe(40);
});

test('a PNG in few colors has as many as asked', async ({ page }) => {
  await withFolder(page);
  await page.goto('/');
  await importDrawn(page, [{ name: 'busy.jpg', width: 640, height: 420 }]);
  const made = await asked(page);
  const { dialog } = made;
  await made.pickFolder();
  await made.choose('Format', 'PNG');
  await dialog.getByRole('switch', { name: 'Few colors (PNG-8)' }).click();
  await dialog.getByRole('spinbutton', { name: 'How many colors' }).fill('3');
  await page.keyboard.press('Tab');
  await expect(
    dialog.getByRole('combobox', { name: 'Bits a channel' }),
  ).toHaveCount(0);
  await made.ready();
  await made.submit('Export 1 photo').click();
  await expect(notice(page, '1 file exported')).toBeVisible();
  const [file] = await written(page);
  const spots = Array.from({ length: 400 }, (_, i): [number, number] => [
    ((i % 40) + 0.5) / 40,
    (Math.floor(i / 40) + 0.5) / 10,
  ]);
  const names = new Set(
    (await colorOf(page, file.path, spots)).map((color) => color.join(' ')),
  );
  expect(names.size).toBe(3);
});

test('settings are kept as a preset, called otherwise, deleted and brought back, and there after a reload', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, grays(120));
  let made = await asked(page);
  const { dialog } = made;
  await made.choose('Format', 'WebP');
  await dialog.getByRole('button', { name: 'Keep as a preset…' }).click();
  const name = dialog.getByRole('textbox', { name: 'Preset name' });
  await name.fill('For email');
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('alert')).toContainText('by that name already');
  await name.fill('Small web');
  await page.keyboard.press('Enter');
  await expect(made.preset('Small web')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(made.preset('Small web')).toContainText('WebP');
  await dialog.getByRole('button', { name: 'More for Small web' }).click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await name.fill('블로그');
  await page.keyboard.press('Enter');
  await dialog.getByRole('button', { name: 'More for 블로그' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(made.preset('블로그')).toBeHidden();
  await dialog.getByRole('button', { name: 'Undo' }).click();
  await made.preset('블로그').click();
  await made.ready();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    made.submit('Export 1 photo').click(),
  ]);
  expect(download.suggestedFilename()).toBe('gray-0.webp');

  await page.reload();
  made = await asked(page);
  await expect(made.preset('블로그')).toHaveAttribute('aria-pressed', 'true');
  await expect(made.name).toHaveText('gray-0.webp');
});

test('a work that is closed gives the same file as it does open; from the editor by its Export and by the keys', async ({
  page,
}) => {
  await withFolder(page);
  await page.goto('/');
  await importDrawn(page, grays(120));
  await libraryOf(page).press('gray-0.png').click();
  await expect(page.locator('[data-studio="editor"]')).toBeVisible();
  const edited = await callTool(
    page,
    'add_layer',
    { toolId: 'layer:adjust', values: { exposure: 25, saturation: 30 } },
    'auto',
  );
  expect(edited.isError, edited.text).toBeFalsy();
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('button', { name: 'More settings…' }).click();
  let made = dialogOf(page);
  await made.ready();
  await made.pickFolder();
  await made.submit('Export 1 photo').click();
  await expect(notice(page, '1 file exported')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+Shift+e');
  await expect(made.dialog).toBeVisible();
  await page.keyboard.press('Escape');

  // Kept, then closed: a new visit has it only on the device.
  await expect
    .poll(async () => (await keptOf(page, 'gray-0.png')).length)
    .toBe(1);
  await page.goto('/');
  await page.reload();
  made = await asked(page);
  await made.submit('Export 1 photo').click();
  await expect.poll(() => paths(page)).toEqual(['gray-0-2.jpg', 'gray-0.jpg']);
  const [closed, open] = await page.evaluate(async (folder) => {
    const root = await navigator.storage.getDirectory();
    const at = await root.getDirectoryHandle(folder);
    return Promise.all(
      ['gray-0-2.jpg', 'gray-0.jpg'].map(async (name) => {
        const file = await (await at.getFileHandle(name)).getFile();
        const hash = await crypto.subtle.digest(
          'SHA-256',
          await file.arrayBuffer(),
        );
        return [...new Uint8Array(hash)].join();
      }),
    );
  }, FOLDER);
  expect(closed).toBe(open);
});

test('all in one PDF, and each cut in a grid', async ({ page }) => {
  await withFolder(page);
  await page.goto('/');
  await importDrawn(page, grays(120, 90));
  let made = await asked(page);
  await made.pickFolder();
  await made.choose('Files of a photo', 'Cut in a grid');
  await made.ready();
  await expect(made.preview).toContainText('the first of 3 files');
  await made.submit('Export 2 photos').click();
  await expect(notice(page, '6 files exported')).toBeVisible();
  expect(await paths(page)).toEqual(
    [0, 1].flatMap((i) => [1, 2, 3].map((n) => `gray-${i}-${n}.jpg`)),
  );
  made = await asked(page);
  await made.choose('Files of a photo', 'One file');
  await made.choose('Format', 'One PDF');
  await made.submit('Export 2 photos').click();
  await expect(notice(page, '1 file exported')).toBeVisible();
  expect(
    (await paths(page)).filter((path) => path.endsWith('.pdf')),
  ).toHaveLength(1);
});

test('nothing is cut or pokes out: long names, narrow, dark, Korean', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, [{ ...grays(120)[0], name: `${LONG_NAME}.png` }]);
  const made = await asked(page);
  const { dialog } = made;
  await dialog.getByRole('button', { name: 'Keep as a preset…' }).click();
  await dialog.getByRole('textbox', { name: 'Preset name' }).fill(LONG_NAME);
  await page.keyboard.press('Enter');
  await expect(made.preset(LONG_NAME)).toBeVisible();
  await made.choose('Watermark', 'Text');
  await made.choose('Files of a photo', 'Cut in a grid');
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const width of [1280, 820, 660]) {
      await page.setViewportSize({ width, height: 700 });
      await page.waitForTimeout(100);
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, `the dialog at ${width}, ${scheme}`);
    }
  }
  await page.goto('/ko');
  await page.setViewportSize({ width: 900, height: 700 });
  await page
    .getByRole('list', { name: '최근' })
    .locator('[data-photo-press]')
    .first()
    .focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+Shift+e');
  const korean = page.getByRole('dialog', { name: '내보내기' });
  await expect(
    korean.getByRole('button', { name: '사진 1장 내보내기' }),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'the dialog in Korean');
});

test('the popover does it as last time, says how far it is, and can be told to stop', async ({
  page,
}) => {
  await withFolder(page);
  await page.goto('/');
  await importDrawn(page, grays(120, 90));
  await libraryOf(page).press('gray-0.png').click();
  await expect(page.locator('[data-studio="editor"]')).toBeVisible();
  const open = () =>
    page.getByRole('button', { name: 'Export', exact: true }).click();
  await open();
  const again = page.getByRole('button', { name: 'As last time' });
  await expect(
    page.getByRole('button', { name: 'More settings…' }),
  ).toBeVisible();
  // Nothing went out with settings yet.
  await expect(again).toHaveCount(0);
  await page.getByRole('button', { name: 'More settings…' }).click();
  const made = dialogOf(page);
  await made.ready();
  await made.pickFolder();
  await made.preset('For the web').click();
  await made.submit('Export 1 photo').click();
  await expect(notice(page, '1 file exported')).toBeVisible();
  await open();
  await again.click();
  await expect.poll(() => paths(page)).toEqual(['gray-0-2.jpg', 'gray-0.jpg']);
  const [one, two] = await written(page);
  expect(one.size).toBe(two.size);

  // A file that takes long (its library comes late here): told, and let go.
  let isAsked = false;
  await page.context().route('https://cdn.jsdelivr.net/npm/ag-psd@*/**', () => {
    // Never answered.
    isAsked = true;
  });
  await open();
  const panel = page.locator('[data-slot="popover-content"]');
  await panel.getByRole('radio', { name: /^PSD/ }).click();
  const before = await panel.boundingBox();
  await panel.getByRole('button', { name: 'Save…' }).click();
  await expect(panel.getByRole('status')).toHaveText('Making the file…');
  expect(isAsked).toBe(true);
  expect(await panel.boundingBox()).toEqual(before);
  await panel.getByRole('button', { name: 'Cancel' }).click();
  await expect(panel.getByRole('button', { name: 'Save…' })).toBeEnabled();
  await expect(panel.getByRole('status')).toHaveCount(0);
  await expect(again).toBeVisible();
});
