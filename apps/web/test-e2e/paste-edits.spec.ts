import type { Page } from '@playwright/test';
import { keepModels, standInLibRaw } from './engine/agent';
import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  test,
} from './fixtures';
import { keptFinders, standInFoundModels } from './found-models';
import { type Drawn, importDrawn, libraryOf } from './library';

/*
 * One photo's edits put on many (docs/build/items/S-43.md): copied on Home
 * or in the editor, seen on a few before they are pasted, taken back whole.
 */

// The files imported are found again when a work opens.
test.use({ diskProfile: true });

/** Photos all of one gray, each by its number. */
const grays = (...levels: number[]): Drawn[] =>
  levels.map((level, i) => ({
    name: `gray-${i}.png`,
    width: 640,
    height: 420,
    color: `rgb(${level} ${level} ${level})`,
  }));

/** How bright the middle of a photo's picture on Home is, 0–255. */
const seenOnHome = (page: Page, name: string) =>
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

const dialogOf = (page: Page) => {
  const dialog = page.getByRole('dialog', { name: 'Paste edits' });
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

/** The first of the photos, edited in the editor, then Home again. */
async function editFirst(page: Page, values: Record<string, unknown>) {
  await libraryOf(page).press('gray-0.png').click();
  await expect(page.locator('[data-studio="editor"]')).toBeVisible();
  const made = await callTool(
    page,
    'add_layer',
    { toolId: 'layer:adjust', values },
    'auto',
  );
  expect(made.isError).toBeFalsy();
  await page.goBack();
  await expect(libraryOf(page).press('gray-0.png')).toBeVisible();
}

const notice = (page: Page, title: string | RegExp) =>
  page.locator('[data-slot="toast"]').filter({ hasText: title });

test('copied on Home, seen on the others, pasted, and one Undo takes it all back', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, grays(120, 120, 60, 180, 90));
  const { press } = libraryOf(page);
  await editFirst(page, { exposure: 30 });

  await press('gray-0.png').focus();
  await page.keyboard.press('ControlOrMeta+Shift+c');
  await expect(notice(page, 'Edits copied: gray-0.png')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+Shift+v');
  const { dialog, looks, seen, ready, paste } = dialogOf(page);
  await expect(looks).toHaveCount(4);
  await ready();
  // The order Home has them in: the last brought in first.
  const names = await looks.evaluateAll((all) =>
    all.map((each) => each.getAttribute('title')),
  );
  const at = (name: string) => names.indexOf(name);
  const shown = await seen(at('gray-1.png'));
  expect(shown).toBeGreaterThan(130);
  // Held, it is as it was.
  await looks.nth(at('gray-1.png')).hover();
  await page.mouse.down();
  await expect(looks.nth(at('gray-1.png'))).toContainText('Before');
  await expect.poll(() => seen(at('gray-1.png'))).toBeLessThan(123);
  await page.mouse.up();
  await expect.poll(() => seen(at('gray-1.png'))).toBe(shown);

  await paste(4).click();
  await expect(dialog).toBeHidden();
  const done = notice(page, 'Edits pasted on 4 photos');
  await expect(done).toBeVisible();
  // Home shows them as they were shown.
  await expect
    .poll(() => seenOnHome(page, 'gray-1.png'), { timeout: 20_000 })
    .toBeGreaterThan(shown - 4);
  expect(await seenOnHome(page, 'gray-1.png')).toBeLessThan(shown + 4);
  await done.getByRole('button', { name: 'Undo' }).click();
  await expect(notice(page, '4 photos are as they were')).toBeVisible();
  await expect
    .poll(() => seenOnHome(page, 'gray-1.png'), { timeout: 20_000 })
    .toBeLessThan(123);
  // The one copied from is as it was edited all along.
  expect(await seenOnHome(page, 'gray-0.png')).toBeGreaterThan(shown - 4);
});

/** Home with the first photo's edits copied and the others picked, the dialog open. */
async function asked(
  page: Page,
  photos: Drawn[],
  values: Record<string, unknown>,
) {
  await page.goto('/');
  await importDrawn(page, photos);
  await editFirst(page, values);
  await libraryOf(page).press('gray-0.png').focus();
  await page.keyboard.press('ControlOrMeta+Shift+c');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+Shift+v');
  const made = dialogOf(page);
  await made.ready();
  return made;
}

