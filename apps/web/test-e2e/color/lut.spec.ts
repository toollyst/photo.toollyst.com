import type { Page } from '@playwright/test';
import { call, colorsAt, near, newCanvas, paste } from '../engine/agent';
import { valuesOf } from '../engine/develop';
import {
  cubeFile,
  dragFiles,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  layoutChanges,
  measureLayout,
  notBusy,
  settle,
  stubCutoutModel,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { openAdd, steps, toolIds } from '../screens/add-sheet';
import { boxAt, onPhoto, openGroup, put } from '../screens/column';
import { documentOf, FIELDS, fields } from './color';
import { dragSlider, fill, open, undoOnce } from './develop';
import { shownAt } from './histogram';
import {
  addFolder,
  addLuts,
  cellColor,
  cellOf,
  cubeOf,
  dropMade,
  folderOf,
  gridOf,
  longTasks,
  lookedAt,
  lutFile,
  noNotice,
  openLuts,
  over,
  painted,
  type Rgb,
  strengthOf,
  tinted,
  undoButton,
  watchTasks,
} from './lut';

/*
 * LUTs (docs/build/items/S-13.md, "완료 기준"): the photo's own in its
 * panel, the grid they are picked from by what they do to the photo, the
 * ones the person keeps, and the profiles picked the same way.
 */

const WARM = lutFile('Warm', tinted([1.5, 1, 0.5]), { size: 33 });
const COLD = lutFile('Cold', tinted([0.4, 1, 1.6]), { size: 33 });
const { pink, skin } = FIELDS;
/** What `tinted` makes of a color, 0–255. */
const as = (mix: (color: Rgb) => Rgb, [r, g, b]: readonly number[]) =>
  mix([r / 255, g / 255, b / 255]).map((value) =>
    Math.round(Math.min(1, Math.max(0, value)) * 255),
  );

const lutOn = async (page: Page) => {
  const values = await valuesOf(page, 'layer:lut');
  return (values?.lut as { name?: string } | undefined)?.name ?? null;
};
const count = async (page: Page, tool: string) =>
  (await toolIds(page)).filter((id) => id === tool).length;
const done = (page: Page) =>
  ui(page).column.getByRole('button', { name: 'Done', exact: true }).click();

/** The photo, and two LUTs kept, their grid open. */
async function withTwo(page: Page) {
  await page.goto('/');
  await open(page, fields());
  const grid = await openLuts(page);
  await addLuts(page, [WARM, COLD]);
  await expect(cellOf(page, 'Cold')).toBeVisible();
  return grid;
}

test.describe('the photo’s own LUT', () => {
  test('its group is folded between Color and Effects, one LUT changed by the next at the same strength, each act one undo', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await open(page, fields());
    const panel = ui(page).column.getByRole('region', {
      name: 'Light and color',
    });
    const heads = panel.locator('h3 > button');
    await expect(heads).toHaveText([
      'Light',
      'Color',
      'LUT',
      'Effects',
      'Levels',
      'Curves',
      'Color mixer',
      'Point color',
      'Color grading',
      'Sharpness',
      'Noise',
      'Shake',
      'Lens',
      'Perspective',
      'Calibration',
    ]);
    await expect(heads.nth(2)).toHaveAttribute('aria-expanded', 'false');

    await openLuts(page);
    await addLuts(page, [WARM, COLD]);
    await cellOf(page, 'Warm').click();
    await expect.poll(() => lutOn(page)).toBe('Warm');
    expect(await toolIds(page)).toEqual(['layer:lut']);
    // The step's name is the file's.
    await strengthOf(page).fill('65');
    await expect
      .poll(async () => (await valuesOf(page, 'layer:lut'))?.opacity)
      .toBe(65);
    await cellOf(page, 'Cold').click();
    await expect.poll(() => lutOn(page)).toBe('Cold');
    expect(await count(page, 'layer:lut')).toBe(1);
    expect((await valuesOf(page, 'layer:lut'))?.opacity).toBe(65);
    await done(page);

    // Back at the values, with the focus on what opened the grid.
    const group = await openGroup(page, 'LUT');
    await expect(group.locator('[data-opens="luts"]')).toBeFocused();
    await expect(group.locator('[data-opens="luts"]')).toHaveText(/Cold/);
    await dragSlider(page, 'Strength', 0.3);
    await expect
      .poll(async () => (await valuesOf(page, 'layer:lut'))?.opacity)
      .toBeLessThan(40);
    await undoOnce(page);
    await expect
      .poll(async () => (await valuesOf(page, 'layer:lut'))?.opacity)
      .toBe(65);

    await group.getByRole('button', { name: 'Take the LUT off' }).click();
    await expect.poll(() => toolIds(page)).toEqual([]);
    await expect(ui(page).layerRows).toHaveCount(1);
    await undoOnce(page);
    await expect.poll(() => lutOn(page)).toBe('Cold');

    await group.getByRole('button', { name: 'Reset lut settings' }).click();
    await expect.poll(() => toolIds(page)).toEqual([]);
    await undoOnce(page);
    await fill(page, 'Exposure', 20);
    await expect.poll(() => count(page, 'layer:adjust')).toBe(1);
    await panel.getByRole('button', { name: 'Reset values' }).click();
    await expect.poll(() => toolIds(page)).toEqual([]);
    await undoOnce(page);
    await expect
      .poll(() => toolIds(page))
      .toEqual(['layer:adjust', 'layer:lut']);
  });

  test('a .cube dropped goes on the photo itself, whatever is selected, and the next takes its place', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await open(page, fields());
    await put(page, 'layer:shape', {
      shape: 'rect',
      fill: '#ffffff',
      ...boxAt(0.4, 0.15, 0.2),
    });
    await dragFiles(ui(page).stage, [WARM], 'drop', { opens: 0 });
    await expect.poll(() => count(page, 'layer:lut')).toBe(1);
    const [first] = await steps(page);
    expect(first.toolId).toBe('layer:lut');
    await expect
      .poll(async () =>
        near(
          (await colorsAt(page, [skin.at]))[0],
          as(tinted([1.5, 1, 0.5]), skin.color),
        ),
      )
      .toBe(true);
    // The white of the shape over it is white.
    expect((await colorsAt(page, [[0.5, 0.25]]))[0]).toEqual([255, 255, 255]);
    await dragFiles(ui(page).stage, [COLD], 'drop', { opens: 0 });
    await expect
      .poll(async () => (await steps(page))[0].values?.lut)
      .toMatchObject({ name: 'Cold' });
    expect(await count(page, 'layer:lut')).toBe(1);
    // Several put none on: they go among the ones kept, those two with them,
    // and the grid opens to pick from.
    await dragFiles(
      ui(page).stage,
      [
        lutFile('Green', tinted([0.6, 1.2, 0.6])),
        lutFile('Pink', tinted([1.2, 0.6, 1.1])),
      ],
      'drop',
      { opens: 0 },
    );
    await expect(gridOf(page)).toBeVisible();
    await expect(cellOf(page, 'Cold')).toHaveAttribute('aria-selected', 'true');
    for (const name of ['Warm', 'Green', 'Pink']) {
      await expect(cellOf(page, name)).toBeAttached();
    }
    expect(await lutOn(page)).toBe('Cold');
  });

  test('on a poster it colors all that shows, on top, the one there changed', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await newCanvas(page, 300, 200);
    await call(page, 'add_layer', {
      photoId: null,
      toolId: 'layer:shape',
      values: { shape: 'rect', fill: '#c82878', ...boxAt(0.1, 0.1, 0.8) },
      layerId: null,
    });
    // Its panel says why, and has one way.
    await call(page, 'select', { photoId: null, id: 'source', same: null });
    const group = await openGroup(page, 'LUT');
    await expect(group).toContainText('There is no photo under the layers');
    await expect(group.getByRole('button', { name: 'Pick a LUT' })).toHaveCount(
      0,
    );
    await expect(
      group.getByRole('button', { name: 'Put a LUT on top' }),
    ).toBeVisible();
    await paste(page, [WARM]);
    await expect
      .poll(async () => (await steps(page)).at(-1)?.toolId)
      .toBe('layer:lut');
    const wanted = as(tinted([1.5, 1, 0.5]), [200, 40, 120]);
    await expect
      .poll(async () => near((await colorsAt(page, [[0.5, 0.5]]))[0], wanted))
      .toBe(true);
    await paste(page, [COLD]);
    await expect
      .poll(async () =>
        near(
          (await colorsAt(page, [[0.5, 0.5]]))[0],
          as(tinted([0.4, 1, 1.6]), [200, 40, 120]),
        ),
      )
      .toBe(true);
    expect(await count(page, 'layer:lut')).toBe(1);
  });
});

