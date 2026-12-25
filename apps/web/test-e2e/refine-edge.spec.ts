import type { Page } from '@playwright/test';

import { areaStage, onScreen, take, title, undoOn } from './area-draw';
import { call } from './engine/agent';
import { expect, test, ui } from './fixtures';
import {
  at100,
  DISC,
  edgeSlider,
  edgeValue,
  HAIR,
  hairy,
  lookAs,
  offFrom,
  paint,
  refineIt,
  selectDisc,
  setEdge,
  shot,
  viewOf,
  viewThere,
} from './refined';
import {
  useSelection as changeSelection,
  edgeOf,
  edgeThere,
  maskOf,
  selectArea,
} from './selection';

/*
 * The edge of what is selected, refined by hand (docs/build/items/S-22.md):
 * the two values beside its size whatever it was selected by, the tool with
 * its views and its brush. What each value does is the engine's own tests'.
 */

const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');
const [W, H] = HAIR;

/** The steps the photo can be taken back by. */
async function undone(page: Page, times: number) {
  for (let i = 0; i < times; i++) await undo(page);
}

/** What is selected, as an agent reads it. */
const area = async (page: Page) =>
  (
    (await call(page, 'get_photo', { photoId: null, detail: null })) as {
      area?: Record<string, unknown>;
    }
  ).area;

test.describe('the two values beside its size', () => {
  test('soften and move what was drawn, found or an agent selected, no tool in hand; pushed, they are still its own', async ({
    page,
  }) => {
    await hairy(page);
    await selectDisc(page);
    await edgeThere(page);
    const before = await maskOf(page);
    await expect(title(page)).toContainText('Selection');

    // Typed: 4 px softer, one undo each.
    await expect(edgeValue(page, 'Soften edge')).toHaveValue('0');
    await setEdge(page, 'Soften edge', 4);
    const softened = await maskOf(page);
    expect(softened?.between).toBeGreaterThan((before?.between ?? 0) * 4);
    expect(softened?.box).toEqual(before?.box);
    await setEdge(page, 'Move edge', -6);
    const moved = await maskOf(page);
    const [x, y, w, h] = before?.box ?? [];
    for (const [i, at] of (moved?.box ?? []).entries()) {
      expect(Math.abs(at - [x + 6, y + 6, w - 12, h - 12][i])).toBeLessThan(2);
    }

    // Pushed a pixel, both are there, and are changed alone.
    await take(page, 'm');
    await page.keyboard.press('ArrowRight');
    await expect(edgeValue(page, 'Soften edge')).toHaveValue('4');
    await expect(edgeValue(page, 'Move edge')).toHaveValue('-6');
    await setEdge(page, 'Move edge', 0);
    const back = await maskOf(page);
    expect(back?.box).toEqual([x + 1, y, w, h]);
    expect(back?.between).toBe(softened?.between);

    // Inverted, + still takes more in.
    await changeSelection(page, { action: 'invert' });
    const all = await maskOf(page);
    await setEdge(page, 'Move edge', 10);
    const wider = await maskOf(page);
    expect(wider?.none).toBeLessThan(all?.none ?? 0);
    await undone(page, 6);
    expect((await maskOf(page))?.digest).toBe(before?.digest);
  });

  test('a drag is one undo, says the pixels it is, and the line follows it before its mask is there', async ({
    page,
  }) => {
    await hairy(page);
    await selectArea(page, {
      kind: 'color',
      xy: [DISC.x / W, DISC.y / H],
      tolerance: 12,
    });
    await edgeThere(page);
    const slider = edgeSlider(page, 'Soften edge');
    const track = await slider.boundingBox();
    if (!track) throw new Error('no slider');
    const y = track.y + track.height / 2;
    await page.mouse.move(track.x + 6, y);
    await page.mouse.down();
    const said = new Set<string>();
    for (let i = 1; i <= 20; i++) {
      await page.mouse.move(track.x + 6 + i, y);
      said.add(await edgeValue(page, 'Soften edge').inputValue());
    }
    // Near 0 a pixel of the hand is less than one of the photo's.
    expect(said.size).toBeGreaterThan(5);
    await expect(edgeOf(page)).toHaveAttribute('data-selection-edge', 'there');
    await page.mouse.up();
    const value = Number(await edgeValue(page, 'Soften edge').inputValue());
    expect(value).toBeGreaterThan(0);
    expect(await area(page)).toMatchObject({
      feather: expect.closeTo((100 * value) / H, 3),
    });
    await undo(page);
    await expect(edgeValue(page, 'Soften edge')).toHaveValue('0');
    await expect(undoOn(page)).toHaveAccessibleName(/Undo/);
  });
});