test('only the parts chosen go, as far as said, and what is shown follows', async ({
  page,
}) => {
  const { dialog, seen, ready, paste } = await asked(page, grays(120, 120), {
    exposure: 30,
    saturation: 40,
  });
  // Only what there is in them.
  await expect(dialog.getByRole('checkbox')).toHaveCount(2);
  const amount = dialog.getByRole('spinbutton', { name: 'Amount' });
  const full = await seen(0);
  await amount.fill('200');
  await page.keyboard.press('Tab');
  await expect.poll(() => seen(0)).toBeGreaterThan(full + 10);
  const twice = await seen(0);
  await amount.fill('0');
  await page.keyboard.press('Tab');
  await expect.poll(() => seen(0)).toBe(120);
  await expect(paste(1)).toBeDisabled();
  await amount.fill('200');
  await page.keyboard.press('Tab');
  await expect.poll(() => seen(0)).toBe(twice);
  await dialog.getByRole('checkbox', { name: 'Light' }).click();
  await expect.poll(() => seen(0)).toBe(120);
  await ready();
  await paste(1).click();
  await expect(notice(page, 'Edits pasted on 1 photo')).toBeVisible();
  await libraryOf(page)
    .press('gray-1.png')
    .click({ modifiers: ['Shift'] });
  const done = await callTool(page, 'list_recent', {}, 'auto');
  expect(done.isError).toBeFalsy();
  await page.keyboard.press('Escape');
  await libraryOf(page).press('gray-1.png').click();
  await expect(page.locator('[data-studio="editor"]')).toBeVisible();
  const read = await callTool(page, 'get_photo', { detail: 'layers' }, 'auto');
  expect(read.text).toContain('"saturation":80');
  expect(read.text).not.toContain('"exposure":60');
});

test('with the same brightness asked for, photos of any exposure come out as bright', async ({
  page,
}) => {
  const { dialog, looks, light } = await asked(
    page,
    grays(120, 50, 80, 110, 150, 190),
    { exposure: 10 },
  );
  await expect(looks).toHaveCount(5);
  const apart = async () => {
    const now = await Promise.all([0, 1, 2, 3, 4].map(light));
    return Math.max(...now) - Math.min(...now);
  };
  expect(await apart()).toBeGreaterThan(1);
  await dialog
    .getByRole('switch', { name: 'Same brightness in each photo' })
    .click();
  await expect.poll(apart, { timeout: 20_000 }).toBeLessThan(0.1);
});

test('kept as a preset, it is there after a reload; called otherwise, deleted and brought back', async ({
  page,
}) => {
  const { dialog } = await asked(page, grays(120, 90), { exposure: 30 });
  await dialog.getByRole('button', { name: 'Keep as a preset…' }).click();
  const name = dialog.getByRole('textbox', { name: 'Preset name' });
  await name.fill('Bright');
  await page.keyboard.press('Enter');
  await expect(name).toBeHidden();
  const row = (called: string) =>
    dialog.getByRole('button', { name: called, exact: true });
  await expect(row('Bright')).toBeVisible();
  // Its own small picture, on the photo at hand.
  await expect(row('Bright').locator('canvas')).toBeVisible();
  await dialog.getByRole('button', { name: 'Keep as a preset…' }).click();
  await name.fill('bright');
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('alert')).toHaveText(
    'There is a preset by that name already.',
  );
  await page.keyboard.press('Escape');
  await expect(name).toBeHidden();
  await expect(dialog).toBeVisible();

  await page.reload();
  await libraryOf(page).press('gray-1.png').focus();
  await page.keyboard.press('ControlOrMeta+Shift+v');
  // Nothing was copied since: it is the one put on.
  await expect(row('Bright')).toHaveAttribute('aria-pressed', 'true');
  const { seen, ready, paste } = dialogOf(page);
  await ready();
  expect(await seen(0)).toBeGreaterThan(95);
  await dialog.getByRole('button', { name: 'More for Bright' }).click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await name.fill('밝게');
  await page.keyboard.press('Enter');
  await expect(row('밝게')).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: 'More for 밝게' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(row('밝게')).toBeHidden();
  await expect(dialog.getByRole('status')).toHaveText('밝게 is deleted');
  await dialog.getByRole('button', { name: 'Undo' }).click();
  await expect(row('밝게')).toBeVisible();
  await ready();
  await paste(1).click();
  await expect(notice(page, 'Edits pasted on 1 photo')).toBeVisible();
});