test.describe('the grid', () => {
  test('each cell is the photo with that LUT, as the file will have it, the photo on the stage where it was', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await open(page, fields());
    const before = await ui(page).stage.boundingBox();
    await openLuts(page);
    await addLuts(page, [
      WARM,
      COLD,
      lutFile('Invert', (c) => c.map((v) => 1 - v) as unknown as Rgb, {
        size: 2,
      }),
    ]);
    expect(await ui(page).stage.boundingBox()).toEqual(before);
    for (const name of ['Warm', 'Cold', 'Invert']) {
      const cell = await painted(page, name);
      const shown = [
        await cellColor(cell, [0.5, 0.25]),
        await cellColor(cell, [0.5, 0.75]),
      ];
      await cell.click();
      await expect.poll(() => lutOn(page)).toBe(name);
      const made = await colorsAt(page, [pink.at, skin.at]);
      for (const [i, color] of shown.entries()) {
        expect(
          near(color, made[i], 4),
          `${name}: ${color} and ${made[i]}`,
        ).toBe(true);
      }
    }
    expect(await ui(page).stage.boundingBox()).toEqual(before);
  });

  test('is found by its name or its folders, and a star puts it first, nothing moving under the hand', async ({
    page,
  }, info) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await open(page, fields());
    await openLuts(page);
    const cube = (seed: number) =>
      cubeOf(tinted([seed % 2, 1, (seed % 3) / 2]));
    await addFolder(
      page,
      folderOf(info.outputPath('V-Log'), {
        'Film/Kodak.cube': cube(1),
        'Film/Fuji.cube': cube(2),
        'Print/Kodak.cube': cube(3),
        'Loose.cube': cube(4),
      }),
    );
    const { column } = ui(page);
    for (const name of [/^V-Log \/ Film/, /^V-Log \/ Print/, /^V-Log 1$/]) {
      await expect(column.getByRole('button', { name })).toBeAttached();
    }
    const search = column.getByRole('searchbox');
    await search.fill('film kod');
    await expect(gridOf(page).locator('[data-look-item]')).toHaveCount(1);
    await search.fill('nothing like it');
    await expect(column.getByRole('status')).toHaveText(
      'Nothing by that name.',
    );
    // Escape empties it, then closes the grid.
    await search.press('Escape');
    await expect(search).toHaveValue('');
    const cell = await painted(page, 'Fuji');
    const at = await cell.boundingBox();
    await cell.getByRole('button', { name: 'Star' }).click();
    await expect(
      column.getByRole('button', { name: /^Starred/ }),
    ).toBeAttached();
    const [, second] = await gridOf(page)
      .getByRole('gridcell', { name: 'Fuji', exact: true })
      .all();
    expect((await second.boundingBox())?.y).toBeCloseTo(at?.y ?? 0, 0);
    await search.press('Escape');
    await expect(gridOf(page)).toHaveCount(0);
  });

  test('the mouse or the arrows on a cell show it on the photo, and off it the photo is as it was: no edit, no blank', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await open(page, fields());
    await openLuts(page);
    const all = Array.from({ length: 20 }, (_, i) =>
      lutFile(`Look ${i + 10}`, tinted([(i % 4) / 2, 1, (i % 5) / 3]), {
        size: 5,
      }),
    );
    await addLuts(page, all);
    await painted(page, 'Look 10');
    const before = await documentOf(page);
    const { pixels } = { pixels: await shownAt(page, [pink.at]) };
    // Every frame while it is looked over: what stands on the stage is whole.
    await page.evaluate(() => {
      const probe = new OffscreenCanvas(1, 1).getContext('2d', {
        willReadFrequently: true,
      });
      const seen = { keys: new Set<string>(), blank: 0 };
      Object.assign(window, { __looks: seen });
      const look = () => {
        const shown = document.querySelector<HTMLElement>(
          '[data-look][data-shown]',
        );
        const canvas = shown?.querySelector('canvas');
        if (canvas && probe) {
          seen.keys.add(shown?.dataset.look ?? '');
          probe.clearRect(0, 0, 1, 1);
          probe.drawImage(canvas, 0, 0, 1, 1);
          if (probe.getImageData(0, 0, 1, 1).data[3] < 255) seen.blank += 1;
        }
        requestAnimationFrame(look);
      };
      look();
    });
    await over(page, cellOf(page, 'Look 10'));
    await expect.poll(() => lookedAt(page)).not.toBeNull();
    await expect
      .poll(async () => near((await shownAt(page, [pink.at]))[0], pixels[0], 3))
      .toBe(false);
    for (let i = 11; i < 30; i++) {
      const cell = cellOf(page, `Look ${i}`);
      await cell.scrollIntoViewIfNeeded();
      await over(page, cell);
      await expect.poll(() => lookedAt(page)).not.toBeNull();
      // Long enough for some to be drawn, none waited for.
      await page.waitForTimeout(60);
    }
    // Scrolled under a mouse that stands still: the same one shows.
    await expect.poll(() => lookedAt(page)).toMatch(/^lut:/);
    await page.waitForTimeout(300);
    const still = await lookedAt(page);
    await page.mouse.wheel(0, -400);
    await page.waitForTimeout(500);
    expect(await lookedAt(page)).toBe(still);

    const off = await onPhoto(page, 0.5, 0.5);
    await page.mouse.move(off.x, off.y, { steps: 4 });
    await expect.poll(() => lookedAt(page)).toBeNull();
    expect(near((await shownAt(page, [pink.at]))[0], pixels[0], 1)).toBe(true);
    const seen = await page.evaluate(() => {
      const { keys, blank } = (
        window as unknown as { __looks: { keys: Set<string>; blank: number } }
      ).__looks;
      return { keys: keys.size, blank };
    });
    expect(seen.blank).toBe(0);
    expect(seen.keys).toBeGreaterThan(3);
    expect(await documentOf(page)).toBe(before);
    await expect(undoButton(page)).toBeDisabled();

    // The same by the keys; Enter puts it on.
    await cellOf(page, 'Look 12').focus();
    await page.keyboard.press('ArrowRight');
    await expect(cellOf(page, 'Look 13')).toBeFocused();
    await expect.poll(() => lookedAt(page)).toMatch(/^lut:/);
    expect(await documentOf(page)).toBe(before);
    await page.keyboard.press('Enter');
    await expect.poll(() => lutOn(page)).toBe('Look 13');
    await undoOnce(page);
    await expect.poll(() => toolIds(page)).toEqual([]);
    await expect(undoButton(page)).toBeDisabled();
  });

  test('by the keys alone: opened on the one the photo has, its star, out of it, and closed', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await withTwo(page);
    await cellOf(page, 'Cold').click();
    await expect.poll(() => lutOn(page)).toBe('Cold');
    await done(page);
    const group = await openGroup(page, 'LUT');
    await group.locator('[data-opens="luts"]').press('Enter');
    const cell = gridOf(page).locator('[aria-selected="true"]:focus');
    await expect(cell).toHaveAccessibleName('Cold');
    await page.keyboard.press('F2');
    await expect(cell.or(page.locator(':focus'))).toHaveAccessibleName('Star');
    await page.keyboard.press('Space');
    await expect(page.locator(':focus')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // Out of the star, the grid still there; then the grid.
    await page.keyboard.press('Escape');
    await expect(page.locator(':focus')).toHaveAccessibleName('Cold');
    await page.keyboard.press('Escape');
    await expect(gridOf(page)).toHaveCount(0);
    await expect(group.locator('[data-opens="luts"]')).toBeFocused();
  });

  test('for a LUT laid over the photo it is that layer’s alone, and the photo pressed closes it', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await withTwo(page);
    await cellOf(page, 'Warm').click();
    await expect.poll(() => lutOn(page)).toBe('Warm');
    await done(page);
    // The photo has one of its own: the sheet lays another over it.
    let sheet = await openAdd(page);
    await sheet.getByRole('tab', { name: 'Adjustments' }).click();
    await sheet.getByRole('button', { name: 'LUT', exact: true }).click();
    await expect(sheet).toBeHidden();
    await expect(gridOf(page)).toBeVisible();
    // No layer before one is picked.
    expect(await count(page, 'layer:lut')).toBe(1);
    await cellOf(page, 'Cold').click();
    await expect.poll(() => count(page, 'layer:lut')).toBe(2);
    await cellOf(page, 'No LUT').scrollIntoViewIfNeeded();
    await cellOf(page, 'Warm').click();
    await expect
      .poll(async () =>
        (await steps(page)).map(
          ({ values }) => (values?.lut as { name: string } | undefined)?.name,
        ),
      )
      .toEqual(['Warm', 'Warm']);
    await done(page);
    const own = ui(page).column.locator('[data-lut]');
    await expect(own).toHaveCount(1);
    await expect(strengthOf(page)).toHaveCount(1);
    await expect(
      ui(page).column.getByRole('spinbutton', { name: 'Opacity' }),
    ).toHaveCount(0);
    await own.locator('[data-opens="luts"]').click();
    await expect(gridOf(page)).toBeVisible();
    const at = await onPhoto(page, 0.5, 0.5);
    await page.mouse.click(at.x, at.y);
    await expect(gridOf(page)).toHaveCount(0);
    expect(await count(page, 'layer:lut')).toBe(2);
    sheet = await openAdd(page);
    await page.keyboard.press('Escape');
  });
});

