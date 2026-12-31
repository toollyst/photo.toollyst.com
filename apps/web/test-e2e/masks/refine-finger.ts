import type { Page } from '@playwright/test';
import { call, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { areaStage, blank, photoBox, type XY } from '../selection/area-draw';
import { hand, pick } from '../selection/area-finger';
import {
  useSelection as changeSelection,
  edgeThere,
  maskOf,
  selectArea,
} from '../selection/selection';
import { expectViewsTrue, photoAlone, viewThere } from './refined';

/*
 * What is selected refined, sent out and transformed by a finger, for the
 * tablet's and the phone's tests (docs/build/items/S-22.md).
 */

/** As the finger's own helper has it. */
const SIZE: XY = [600, 400];
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 640;

const selectedByAgent = () =>
  test.beforeEach(async ({ page }) => {
    await start(page);
    await blank(page, ...SIZE);
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
      timeout: 15_000,
    });
    await selectArea(page, { kind: 'rect', xy: [0.25, 0.25, 0.5, 0.5] });
    await edgeThere(page);
    await settle(page);
  });

export function refinedByFinger() {
  selectedByAgent();

  test('a finger paints, looks another way, sets a value and sends it out', async ({
    page,
  }) => {
    const finger = await hand(page);
    const { drag, on } = finger;
    const { editor, column } = ui(page);
    const place = await photoBox(page);
    await pick(page, finger, 'Rectangle');
    if (isPhone(page)) await pick(page, finger, 'Refine selection');
    else await on(column.getByRole('button', { name: 'Refine', exact: true }));
    await expect(areaStage(page)).toBeVisible();
    // Taken, the photo is where it was, and nothing covers it.
    expect(await photoBox(page)).toEqual(place);
    await expectNoHorizontalOverflow(page);
    // All a stroke may do, and the way to the values, with nothing slid.
    const tiles = editor.locator('[data-bar] [data-brush]');
    if (isPhone(page)) {
      await expect(tiles).toHaveCount(4);
      const done = editor.getByRole('button', { name: 'Done', exact: true });
      const options = editor.getByRole('button', { name: 'Options' });
      const left = (await options.boundingBox())?.x ?? 0;
      for (const tile of await tiles.all()) {
        const { x, width } = (await tile.boundingBox()) ?? { x: 1e9, width: 0 };
        expect(x + width).toBeLessThanOrEqual(left);
      }
      expect(left + 44).toBeLessThanOrEqual((await done.boundingBox())?.x ?? 0);
    }

    // The brush that takes away, painted across a corner.
    await on(editor.locator('[data-brush="take"]').first());
    await drag([
      [130, 110],
      [170, 110],
    ]);
    const mask = await maskOf(page, [
      [151, 110],
      [300, 200],
    ]);
    expect(mask?.values).toEqual([0, 255]);
    // And the one that puts the first edge back, over it.
    await on(editor.locator('[data-brush="back"]').first());
    await drag([
      [130, 110],
      [170, 110],
    ]);
    const back = await maskOf(page, [
      [151, 110],
      [148, 110],
    ]);
    expect(back?.values).toEqual([255, 0]);

    // Another view: a phone's row goes by one, a tablet has them all.
    if (isPhone(page)) {
      await on(editor.getByRole('button', { name: 'View: Its line' }));
    } else await on(column.locator('[data-look="cover"]'));
    await viewThere(page, 'cover');

    // The rest: under it on a phone, in a sheet.
    if (isPhone(page)) {
      await on(editor.getByRole('button', { name: 'Options' }));
      await expect(column).toBeVisible();
      await settle(page);
    }
    await expectNoCutText(page);
    await expectNoHorizontalOverflow(page);
    await expectFingerSized({
      views: column.locator('[data-look]'),
      brushes: column.locator('[data-brush]'),
      before: column.locator('[data-before]'),
      auto: column.getByRole('button', { name: 'Auto', exact: true }),
      sends: column.locator('[data-send]'),
      clear: column.getByRole('button', { name: 'Clear refining' }),
    });
    const soft = column.getByRole('spinbutton', { name: 'Soften edge' });
    await soft.fill('5');
    await soft.blur();
    const softened = await maskOf(page);
    expect(softened?.between).toBeGreaterThan(1000);
    await on(column.locator('[data-send="layer"]'));
    await expect(
      page.getByText('Made a layer of what is selected').first(),
    ).toBeVisible();
    await expect(areaStage(page)).toHaveCount(0);
    expect((await maskOf(page))?.digest).toBe(softened?.digest);
    const { layers } = (await call(page, 'get_photo', {
      photoId: null,
      detail: null,
    })) as { layers: unknown[] };
    expect(layers).toHaveLength(1);
    await settle(page);
    expect(await photoBox(page)).toEqual(place);
  });

  test('a finger moves and sizes its box, and turns it by a number', async ({
    page,
  }) => {
    const finger = await hand(page);
    const { drag, on } = finger;
    const { editor, column } = ui(page);
    await pick(page, finger, 'Rectangle');
    if (isPhone(page)) await pick(page, finger, 'Transform selection');
    else {
      await on(column.getByRole('button', { name: 'Transform selection' }));
    }
    const box = page.locator('[data-transform-area]');
    await expect(box).toBeVisible();
    await settle(page);
    await drag([
      [300, 200],
      [340, 220],
    ]);
    const moved = (await maskOf(page))?.box ?? [];
    for (const [i, to] of [190, 120, 300, 200].entries()) {
      expect(Math.abs(moved[i] - to), `${moved}`).toBeLessThanOrEqual(3);
    }
    await drag([
      [moved[0] + moved[2], moved[1] + moved[3]],
      [moved[0] + moved[2] - 60, moved[1] + moved[3] - 40],
    ]);
    const sized = (await maskOf(page))?.box ?? [];
    expect(Math.abs(sized[2] - 240)).toBeLessThanOrEqual(6);
    expect(Math.abs(sized[3] - 160)).toBeLessThanOrEqual(6);
    const angle = editor
      .getByRole('textbox', { name: 'Angle' })
      .filter({ visible: true })
      .first();
    await angle.fill('90');
    await angle.press('Enter');
    await angle.blur();
    const turned = (await maskOf(page))?.box ?? [];
    expect(Math.abs(turned[2] - sized[3])).toBeLessThanOrEqual(2);
    expect(Math.abs(turned[3] - sized[2])).toBeLessThanOrEqual(2);
    await expectNoCutText(page);
    await expectNoHorizontalOverflow(page);
    // Down: the photo and the line round what is selected.
    if (isPhone(page)) {
      await on(editor.getByRole('button', { name: 'Done', exact: true }));
    } else await page.keyboard.press('Escape');
    await expect(box).toHaveCount(0);
  });
}

/** Its views, on a screen as the file has it. */
export function viewsTrueByFinger() {
  selectedByAgent();

  test('each view is the photo with the mask over it, to two levels and to the photo’s edges', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await changeSelection(page, { action: 'feather', amount: 2 });
    await edgeThere(page);
    // Before the tool: with nothing selected a phone's asks for that first.
    const plain = await photoAlone(page);
    const finger = await hand(page);
    await pick(page, finger, 'Rectangle');
    if (isPhone(page)) await pick(page, finger, 'Refine selection');
    else {
      await finger.on(
        ui(page).column.getByRole('button', { name: 'Refine', exact: true }),
      );
    }
    await expect(areaStage(page)).toBeVisible();
    await settle(page);
    const { editor, column } = ui(page);
    await expectViewsTrue(
      page,
      plain,
      async (as) => {
        // A phone's row goes on by one, a tablet has them all.
        await finger.on(
          isPhone(page)
            ? editor.getByRole('button', { name: /^View: / })
            : column.locator(`[data-look="${as}"]`),
        );
        await viewThere(page, as);
      },
      'fitted',
    );
  });
}