test.describe('the views', () => {
  test('show the photo with the mask over it, to two levels, fitted and at 100%', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await hairy(page);
    await selectDisc(page);
    await changeSelection(page, { action: 'feather', amount: 1 });
    await edgeThere(page);
    await refineIt(page);
    // Down again: the photo as it is, no line round anything.
    for (const zoom of ['fit', '100%'] as const) {
      if (zoom === '100%') await at100(page);
      await changeSelection(page, { action: 'deselect' });
      await expect(edgeOf(page)).toHaveAttribute('data-selection-edge', 'none');
      const plain = await shot(page);
      await undo(page);
      for (const as of ['cover', 'mask', 'white', 'black'] as const) {
        await lookAs(page, as);
        await page.mouse.move(2, 2);
        const off = await offFrom(page, plain, await shot(page), as);
        expect(off, `${as}, ${zoom}: ${JSON.stringify(off)}`).toMatchObject({
          over: 0,
        });
      }
    }
  });

  test('are of the whole mask once it is there, with nothing changed of the edge', async ({
    page,
  }) => {
    await hairy(page);
    await selectDisc(page);
    await edgeThere(page);
    await refineIt(page);
    await lookAs(page, 'white');
    // Another is selected, and the tool taken once its edge is at hand: the
    // view it had last is there at once.
    await page.keyboard.press('Escape');
    await expect(viewOf(page)).toHaveCount(0);
    await selectDisc(page, 12);
    await edgeThere(page);
    await page.waitForTimeout(500);
    await refineIt(page);
    await expect(viewOf(page)).toHaveAttribute('data-refined-view', 'there');
    await expect(viewOf(page)).not.toHaveAttribute('data-live', /.*/);
  });

  test('F goes to the next, P shows the edge before refining while held; the document knows nothing of them', async ({
    page,
  }) => {
    await hairy(page);
    await selectDisc(page);
    await edgeThere(page);
    await refineIt(page);
    const before = await call(page, 'get_photo', {
      photoId: null,
      detail: 'layers',
    });
    const last = await undoOn(page).getAttribute('aria-label');
    for (const look of ['cover', 'mask', 'white', 'black', 'line'] as const) {
      await page.keyboard.press('f');
      await viewThere(page, look);
      const lined = look === 'line' || look === 'cover';
      if (lined) await expect(edgeOf(page)).toBeVisible();
      else await expect(edgeOf(page)).toBeHidden();
    }
    for (let i = 0; i < 20; i++) await page.keyboard.press('f');
    expect(
      await call(page, 'get_photo', { photoId: null, detail: 'layers' }),
    ).toEqual(before);
    expect(await undoOn(page).getAttribute('aria-label')).toBe(last);

    await lookAs(page, 'mask');
    const at = await onScreen(page, HAIR, [DISC.x, DISC.y - DISC.body - 20]);
    const lit = async () => {
      const png = await page.screenshot({
        clip: {
          x: Math.floor(at[0]),
          y: Math.floor(at[1]),
          width: 1,
          height: 1,
        },
      });
      return page.evaluate(async (png) => {
        const bitmap = await createImageBitmap(
          await (await fetch(`data:image/png;base64,${png}`)).blob(),
        );
        const context = new OffscreenCanvas(1, 1).getContext('2d');
        context?.drawImage(bitmap, 0, 0);
        return context?.getImageData(0, 0, 1, 1).data[0];
      }, png.toString('base64'));
    };
    await expect.poll(lit).toBe(0);
    await setEdge(page, 'Move edge', 40);
    await expect.poll(lit).toBe(255);
    await areaStage(page).focus();
    await page.keyboard.down('p');
    await expect.poll(lit).toBe(0);
    await page.keyboard.up('p');
    await expect.poll(lit).toBe(255);

    // Put down, it is the photo and its line; taken again, the view there was.
    await page.keyboard.press('Escape');
    await viewThere(page, 'line');
    await edgeThere(page);
    await refineIt(page);
    await viewThere(page, 'mask');
  });

  test('on black with nothing selected the photo is not covered, and it says to select first', async ({
    page,
  }) => {
    await hairy(page);
    await selectDisc(page);
    await edgeThere(page);
    await refineIt(page);
    await lookAs(page, 'black');
    await page.keyboard.press('ControlOrMeta+d');
    await expect(viewOf(page)).toHaveCount(0);
    const first = ui(page).column.locator('[data-select-first]');
    await expect(first).toContainText('Select something first');
    await expect(edgeValue(page, 'Radius')).toBeDisabled();
    await undo(page);
    await expect(first).toHaveCount(0);
    await viewThere(page, 'black');
    await page.keyboard.press('ControlOrMeta+d');
    await first.getByRole('button', { name: 'Draw it' }).click();
    await expect(title(page)).toContainText('Rectangle');
  });

  test('a value that leaves nothing keeps the selection, its strokes and values, and dragged back it is there', async ({
    page,
  }) => {
    await hairy(page);
    await selectDisc(page);
    await edgeThere(page);
    const before = await maskOf(page);
    await refineIt(page);
    await setEdge(page, 'Move edge', -400);
    expect((await maskOf(page))?.all).toBe(0);
    await page.keyboard.press('Escape');
    await expect(ui(page).column.locator('[data-area-size]')).toContainText(
      'leaves nothing selected',
    );
    await setEdge(page, 'Move edge', 0);
    expect((await maskOf(page))?.digest).toBe(before?.digest);
  });
});