test.describe('the LUTs kept', () => {
  test('files, a folder with folders in it, a drop and a paste go in; one that is broken alone stays out, and says why', async ({
    page,
  }, info) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await open(page, fields());
    await openLuts(page);
    const { column } = ui(page);
    await addLuts(
      page,
      [WARM, cubeFile('broken.cube', 'LUT_3D_SIZE 2\n0 0 zero\n'), COLD],
      { heard: true },
    );
    await expect(page.getByText('2 LUTs added, 1 not read')).toBeVisible();
    await expect(page.getByText(/^broken\.cube: /)).toBeVisible();
    const film = (seed: number) => cubeOf(tinted([seed, 1, 1]));
    // Two folders of one name, one file name in both.
    for (const [root, seed] of [
      ['one', 0.2],
      ['two', 1.4],
    ] as const) {
      await addFolder(
        page,
        folderOf(info.outputPath(root, 'LUTs'), {
          'Film/Same.cube': film(seed),
          'Film/Only.cube': film(seed + 0.1),
        }),
      );
      await expect(
        column.getByRole('button', {
          name: root === 'one' ? 'LUTs / Film 2' : 'LUTs / Film (2) 2',
        }),
      ).toBeAttached();
    }
    await dragFiles(
      gridOf(page),
      [
        lutFile('Dropped', tinted([1, 0.2, 1])),
        lutFile('Beside', tinted([1, 0.4, 1])),
      ],
      'drop',
      { opens: 0 },
    );
    await expect(
      column.getByRole('button', { name: 'Added one by one 4' }),
    ).toBeAttached();
    // One pasted goes on the photo, and among them.
    await paste(page, [lutFile('Pasted', tinted([1, 1, 0.1]))]);
    await expect.poll(() => lutOn(page)).toBe('Pasted');
    await expect(
      column.getByRole('button', { name: 'Added one by one 5' }),
    ).toBeAttached();
  });

  test('Home keeps what is dropped on it and says how many, once; a folder taken off comes back with its stars', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await page.waitForFunction(() => '__photoE2E' in window);
    await paste(page, [WARM, COLD]);
    await expect(page.getByText('2 LUTs added', { exact: true })).toHaveCount(
      1,
    );
    await open(page, fields());
    await openLuts(page);
    await painted(page, 'Cold');
    await cellOf(page, 'Cold').getByRole('button', { name: 'Star' }).click();
    const { column } = ui(page);
    const head = column.getByRole('button', { name: /^Added one by one/ });
    await expect(
      column.getByRole('button', { name: /^Starred/ }),
    ).toBeAttached();
    await head.scrollIntoViewIfNeeded();
    await head.locator('..').getByRole('button', { name: 'More' }).click();
    await page
      .getByRole('menuitem', { name: 'Take all of these off the list' })
      .click();
    await expect(gridOf(page).locator('[data-look-item]')).toHaveCount(1);
    const notice = page.locator('[data-slot="toast"]', {
      hasText: '2 LUTs were taken off the list',
    });
    await notice.getByRole('button', { name: 'Undo' }).click();
    await expect(
      column.getByRole('button', { name: /^Starred 1/ }),
    ).toBeAttached();
    await expect(cellOf(page, 'Warm')).toBeAttached();
  });

  test('stay after the page is loaded again, picked from without looking for their files', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await withTwo(page);
    await page.goto('/');
    await open(page, fields('again.png'));
    await openLuts(page);
    await cellOf(page, 'Cold').click();
    await expect.poll(() => lutOn(page)).toBe('Cold');
    const [color] = await colorsAt(page, [skin.at]);
    expect(near(color, as(tinted([0.4, 1, 1.6]), skin.color))).toBe(true);
  });
});