test('stopped, those done stay; Undo takes those back', async ({ page }) => {
  const { dialog, paste } = await asked(
    page,
    grays(120, ...Array.from({ length: 24 }, (_, i) => 60 + i * 5)),
    { exposure: 30 },
  );
  await dialog
    .getByRole('switch', { name: 'Same brightness in each photo' })
    .click();
  await expect(paste(24)).toBeEnabled({ timeout: 20_000 });
  await paste(24).click();
  const busy = notice(page, 'Pasting edits…');
  await expect(busy).toContainText('of 24');
  await expect(busy).toContainText(/[1-9]\d* of 24/);
  await busy.getByRole('button', { name: 'Stop' }).click();
  const done = notice(page, /^Edits pasted on \d+ photos?/);
  await expect(done).toBeVisible();
  const count = Number((await done.textContent())?.match(/on (\d+)/)?.[1]);
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThan(24);
  await done.getByRole('button', { name: 'Undo' }).click();
  await expect(
    notice(page, /(photo is as it was|photos are as they were)/),
  ).toContainText(String(count));
});

test('with nothing copied and no presets it says how to begin', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, grays(120));
  await libraryOf(page).press('gray-0.png').focus();
  await page.keyboard.press('ControlOrMeta+Shift+c');
  await expect(notice(page, 'There are no edits to copy')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+Shift+v');
  const { dialog, paste } = dialogOf(page);
  await expect(dialog).toContainText('Nothing to paste yet.');
  await expect(paste(1)).toBeDisabled();
});

test('in the editor: from its ⋯ onto the others, and all open photos changed together', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, grays(120, 90, 60));
  const { press } = libraryOf(page);
  await press('gray-0.png').focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.locator('[data-studio="editor"]')).toBeVisible();
  const strip = page.getByRole('navigation', { name: 'Open photos' });
  await strip.getByRole('button', { name: 'gray-0.png', exact: true }).click();
  const column = page.getByRole('complementary', { name: 'Properties' });
  await column.getByRole('spinbutton', { name: 'Exposure' }).fill('20');
  await page.keyboard.press('Tab');
  await column.getByRole('button', { name: 'More' }).click();
  await page
    .getByRole('menuitem', { name: 'Paste its edits on the others…' })
    .click();
  const { dialog, looks, ready, paste } = dialogOf(page);
  await expect(looks).toHaveCount(2);
  await ready();
  await paste(2).click();
  await expect(notice(page, 'Edits pasted on 2 photos')).toBeVisible();
  await expect(dialog).toBeHidden();
  const exposure = async (name: string) => {
    await strip.getByRole('button', { name, exact: true }).click();
    const field = column.getByRole('spinbutton', { name: 'Exposure' });
    await expect(field).toBeVisible();
    return Number(await field.inputValue());
  };
  const first = await exposure('gray-0.png');
  expect(await exposure('gray-1.png')).toBe(first);

  const together = strip.getByRole('button', {
    name: 'Change all open photos together',
  });
  await together.click();
  await expect(together).toHaveAttribute('aria-pressed', 'true');
  const said = page.locator('[data-together]');
  await expect(said).toContainText('Changes go to all 3 photos');
  const field = column.getByRole('spinbutton', { name: 'Contrast' });
  await field.fill('33');
  await page.keyboard.press('Tab');
  await strip.getByRole('button', { name: 'gray-2.png', exact: true }).click();
  await expect(field).toHaveValue('33');
  // The other way round, and one Undo for all.
  await field.fill('-12');
  await page.keyboard.press('Tab');
  await strip.getByRole('button', { name: 'gray-0.png', exact: true }).click();
  await expect(field).toHaveValue('-12');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(field).toHaveValue('33');
  await strip.getByRole('button', { name: 'gray-1.png', exact: true }).click();
  await expect(field).toHaveValue('33');
  // The strip away, it is said still, and ended there.
  await strip.getByRole('button', { name: 'Hide the open photos' }).click();
  await expect(strip).toBeHidden();
  await expect(said).toBeVisible();
  await said.getByRole('button', { name: 'Stop' }).click();
  await expect(said).toBeHidden();
  await field.fill('5');
  await page.keyboard.press('Tab');
  await page.getByRole('button', { name: /^Open photos, / }).click();
  await strip.getByRole('button', { name: 'gray-2.png', exact: true }).click();
  await expect(field).toHaveValue('33');
});