test.describe('the brush', () => {
  test('shows where it went while it still goes, and none of it is an edit yet', async ({
    page,
  }) => {
    await hairy(page);
    await selectDisc(page);
    await edgeThere(page);
    const before = await maskOf(page);
    await refineIt(page);
    await setEdge(page, 'Brush size', 60);
    await lookAs(page, 'mask');
    await ui(page).column.locator('[data-brush="add"]').click();
    /** How bright the screen is there. */
    const lit = async (at: [number, number]) => {
      const [x, y] = await onScreen(page, HAIR, at);
      const clip = { x: Math.round(x), y: Math.round(y), width: 1, height: 1 };
      const png = (await page.screenshot({ clip })).toString('base64');
      return page.evaluate(async (png) => {
        const bitmap = await createImageBitmap(
          await (await fetch(`data:image/png;base64,${png}`)).blob(),
        );
        const context = new OffscreenCanvas(1, 1).getContext('2d');
        context?.drawImage(bitmap, 0, 0);
        return context?.getImageData(0, 0, 1, 1).data[0];
      }, png);
    };
    // Its ring is a hair's width round its end: read behind it.
    await paint(
      page,
      HAIR,
      [
        [80, 60],
        [260, 60],
      ],
      { hold: true },
    );
    await expect.poll(() => lit([200, 60])).toBe(255);
    expect(await lit([420, 60])).toBe(0);
    for (const x of [320, 400, 480]) {
      await page.mouse.move(...(await onScreen(page, HAIR, [x, 60])), {
        steps: 5,
      });
      await expect.poll(() => lit([x - 60, 60])).toBe(255);
    }
    await expect(viewOf(page)).toHaveAttribute('data-live', '');
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await viewThere(page, 'mask');
    expect(await lit([200, 60])).toBe(0);
    expect((await maskOf(page))?.digest).toBe(before?.digest);
  });

  test('finds the hair again where it goes, adds and takes as painted, ⌥ the other way; each stroke one undo', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await hairy(page);
    await selectDisc(page, -4);
    await edgeThere(page);
    const before = await maskOf(page);
    await refineIt(page);
    await setEdge(page, 'Brush size', 90);

    // Over the top of it, hair and all; the rest of its edge is as it was.
    const row = (y: number) =>
      Array.from({ length: 300 }, (_, i): [number, number] => [450 + i, y]);
    const inHair = row(DISC.y - DISC.body - 12);
    // A pixel or two in: an edge that is partly selected.
    const below = row(DISC.y + DISC.body - 4);
    const bare = (await maskOf(page, below))?.values;
    await paint(page, HAIR, [
      [440, 250],
      [520, 195],
      [600, 178],
      [680, 195],
      [760, 250],
    ]);
    await edgeThere(page);
    const found = await maskOf(page, inHair);
    const lit = (found?.values ?? []).filter((value) => value > 100).length;
    expect(lit).toBeGreaterThan(20);
    expect(lit).toBeLessThan(260);
    expect(await maskOf(page, below).then((mask) => mask?.values)).toEqual(
      bare,
    );

    // Added to and taken from, whole in the middle.
    await ui(page).column.locator('[data-brush="add"]').click();
    await paint(page, HAIR, [
      [100, 100],
      [200, 100],
    ]);
    expect((await maskOf(page, [[150, 100]]))?.values).toEqual([255]);
    await page.keyboard.down('Alt');
    await paint(page, HAIR, [
      [150, 100],
      [152, 100],
    ]);
    await page.keyboard.up('Alt');
    expect((await maskOf(page, [[150, 100]]))?.values).toEqual([0]);
    await ui(page).column.locator('[data-brush="take"]').click();
    await paint(page, HAIR, [
      [560, 420],
      [640, 420],
    ]);
    expect((await maskOf(page, [[600, 420]]))?.values).toEqual([0]);

    // What was painted stays when a value changes.
    await setEdge(page, 'Radius', 8);
    expect((await maskOf(page, [[600, 420]]))?.values).toEqual([0]);
    await undone(page, 4);
    expect((await maskOf(page, inHair))?.digest).toBe(found?.digest);
    // ⌥ with the edge found again: put back as it was at first.
    await ui(page).column.locator('[data-brush="find"]').click();
    await setEdge(page, 'Brush size', 200);
    await areaStage(page).focus();
    await page.keyboard.down('Alt');
    await paint(page, HAIR, [
      [400, 250],
      [520, 190],
      [600, 178],
      [680, 190],
      [800, 250],
    ]);
    await page.keyboard.up('Alt');
    expect((await maskOf(page))?.digest).toBe(before?.digest);
    await undone(page, 2);
    expect((await maskOf(page))?.digest).toBe(before?.digest);
  });

  test('Clear refining puts the first edge back, one undo', async ({
    page,
  }) => {
    await hairy(page);
    await selectDisc(page);
    const before = await maskOf(page);
    await edgeThere(page);
    await refineIt(page);
    // Taken in hand, nothing of it changed.
    expect((await maskOf(page))?.digest).toBe(before?.digest);
    await ui(page)
      .column.getByRole('button', { name: 'Auto', exact: true })
      .click();
    await expect(edgeValue(page, 'Radius')).toHaveValue('4');
    const refined = await maskOf(page);
    expect(refined?.digest).not.toBe(before?.digest);
    await ui(page)
      .column.getByRole('button', { name: 'Clear refining' })
      .click();
    expect((await maskOf(page))?.digest).toBe(before?.digest);
    await undo(page);
    expect((await maskOf(page))?.digest).toBe(refined?.digest);
  });
});