test('many LUTs, a large one among them, are read, scrolled, looked over and put on with the window free', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await open(page, fields());
  await openLuts(page);
  await watchTasks(page);
  await dropMade(page, { small: 60, large: 1, side: 128 });
  // Making them is the test's own.
  await longTasks(page);
  // Waited for without a look at the page or its document meanwhile, whose
  // work would be told as the window's.
  await page.getByText('61 LUTs added').waitFor({ timeout: 40_000 });
  await noNotice(page);
  const grid = await gridOf(page).boundingBox();
  if (!grid) throw new Error('not laid out');
  await page.mouse.move(grid.x + 60, 600);
  for (let i = 0; i < 20; i++) {
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(40);
  }
  for (let i = 0; i < 12; i++) {
    await page.mouse.move(grid.x + 60 + (i % 2) * 140, 420 + (i % 6) * 50);
    await page.waitForTimeout(60);
  }
  await ui(page).column.getByRole('searchbox').fill('Large');
  await cellOf(page, 'Large 0').click();
  await page.locator('[data-look-item][aria-selected="true"]').waitFor();
  // The photo drawn with its own table, and its work kept.
  await page.waitForTimeout(2000);
  expect(await longTasks(page)).toEqual([]);
  expect(await lutOn(page)).toBe('Large 0');
});