test('what stays with the photo is said before and after', async ({ page }) => {
  await page.goto('/');
  await importDrawn(page, grays(120, 90));
  await libraryOf(page).press('gray-0.png').click();
  await expect(page.locator('[data-studio="editor"]')).toBeVisible();
  for (const [name, args] of [
    ['add_layer', { toolId: 'layer:adjust', values: { contrast: 30 } }],
    ['add_layer', { toolId: 'layer:face' }],
  ] as const) {
    const made = await callTool(page, name, args, 'auto');
    expect(made.isError, made.text).toBeFalsy();
  }
  await page.keyboard.press('ControlOrMeta+Shift+c');
  await page.goBack();
  await libraryOf(page).press('gray-1.png').focus();
  await page.keyboard.press('ControlOrMeta+Shift+v');
  const { dialog, ready, paste } = dialogOf(page);
  await ready();
  const stays = 'What was done to faces stays with the copied photo.';
  await expect(dialog.getByRole('checkbox')).toHaveCount(1);
  await expect(dialog).toContainText(stays);
  await paste(1).click();
  await expect(notice(page, 'Edits pasted on 1 photo')).toContainText(stays);
});

/** What the device keeps of a photo's layers, by its name. */
const keptOf = (page: Page, name: string) =>
  page.evaluate(async (name) => {
    const root = await navigator.storage.getDirectory();
    const works = await root.getDirectoryHandle('works');
    const read = async (folder: FileSystemDirectoryHandle, file: string) => {
      const handle = await folder.getFileHandle(file);
      return JSON.parse(await (await handle.getFile()).text());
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

/** The colors of the picture of the photo at `index`, at places 0–1. */
const colorsOf = (page: Page, index: number, places: [number, number][]) =>
  page
    .locator('[data-paste-look]')
    .nth(index)
    .locator('canvas')
    .evaluate(
      (canvas: HTMLCanvasElement, places) =>
        places.map(([x, y]) => [
          ...(canvas
            .getContext('2d')
            ?.getImageData(canvas.width * x, canvas.height * y, 1, 1).data ??
            []),
        ]),
      places,
    );

test('what is on the subject and what is blurred by depth are found anew in each photo, with nothing pressed', async ({
  page,
}) => {
  const { runs } = await standInFoundModels(page);
  await page.goto('/');
  await keepModels(page, keptFinders(['cutout', 'depth']));
  await page.reload();
  const [one, two, three] = grays(120, 120, 120);
  await importDrawn(page, [
    { ...one, red: 0.1 },
    { ...two, red: 0.4 },
    { ...three, red: 0.7 },
  ]);
  await libraryOf(page).press('gray-0.png').click();
  await expect(page.locator('[data-studio="editor"]')).toBeVisible();
  for (const [name, args] of [
    ['select_area', { kind: 'subject', how: 'replace' }],
    ['selection', { action: 'adjust' }],
  ] as const) {
    const made = await callTool(page, name, args, 'auto');
    expect(made.isError, made.text).toBeFalsy();
  }
  const read = await callTool(page, 'get_photo', {}, 'auto');
  const local = (read.data.layers as { stepId: string }[]).at(-1);
  await callTool(
    page,
    'set_values',
    { stepId: local?.stepId, values: { exposure: 40 } },
    'auto',
  );
  await page.keyboard.press('ControlOrMeta+Shift+c');
  await page.goBack();
  await libraryOf(page).press('gray-0.png').focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+Shift+v');
  const { dialog, looks, ready, paste } = dialogOf(page);
  await expect(dialog.getByRole('checkbox')).toHaveCount(1);
  await expect(
    dialog.getByRole('checkbox', { name: 'Local adjustments' }),
  ).toBeChecked();
  await ready();
  const names = await looks.evaluateAll((all) =>
    all.map((each) => each.getAttribute('title')),
  );
  for (const [name, red] of [
    ['gray-1.png', 0.5],
    ['gray-2.png', 0.8],
  ] as const) {
    const [on, off, where] = await colorsOf(page, names.indexOf(name), [
      [red, 0.5],
      [0.05, 0.1],
      // Where the first photo's was.
      [0.2, 0.5],
    ]);
    expect(on[0], name).toBeGreaterThan(190);
    expect(off[0], name).toBe(120);
    expect(where[0], name).toBe(120);
  }
  const found = runs.subject;
  await paste(2).click();
  await expect(notice(page, 'Edits pasted on 2 photos')).toBeVisible();

  // A blur by depth, in focus where each photo's own is.
  await page.getByRole('button', { name: 'Deselect' }).click();
  await libraryOf(page).press('gray-0.png').click();
  await expect(page.locator('[data-studio="editor"]')).toBeVisible();
  const blur = await callTool(
    page,
    'add_layer',
    { toolId: 'layer:blur', values: { method: 'depth', focalDepth: 12 } },
    'auto',
  );
  expect(blur.isError, blur.text).toBeFalsy();
  await page.keyboard.press('ControlOrMeta+Shift+c');
  await page.goBack();
  await libraryOf(page).press('gray-1.png').focus();
  await page.keyboard.press('ControlOrMeta+Shift+v');
  await ready();
  await paste(1).click();
  await expect(notice(page, 'Edits pasted on 1 photo')).toBeVisible();
  const steps = await keptOf(page, 'gray-1.png');
  const kept = steps.find(({ toolId }) => toolId === 'layer:blur')?.values;
  expect(kept?.method).toBe('depth');
  // Not the first photo's, nor where every one starts.
  expect(kept?.focalDepth).not.toBe(12);
  expect(kept?.focalDepth).toBeDefined();
  expect(found).toBeGreaterThan(0);
});

test('light set on a JPEG goes on a RAW that was never opened, on its camera data', async ({
  page,
}) => {
  await standInLibRaw(
    page,
    64,
    42,
    Array.from({ length: 64 * 42 * 3 }, () => 12_000),
  );
  const [one, two] = grays(120, 90);
  const { dialog, looks, paste } = await asked(
    page,
    [one, { ...two, name: 'IMG_1.dng' }],
    { exposure: 30, temperature: 20 },
  );
  await expect(looks).toHaveCount(1);
  await expect(dialog).not.toContainText('Couldn’t be read');
  await paste(1).click();
  await expect(notice(page, 'Edits pasted on 1 photo')).toBeVisible();
  const steps = await keptOf(page, 'IMG_1.dng');
  const raw = steps.find(({ toolId }) => toolId === 'layer:raw')?.values;
  expect(raw?.exposure).toBe(1.5);
  expect(Number(raw?.temperature)).toBeGreaterThan(0);
  const adjust = steps.find(({ toolId }) => toolId === 'layer:adjust')?.values;
  expect(adjust?.exposure ?? 0).toBe(0);
});

test('nothing is cut or pokes out: names as long as they come, narrow, dark, Korean', async ({
  page,
}) => {
  const { dialog } = await asked(
    page,
    [...grays(120), { ...grays(90)[0], name: `${LONG_NAME}.png` }],
    { exposure: 30, saturation: 20 },
  );
  await dialog.getByRole('button', { name: 'Keep as a preset…' }).click();
  await dialog.getByRole('textbox', { name: 'Preset name' }).fill(LONG_NAME);
  await page.keyboard.press('Enter');
  await expect(
    dialog.getByRole('button', { name: LONG_NAME, exact: true }),
  ).toBeVisible();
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
    .getByRole('button', { name: /^gray-0/ })
    .focus();
  await page.keyboard.press('ControlOrMeta+Shift+v');
  const korean = page.getByRole('dialog', { name: '편집 붙여넣기' });
  await expect(korean).toBeVisible();
  await expect(korean.getByText('붙여넣을 것')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'the dialog in Korean');
});
