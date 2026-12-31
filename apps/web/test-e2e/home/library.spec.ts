import type { Page } from '@playwright/test';

import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  photo,
  test,
  ui,
} from '../fixtures';
import { infoOf, libraryOf, withLibrary } from './library';

/*
 * Home's photos (docs/build/items/S-40.md): the rows, finding, ordering and
 * sizing them, picking many and what is done to them.
 */

/** The names on the page, in the order a reader goes through them. */
const names = (page: Page) =>
  page
    .locator('[data-photo-press]')
    .evaluateAll((all) =>
      all.map((each) => (each.getAttribute('aria-label') ?? '').split(',')[0]),
    );

const chosen = (page: Page) => page.locator('[data-picked]');

test('every photo is whole in rows as wide as Home, and only those near the screen are drawn', async ({
  page,
}) => {
  const { list, cells } = await withLibrary(page, 400);
  await expect(page.getByRole('heading', { name: 'Recent 400' })).toBeVisible();
  const boxes = await cells.evaluateAll((all) =>
    all.map((each) => {
      const { left, top, width, height } = each.getBoundingClientRect();
      return { left, top, width, height };
    }),
  );
  expect(boxes.length).toBeLessThan(120);
  const whole = await list.boundingBox();
  if (!whole) throw new Error('no list');
  const rows = Map.groupBy(boxes, ({ top }) => Math.round(top));
  for (const row of [...rows.values()].slice(0, -1)) {
    const right = Math.max(...row.map(({ left, width }) => left + width));
    expect(Math.abs(right - whole.x - whole.width)).toBeLessThan(1);
  }
  // Their own shapes: 560 × 373 is the newest's.
  expect(boxes[0].width / boxes[0].height).toBeCloseTo(560 / 373, 1);
  // The last of them is there once it is scrolled to.
  await page.evaluate(() => {
    const home = document.querySelector('.home-scroll');
    if (home) home.scrollTop = home.scrollHeight;
  });
  await expect(libraryOf(page).press('IMG_0000.jpg')).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('filters, orders and words find photos, and say how many', async ({
  page,
}) => {
  const { cells } = await withLibrary(page, 60);
  await page.getByRole('button', { name: 'Filter' }).click();
  const panel = page.getByRole('dialog', { name: 'Filter' });
  await panel.getByRole('button', { name: '5 stars' }).click();
  await expect(page.getByRole('heading', { name: /10 of 60/ })).toBeVisible();
  await expect(cells).toHaveCount(10);
  await panel.getByRole('button', { name: 'Picks', exact: true }).click();
  await expect(cells).toHaveCount(5);
  await panel.getByRole('button', { name: 'Canon EOS R5 20' }).click();
  // One camera, never the one whose name starts like it.
  await expect(cells).toHaveCount(0);
  await expect(page.getByText('No photo is like that')).toBeVisible();
  await panel.getByRole('button', { name: 'Show all photos' }).click();
  await panel.getByRole('button', { name: 'February 2026' }).click();
  await expect(cells).toHaveCount(28);
  await panel.getByRole('button', { name: 'February 2026' }).click();
  await panel.getByRole('button', { name: /^paris/ }).click();
  await expect(cells).toHaveCount(9);
  await panel.getByRole('button', { name: 'Show all photos' }).click();
  await page.keyboard.press('Escape');

  const find = page.getByRole('searchbox', { name: 'Find photos' });
  await find.fill('img_001');
  await expect(cells).toHaveCount(10);
  await find.press('Escape');
  await expect(find).toHaveValue('');

  await page.getByRole('button', { name: 'Order: Last edited' }).click();
  await page.getByRole('menuitem', { name: 'Name' }).click();
  await expect.poll(async () => (await names(page))[0]).toBe('IMG_0000.jpg');
  await page.getByRole('button', { name: 'Order: Name' }).click();
  await page.getByRole('menuitem', { name: 'Name' }).click();
  await expect.poll(async () => (await names(page))[0]).toBe('IMG_0059.jpg');
  await page.getByRole('menuitem', { name: 'Stars' }).click();
  await expect
    .poll(async () => (await names(page)).slice(0, 2))
    .toEqual(['IMG_0005.jpg', 'IMG_0011.jpg']);
  // By what they take on the device, and how much that is.
  await page.getByRole('button', { name: 'Order: Stars' }).click();
  await page.getByRole('menuitem', { name: 'Space taken' }).click();
  await expect
    .poll(async () => (await names(page)).slice(0, 2))
    .toEqual(['IMG_0050.jpg', 'IMG_0040.jpg']);
  await expect(cells.first()).toContainText(/14\d(\.\d)? KB|15\d(\.\d)? KB/);
  await page.getByRole('button', { name: /^Order: Space/ }).click();
  await page.getByRole('menuitem', { name: 'Stars' }).click();
  // Kept for the next time.
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Order: Stars' }),
  ).toBeVisible();
});

test('another size keeps the photo at the top where it is', async ({
  page,
}) => {
  await withLibrary(page, 400);
  await page.evaluate(() => {
    const home = document.querySelector('.home-scroll');
    if (home) home.scrollTop += 2000;
  });
  const top = () =>
    page.evaluate(() => {
      const all = [...document.querySelectorAll('[data-photo]')];
      const first = all.find(
        (each) => each.getBoundingClientRect().bottom > 60,
      );
      return first?.getAttribute('data-photo') ?? '';
    });
  // Its rows are drawn once it has scrolled, and the first is no longer on it.
  await expect.poll(top).toMatch(/^kept-00(?!399)/);
  const before = await top();
  const slider = page
    .getByRole('group', { name: 'Photo size' })
    .getByRole('slider');
  await slider.focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowRight');
  // The one that was there is in the first row still.
  const row = () =>
    page.evaluate((id) => {
      const box = document
        .querySelector(`[data-photo="${id}"]`)
        ?.getBoundingClientRect();
      return box ? box.top < 60 && box.bottom > 40 : false;
    }, before);
  await expect.poll(row).toBe(true);
  // By its keys too.
  await page.locator('body').press('-');
  await expect.poll(row).toBe(true);
});

test('many are picked by a press, a range and the keys, and flagged together', async ({
  page,
}) => {
  const { press, cell } = await withLibrary(page, 40);
  // Its check picks one; from then on a press picks.
  await cell('kept-00039').hover();
  await page.getByRole('checkbox', { name: 'Select IMG_0039.jpg' }).click();
  await expect(page.getByText('1 selected')).toBeVisible();
  await press('IMG_0036.jpg').click({ modifiers: ['Shift'] });
  await expect(chosen(page)).toHaveCount(4);
  await press('IMG_0037.jpg').click();
  await expect(chosen(page)).toHaveCount(3);
  await page.keyboard.press('Escape');
  await expect(chosen(page)).toHaveCount(0);

  await press('IMG_0038.jpg').focus();
  await page.keyboard.press('ArrowRight');
  await expect(press('IMG_0037.jpg')).toBeFocused();
  await page.keyboard.press('Shift+ArrowRight');
  await expect(chosen(page)).toHaveCount(2);
  await page.keyboard.press('p');
  await page.keyboard.press('5');
  await page.keyboard.press('6');
  for (const name of ['IMG_0037.jpg', 'IMG_0036.jpg']) {
    await expect(press(name)).toHaveAccessibleName(/5 stars, Picked, Red$/);
  }
  await page.keyboard.press('ControlOrMeta+a');
  await expect(page.getByText('40 selected')).toBeVisible();
  await page.keyboard.press('Escape');
  // Alone, the keys act on the photo they are on.
  await press('IMG_0035.jpg').focus();
  await page.keyboard.press('x');
  await expect(press('IMG_0035.jpg')).toHaveAccessibleName(/Rejected/);
  // Said on the device: there after a reload.
  for (const [id, said] of [
    ['kept-00035', { flag: 'reject' }],
    ['kept-00036', { rating: 5, flag: 'pick', label: 'red' }],
    ['kept-00037', { rating: 5, flag: 'pick', label: 'red' }],
  ] as const) {
    await expect.poll(() => infoOf(page, id)).toMatchObject(said);
  }
  await page.reload();
  await expect(press('IMG_0037.jpg')).toHaveAccessibleName(
    /5 stars, Picked, Red$/,
  );
  await expect(press('IMG_0035.jpg')).toHaveAccessibleName(/Rejected/);
});

test('photos taken out come back whole, and go for good once the notice does', async ({
  page,
}) => {
  const { press, cells } = await withLibrary(page, 12);
  const folders = () =>
    page.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const works = await root.getDirectoryHandle('works');
      let count = 0;
      for await (const _ of works.keys()) count += 1;
      return count;
    });
  await press('IMG_0011.jpg').click({ modifiers: ['ControlOrMeta'] });
  await press('IMG_0009.jpg').click({ modifiers: ['Shift'] });
  await page.getByRole('button', { name: 'Remove from Recent' }).click();
  await expect(cells).toHaveCount(9);
  expect(await folders()).toBe(12);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(cells).toHaveCount(12);
  expect((await names(page)).slice(0, 3)).toEqual([
    'IMG_0011.jpg',
    'IMG_0010.jpg',
    'IMG_0009.jpg',
  ]);

  await press('IMG_0008.jpg').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Remove from Recent' }).click();
  await expect(cells).toHaveCount(11);
  await expect(
    page.getByText('Removed IMG_0008.jpg from Recent'),
  ).toBeVisible();
  // The app goes before the notice does: it is gone all the same.
  await page.reload();
  await expect(cells).toHaveCount(11);
  await expect.poll(folders).toBe(11);
});