test.describe('the profiles', () => {
  test('are picked from the same grid, looked at first and one undo, with a LUT on too', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await open(page, fields());
    await paste(page, [WARM]);
    await expect.poll(() => count(page, 'layer:lut')).toBe(1);
    const light = await openGroup(page, 'Light');
    await light.getByRole('button', { name: /^Profile/ }).click();
    const grid = gridOf(page, /^Profiles$/);
    const cells = grid.getByRole('gridcell');
    await expect(cells).toHaveCount(6);
    await expect(grid.locator('[aria-selected="true"]')).toBeFocused();
    await expect(cells.locator('img')).toHaveCount(6);
    const before = await documentOf(page);
    await over(page, grid.getByRole('gridcell', { name: 'Monochrome' }));
    await expect.poll(() => lookedAt(page)).toMatch(/^profile:/);
    expect(await documentOf(page)).toBe(before);
    const at = await onPhoto(page, 0.5, 0.5);
    await page.mouse.move(at.x, at.y);
    await expect.poll(() => lookedAt(page)).toBeNull();
    await grid.getByRole('gridcell', { name: 'Monochrome' }).click();
    await grid.getByRole('gridcell', { name: 'Vivid' }).click();
    await expect
      .poll(async () => (await valuesOf(page, 'layer:adjust'))?.profile)
      .toBe('vivid');
    expect(await toolIds(page)).toEqual(['layer:adjust', 'layer:lut']);
    await undoOnce(page);
    await expect.poll(() => toolIds(page)).toEqual(['layer:lut']);
  });

  test('under a cut-out the stage waits for the press: the model runs for that alone', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await stubCutoutModel(page);
    await page.goto('/');
    await open(page, fields());
    await fill(page, 'Exposure', 20);
    await expect.poll(() => count(page, 'layer:adjust')).toBe(1);
    await call(page, 'add_layer', {
      photoId: null,
      toolId: 'layer:cutout',
      values: null,
      layerId: null,
    });
    await notBusy(page, {
      timeout: 20_000,
    });
    await call(page, 'select', { photoId: null, id: 'source', same: null });
    const light = await openGroup(page, 'Light');
    await light.getByRole('button', { name: /^Profile/ }).click();
    const grid = gridOf(page, /^Profiles$/);
    await expect(ui(page).column.locator('[data-pressed-alone]')).toContainText(
      'It shows once pressed',
    );
    for (const cell of await grid.getByRole('gridcell').all()) {
      await over(page, cell);
      await page.waitForTimeout(80);
      expect(await lookedAt(page)).toBeNull();
    }
    await grid.getByRole('gridcell', { name: 'Vivid' }).click();
    await expect
      .poll(async () => (await valuesOf(page, 'layer:adjust'))?.profile)
      .toBe('vivid');
    expect(await lookedAt(page)).toBeNull();
  });
});

for (const [language, path] of [
  ['English', '/'],
  ['Korean', '/ko'],
] as const) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`${language}, ${scheme}: nothing is cut, wraps or pokes out, at 280 px and at 480`, async ({
      page,
    }) => {
      test.setTimeout(60_000);
      await page.emulateMedia({ colorScheme: scheme });
      const korean = path === '/ko';
      const long = LONG_NAME.replace('.png', '');
      for (const width of [280, 480]) {
        await page.goto(path);
        await page.evaluate((width) => {
          localStorage.setItem('toollyst:column', JSON.stringify({ width }));
        }, width);
        await page.goto(path);
        await open(page, fields(LONG_NAME));
        expect((await ui(page).column.boundingBox())?.width).toBe(width);
        const group = await openGroup(page, 'LUT');
        await expectNoCutText(page, `${width}, the group`);
        await group.locator('[data-opens="luts"]').click();
        await expect(gridOf(page)).toBeVisible();
        if (width === 280) {
          await addLuts(page, [lutFile(long, tinted([1, 0.5, 1])), COLD]);
        }
        await painted(page, long);
        await settle(page);
        for (const where of ['the grid', 'one on']) {
          await expectNoHorizontalOverflow(page);
          await expectNoCutText(page, `${width}, ${where}`);
          expect(await wrappedLabels(page), `${width}, ${where}`).toEqual([]);
          if (where === 'the grid') await cellOf(page, long).click();
          await expect.poll(() => lutOn(page)).toBe(long);
        }
        await ui(page)
          .column.getByRole('button', { name: korean ? '완료' : 'Done' })
          .click();
        await expectNoHorizontalOverflow(page);
        await expectNoCutText(page, `${width}, with one on`);
        await undoOnce(page);
        await expect.poll(() => count(page, 'layer:lut')).toBe(0);
      }
    });
  }
}

test('nothing in the grid moves for the mouse, or for the one put on', async ({
  page,
}) => {
  await withTwo(page);
  await painted(page, 'Cold');
  await page.mouse.move(300, 300);
  await settle(page);
  const before = await measureLayout(page, '[role="gridcell"], [role="row"]');
  await over(page, cellOf(page, 'Warm'));
  await settle(page);
  expect(
    layoutChanges(
      before,
      await measureLayout(page, '[role="gridcell"], [role="row"]'),
    ),
  ).toEqual([]);
  await cellOf(page, 'Warm').click();
  await expect.poll(() => lutOn(page)).toBe('Warm');
  expect(
    layoutChanges(
      before,
      await measureLayout(page, '[role="gridcell"], [role="row"]'),
    ),
  ).toEqual([]);
});