test('a stack shows as one photo and how many, opens and closes', async ({
  page,
}) => {
  const { press, cells } = await withLibrary(page, 12);
  await press('IMG_0011.jpg').click({ modifiers: ['ControlOrMeta'] });
  await press('IMG_0009.jpg').click({ modifiers: ['Shift'] });
  await page.keyboard.press('ControlOrMeta+g');
  // Taken out of the hand, the bar is back.
  await page.keyboard.press('Escape');
  await expect(cells).toHaveCount(10);
  const badge = page.getByRole('button', { name: 'Open the stack of 3' });
  await badge.click();
  await expect(cells).toHaveCount(12);
  await page.getByRole('button', { name: 'Close the stack of 3' }).click();
  await expect(cells).toHaveCount(10);
  // Filtered, the first of it that is found stands for it.
  const find = page.getByRole('searchbox', { name: 'Find photos' });
  await find.fill('IMG_0010');
  await expect(cells).toHaveCount(1);
  await find.fill('');
  await press('IMG_0011.jpg').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Unstack' }).click();
  await expect(cells).toHaveCount(12);
});

test('a photo is duplicated with its edits, on Home and from the editor', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('beach.png', 300, 200)]);
  const home = ui(page).topBar.getByRole('button', { name: 'Toollyst Photo' });
  await expect(home).toBeVisible();
  const add = await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:adjust',
      values: { exposure: 1 },
      layerId: null,
    },
    'auto',
  );
  expect(add.isError ?? false).toBe(false);
  await home.click();
  const { cells, press } = libraryOf(page);
  await expect(cells).toHaveCount(1);
  await press('beach.png').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Duplicate' }).click();
  // The copy stands beside it, and Home stays.
  await expect(cells).toHaveCount(2);
  await expect(page.getByText('Photo duplicated')).toBeVisible();
  expect((await names(page)).sort()).toEqual(['beach copy.png', 'beach.png']);

  // It asks for the one file both are of: this browser has no way back to it.
  await press('beach copy.png').click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Pick the photo' }).click();
  await (await chooser).setFiles([photo('beach.png', 300, 200)]);
  const stepsOf = async () => {
    const { text } = await callTool(page, 'get_photo', { photoId: null });
    return text;
  };
  await expect.poll(stepsOf).toContain('beach copy.png');
  expect(await stepsOf()).toContain('layer:adjust');
  // From the editor: the copy opens beside the photo.
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('Duplicate the photo');
  await page.keyboard.press('Enter');
  await expect.poll(stepsOf).toContain('beach copy copy.png');
});

test('nothing is cut or spills on Home, narrow and in Korean', async ({
  page,
}) => {
  await withLibrary(page, 60);
  for (const width of [1280, 1024, 700]) {
    await page.setViewportSize({ width, height: 800 });
    // Its rows follow the window a frame later.
    await page.waitForTimeout(100);
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, `Home at ${width}`);
  }
  await page.goto('/ko');
  await expect(ui(page).recent.locator('[data-photo]').first()).toBeAttached();
  for (const width of [1280, 700]) {
    await page.setViewportSize({ width, height: 800 });
    // Its rows follow the window a frame later.
    await page.waitForTimeout(100);
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, `Home in Korean at ${width}`);
  }
});
