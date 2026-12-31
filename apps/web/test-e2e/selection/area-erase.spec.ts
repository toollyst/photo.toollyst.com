import type { Page } from '@playwright/test';
import {
  addLayer,
  call,
  keepModels,
  modelsKept,
  openImage,
  start,
} from '../engine/agent';
import { standInDownloads } from '../files/found-downloads';
import { keptFinders, standInFoundModels } from '../files/found-models';
import { expect, settle, test, ui } from '../fixtures';
import { THINGS, thingsPhoto } from '../things';
import {
  areaStage,
  onScreen,
  pull,
  take,
  title,
  undoOn,
  type XY,
} from './area-draw';
import {
  aimLine,
  apart,
  type Box,
  doWork,
  idle,
  keepPicture,
  lassoRound,
  openAgain,
  openKept,
  pixelsOf,
  selectionAgain,
  stepsNow,
  toolsNow,
  work,
  workButton,
} from './area-work';
import { finder, modelsCard, openThings, THINGS_SIZE } from './find';
import { edgeThere, maskOf, selectArea } from './selection';

/*
 * Erasing what is selected, by the button and by Delete
 * (docs/build/items/S-23.md): off the photo, filled from around it; off a
 * layer, hidden by its mask. The hand and the layer stay as they are.
 */

const ALL = ['cutout', 'sky', 'depth', 'objects', 'people', 'erase'];
const [W, H] = THINGS_SIZE;
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');
const erases = async (page: Page) =>
  (await toolsNow(page)).filter((tool) => tool === 'layer:inpaint').length;
const rectOf = ([left, top, right, bottom]: Box) => ({
  kind: 'rect',
  xy: [left / W, top / H, (right - left) / W, (bottom - top) / H],
});

/** Round the ball, the box, and the shirt with who wears it cut at the waist. */
const BALL: Box = [372, 212, 508, 348];
const CRATE: Box = [430, 50, 550, 150];
const WHITE: Box = [280, 40, 340, 100];

test.describe('off the photo', () => {
  // The work opened again reads its file from the disk.
  test.use({ diskProfile: true });

  test('three lassos and Delete one after another, before their pictures are there: all gone, the lasso in hand, and an adjustment still over them', async ({
    page,
  }) => {
    // Each fill takes a while: the next is drawn round meanwhile.
    await openThings(page, { items: ALL, hold: { erase: 600 } });
    await addLayer(page, 'layer:adjust', { exposure: 0.1 });
    await idle(page);
    await take(page, 'l');
    for (const box of [BALL, CRATE, WHITE]) {
      await lassoRound(page, box);
      await page.keyboard.press('Backspace');
    }
    await expect.poll(() => erases(page)).toBe(3);
    await expect(areaStage(page)).toBeVisible();
    await idle(page);
    // Under the adjustment, one over the other as they were made.
    expect((await toolsNow(page)).at(-1)).toBe('layer:adjust');
    await keepPicture(page, 'erased');
    for (const pixel of await pixelsOf(page, 'erased', [
      THINGS.ball.at as XY,
      THINGS.box.at as XY,
    ])) {
      expect(Math.min(...pixel.slice(0, 3))).toBeGreaterThan(200);
    }
    // Each its own undo.
    await undo(page);
    expect(await erases(page)).toBe(2);
  });

  test('after a fill, a stroke or a new layer, what is drawn round elsewhere is erased off the photo; opened again too', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await openKept(page);
    await take(page, 'm');
    const make = async (id: 'fill' | 'stroke' | 'layer') => {
      await doWork(page, id);
      if (id !== 'layer') {
        await page.getByRole('button', { name: 'Apply' }).click();
      }
      // The layer it made is what the column is about.
      await expect(work(page)).toHaveCount(0);
    };
    for (const [i, id] of (['fill', 'stroke', 'layer'] as const).entries()) {
      await selectArea(page, rectOf(WHITE));
      await edgeThere(page);
      await selectionAgain(page);
      await make(id);
      await take(page, 'l');
      await lassoRound(page, i % 2 ? CRATE : BALL);
      await expect(aimLine(page)).toHaveText(/^Photo/);
      await page.keyboard.press('Delete');
      await expect.poll(() => erases(page), id).toBe(i + 1);
      await page.keyboard.press('Escape');
    }
    await idle(page);
    // The one made last is selected still, in the work opened again.
    const made = (await toolsNow(page)).length;
    await openAgain(page);
    expect((await toolsNow(page)).length).toBe(made);
    await take(page, 'l');
    await lassoRound(page, [60, 60, 180, 120]);
    await expect(aimLine(page)).toHaveText(/^Photo/);
    await page.keyboard.press('Delete');
    await expect.poll(() => erases(page)).toBe(4);
  });

  test('a place half over one erased before is filled anew over it, which isn’t worked out again', async ({
    page,
  }) => {
    const models = await openThings(page, { items: ALL });
    await addLayer(page, 'layer:adjust', { exposure: 0.1 });
    await idle(page);
    await take(page, 'l');
    await lassoRound(page, BALL);
    await page.keyboard.press('Delete');
    await expect.poll(() => erases(page)).toBe(1);
    await idle(page);
    await keepPicture(page, 'once');
    const ran = models.runs.erase;
    expect(ran).toBeGreaterThan(0);
    // Its right half, and the red box over it.
    await lassoRound(page, [440, 60, 560, 340]);
    await page.keyboard.press('Delete');
    await expect.poll(() => erases(page)).toBe(2);
    await idle(page);
    await keepPicture(page, 'twice');
    expect(models.runs.erase).toBe(ran + 1);
    const changed = await apart(page, 'once', 'twice', [430, 50, 570, 350]);
    expect(changed.count).toBeGreaterThan(5000);
    expect(changed.outside).toBe(0);
    expect((await toolsNow(page)).at(-1)).toBe('layer:adjust');
  });
});

test.describe('its model', () => {
  const READY = ['cutout', 'sky', 'depth', 'objects', 'people'];

  async function without(page: Page) {
    await standInFoundModels(page);
    const downloads = await standInDownloads(page, ['erase']);
    await keepModels(page, keptFinders(READY));
    await start(page);
    await modelsKept(page);
    await openImage(page, thingsPhoto());
    await expect(ui(page).stage).toBeVisible();
    await settle(page);
    await take(page, 'l');
    return downloads;
  }

  test('not on this device: it says how large, and what is around it does without; not asked again while the photo is open', async ({
    page,
  }) => {
    const downloads = await without(page);
    await lassoRound(page, BALL);
    await page.keyboard.press('Backspace');
    const card = modelsCard(page);
    await expect(card).toBeVisible();
    await expect(card).toContainText(/198\.4\sMB/);
    expect(await downloads.asked()).toBe(0);
    expect(await toolsNow(page)).toEqual([]);
    await card.getByRole('button', { name: 'Fill from around' }).click();
    await expect.poll(() => erases(page)).toBe(1);
    await expect(card).toHaveCount(0);
    await expect(aimLine(page)).toContainText('filled from around');
    expect((await stepsNow(page))[0].values?.fill ?? 'texture').toBe('texture');
    await lassoRound(page, CRATE);
    await page.keyboard.press('Backspace');
    await expect.poll(() => erases(page)).toBe(2);
    await expect(card).toHaveCount(0);
    expect(await downloads.asked()).toBe(0);
    await idle(page);
    await keepPicture(page, 'erased');
    for (const pixel of await pixelsOf(page, 'erased', [
      THINGS.ball.at as XY,
      THINGS.box.at as XY,
    ])) {
      expect(Math.min(...pixel.slice(0, 3))).toBeGreaterThan(200);
    }
  });

  test('downloaded, it goes on by itself; closed, nothing is done', async ({
    page,
  }) => {
    const downloads = await without(page);
    await lassoRound(page, BALL);
    await doWork(page, 'erase');
    await modelsCard(page).getByRole('button', { name: 'Close' }).click();
    await expect(modelsCard(page)).toHaveCount(0);
    expect(await toolsNow(page)).toEqual([]);
    await doWork(page, 'erase');
    await modelsCard(page).getByRole('button', { name: 'Download' }).click();
    await downloads.come(0.4);
    await expect(modelsCard(page)).toHaveAttribute(
      'data-models-card',
      'getting',
    );
    await downloads.come(1);
    await expect.poll(() => erases(page), { timeout: 20_000 }).toBe(1);
    await expect(areaStage(page)).toBeVisible();
  });
});

test.describe('the keys', () => {
  test('Delete and Backspace erase with the lasso in hand and after; never while refining or transforming', async ({
    page,
  }) => {
    await openThings(page, { items: ALL });
    await take(page, 'l');
    await lassoRound(page, BALL);
    await page.keyboard.press('Delete');
    await expect.poll(() => erases(page)).toBe(1);
    await idle(page);
    await page.keyboard.press('Escape');
    await expect(areaStage(page)).toHaveCount(0);
    await page.keyboard.press('Backspace');
    await expect.poll(() => erases(page)).toBe(2);
    await idle(page);
    await undo(page);
    await undo(page);
    await idle(page);

    await ui(page).column.getByRole('button', { name: 'Refine' }).click();
    await page.keyboard.press('Delete');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Escape');
    await page.keyboard.press('ControlOrMeta+t').catch(() => undefined);
    await settle(page);
    expect(await toolsNow(page)).toEqual([]);
  });

  for (const fill of ['model', 'around'] as const) {
    for (const what of ['a lasso', 'the subject'] as const) {
      test(`held down, or pressed again before the picture is there, ${what} filled by ${fill} is one; after it, a new one`, async ({
        page,
      }) => {
        await openThings(page, { items: ALL, hold: { erase: 900 } });
        await take(page, 'l');
        if (what === 'a lasso') await lassoRound(page, BALL);
        else {
          await finder(page, 'subject').click();
          await expect(title(page)).toContainText('Subject');
          await edgeThere(page);
        }
        if (fill === 'around') {
          await aimLine(page).click();
          await page
            .getByRole('menuitemradio', { name: 'From around' })
            .click();
          // Its fill is quick here: the worker is kept from it a while.
          await page.evaluate(() => {
            const real = Worker.prototype.postMessage;
            Worker.prototype.postMessage = function (
              this: Worker,
              message: { type?: string },
              ...rest: never[]
            ) {
              if (message?.type === 'run') {
                setTimeout(() => real.call(this, message, ...rest), 700);
              } else real.call(this, message, ...rest);
            } as typeof real;
          });
        }
        // Held: the first press alone.
        await page.keyboard.down('Backspace');
        await page.keyboard.down('Backspace');
        await page.keyboard.down('Backspace');
        await page.keyboard.up('Backspace');
        await expect.poll(() => erases(page)).toBe(1);
        // The picture is as it was: pressed once more.
        await page.keyboard.press('Backspace');
        await expect(
          page.getByText('It is being erased already'),
        ).toBeVisible();
        expect(await erases(page)).toBe(1);
        await idle(page);
        await page.keyboard.press('Backspace');
        await expect.poll(() => erases(page)).toBe(2);
        await idle(page);
        await undo(page);
        await undo(page);
        expect(await erases(page)).toBe(0);
        await expect(undoOn(page)).toHaveAccessibleName(/^Undo/);
      });
    }
  }

  test('after a color it is the layer the title says; the selection is there to go on with', async ({
    page,
  }) => {
    await openThings(page, { items: ALL });
    await take(page, 'm');
    await selectArea(page, rectOf(BALL));
    await edgeThere(page);
    const before = await maskOf(page);
    await doWork(page, 'fill');
    await page.locator('[data-fill-way="color"]').click();
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect.poll(async () => (await toolsNow(page)).length).toBe(1);
    await expect(work(page)).toHaveCount(0);
    await page.keyboard.press('Backspace');
    await expect.poll(() => toolsNow(page)).toEqual([]);
    await undo(page);
    await expect.poll(async () => (await toolsNow(page)).length).toBe(1);
    await selectionAgain(page);
    expect((await maskOf(page))?.digest).toBe(before?.digest);
    await doWork(page, 'stroke');
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect.poll(async () => (await toolsNow(page)).length).toBe(2);
  });

  test('⌘J makes a layer of the selection, and copies a layer where that is what is worked on', async ({
    page,
  }) => {
    await openThings(page, { items: ALL });
    const { stepId } = (await addLayer(page, 'layer:shape', {
      placement: { x: 0.7, y: 0.6, width: 0.1, height: 0.1, rotation: 0 },
    })) as { stepId: string };
    await take(page, 'l');
    await lassoRound(page, CRATE);
    await page.keyboard.press('ControlOrMeta+j');
    await expect.poll(async () => (await toolsNow(page)).length).toBe(2);
    await idle(page);
    expect(await toolsNow(page)).toEqual(['layer:shape', 'layer:bitmap']);
    await expect(areaStage(page)).toHaveCount(0);
    // The shape again: it is copied, as ever.
    await call(page, 'select', { photoId: null, id: stepId, same: null });
    await page.keyboard.press('ControlOrMeta+j');
    await expect.poll(async () => (await toolsNow(page)).length).toBe(3);
    expect(
      (await toolsNow(page)).filter((tool) => tool === 'layer:shape'),
    ).toHaveLength(2);
  });

  test('by the keyboard alone: selected, filled, erased and adjusted', async ({
    page,
  }) => {
    await openThings(page, { items: ALL });
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('ControlOrMeta+d');
    await take(page, 'm');
    // Shown and pushed by the keys once it is there.
    await selectArea(page, rectOf(BALL));
    await edgeThere(page);
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Shift+ArrowLeft');
    const pressWith = async (id: 'fill' | 'erase' | 'adjust') => {
      await workButton(page, id).focus();
      await page.keyboard.press('Enter');
    };
    await pressWith('erase');
    await expect.poll(() => erases(page)).toBe(1);
    await expect(page.locator('[data-area-work-said]')).toContainText('erased');
    await pressWith('adjust');
    await expect.poll(() => toolsNow(page)).toContain('layer:adjust');
    await selectionAgain(page);
    await pressWith('fill');
    await page.getByRole('button', { name: 'Apply' }).focus();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await toolsNow(page)).length).toBe(3);
  });
});

test.describe('off a layer', () => {
  const placed = { x: 0.5, y: 0.1, width: 0.4, height: 0.8, rotation: 0 };
  const picked = (page: Page, id: string) =>
    call(page, 'select', { photoId: null, id, same: null });

  test('a shape, a text, a picture and a tilted layer are hidden there by a mask, which goes with them', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await openThings(page, { items: ALL });
    const shape = (await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill: '#00c000',
      placement: placed,
    })) as { stepId: string; layerId: string };
    await picked(page, shape.stepId);
    await idle(page);
    await keepPicture(page, 'whole');
    const hole: Box = [360, 100, 420, 200];
    await selectArea(page, rectOf(hole));
    await edgeThere(page);
    await selectionAgain(page);
    await expect(aimLine(page)).toHaveText(
      // It is all there is where the selection is: a fill to change.
      'Erasing: ‘Rectangle’; adjusting reaches below',
    );
    await page.keyboard.press('Delete');
    await expect
      .poll(async () => (await stepsNow(page)).at(-1)?.values?.mask)
      .toBe('area');
    await idle(page);
    expect(await toolsNow(page)).toEqual(['layer:shape']);
    await keepPicture(page, 'hidden');
    const difference = await apart(page, 'whole', 'hidden', hole);
    expect(difference.count).toBe(60 * 100);
    expect(difference.outside).toBe(0);

    // Moved, the same part of it is hidden.
    await picked(page, shape.stepId);
    await ui(page).stage.press('Shift+ArrowLeft');
    await idle(page);
    await keepPicture(page, 'moved');
    const [there, was] = await pixelsOf(page, 'moved', [
      [355, 150],
      [415, 150],
    ]);
    expect(was.slice(0, 3)).toEqual([0, 192, 0]);
    expect(there.slice(0, 3)).not.toEqual([0, 192, 0]);
    // Its mask taken off, it is whole again.
    await call(page, 'set_values', {
      photoId: null,
      stepId: shape.stepId,
      values: null,
      props: { 'layer.mask': 'none' },
    });
    await idle(page);
    await keepPicture(page, 'back');
    const [back] = await pixelsOf(page, 'back', [[355, 150]]);
    expect(back.slice(0, 3)).toEqual([0, 192, 0]);
  });

  test('locked or hidden, or shown by another’s light, it says why and stays', async ({
    page,
  }) => {
    await openThings(page, { items: ALL });
    const shape = (await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill: '#00c000',
      placement: placed,
    })) as { stepId: string };
    await call(page, 'layer', {
      photoId: null,
      id: shape.stepId,
      action: 'lock',
      name: null,
      with: null,
    });
    await picked(page, shape.stepId);
    await selectArea(page, rectOf([360, 100, 420, 200]));
    await edgeThere(page);
    await selectionAgain(page);
    const says = async (why: string) => {
      const before = await stepsNow(page);
      await page.keyboard.press('Delete');
      await expect(page.getByText(why)).toBeVisible();
      expect(await stepsNow(page)).toEqual(before);
    };
    await says('The layer it is on is locked');
    await call(page, 'layer', {
      photoId: null,
      id: shape.stepId,
      action: 'unlock',
      name: null,
      with: null,
    });
    const hide = (hidden: boolean) =>
      call(page, 'set_hidden', { photoId: null, id: shape.stepId, hidden });
    await hide(true);
    await says('The layer it is on is hidden');
    await hide(false);
    const light = (await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill: '#808080',
      placement: placed,
    })) as { stepId: string };
    await call(page, 'clip', {
      photoId: null,
      ids: [shape.stepId],
      by: light.stepId,
      hide: true,
      brightness: true,
    });
    await picked(page, shape.stepId);
    await selectionAgain(page);
    await says('This layer shows by how light another one is');
  });

  test('aimed at the photo or the layer by the menu, erasing goes there', async ({
    page,
  }) => {
    await openThings(page, { items: ALL });
    const shape = (await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill: '#00c000',
      placement: placed,
    })) as { stepId: string };
    await picked(page, shape.stepId);
    await selectArea(page, rectOf([400, 240, 470, 320]));
    await edgeThere(page);
    await selectionAgain(page);
    await aimLine(page).click();
    await page.getByRole('menuitemradio', { name: /^Photo/ }).click();
    await expect(aimLine(page)).toHaveText(/^Photo/);
    await idle(page);
    await keepPicture(page, 'before');
    await page.keyboard.press('Delete');
    await expect.poll(() => erases(page)).toBe(1);
    await idle(page);
    // Under the shape, which covers it: nothing of it is seen.
    await keepPicture(page, 'after');
    expect(
      (await apart(page, 'before', 'after', [366, 206, 504, 354])).outside,
    ).toBe(0);
    expect((await toolsNow(page)).at(-1)).toBe('layer:shape');
    await aimLine(page).click();
    await page.getByRole('menuitemradio', { name: /^Rectangle/ }).click();
    await expect(aimLine(page)).toHaveText(/^‘Rectangle’/);
    await page.keyboard.press('Delete');
    await expect
      .poll(async () => (await stepsNow(page)).at(-1)?.values?.mask)
      .toBe('area');
    // Another layer selected, it is told by itself again.
    await call(page, 'select', {
      photoId: null,
      id: (await stepsNow(page))[0].stepId as string,
      same: null,
    });
    await selectionAgain(page);
    await expect(work(page).locator('[data-aim]')).toHaveAttribute(
      'data-aim',
      'auto',
    );
  });
});

test.describe('at the ends', () => {
  test('more than half of the photo is not filled from the rest: nothing is put in, and why is said', async ({
    page,
  }) => {
    await openThings(page, { items: ALL });
    await selectArea(page, rectOf([20, 20, 580, 380]));
    await edgeThere(page);
    await page.keyboard.press('Delete');
    await expect(
      page.getByText('That is more than half of the photo'),
    ).toBeVisible();
    expect(await toolsNow(page)).toEqual([]);
    await expect(undoOn(page)).toHaveAccessibleName(/^Undo/);
  });

  test('one pixel, and a selection half off the photo', async ({ page }) => {
    await openThings(page, { items: ALL });
    await selectArea(page, rectOf([440, 280, 441, 281]));
    await edgeThere(page);
    await page.keyboard.press('Delete');
    await expect.poll(() => erases(page)).toBe(1);
    await idle(page);
    await take(page, 'm');
    await pull(page, [
      await onScreen(page, THINGS_SIZE, [500, 40]),
      await onScreen(page, THINGS_SIZE, [640, 160]),
    ]);
    await edgeThere(page);
    await page.keyboard.press('Delete');
    await expect.poll(() => erases(page)).toBe(2);
    await idle(page);
    const { data } = (await call(page, 'get_photo', {
      photoId: null,
      detail: null,
    })) as { data?: unknown };
    expect(JSON.stringify(data ?? '')).not.toContain('problem');
  });

  test('on a canvas with no photo, the layer is asked for', async ({
    page,
  }) => {
    await start(page);
    await call(page, 'new_canvas', {
      width: W,
      height: H,
      background: '#ffffff',
      name: 'canvas',
      pages: null,
      gap: null,
    });
    await expect(ui(page).stage).toBeVisible();
    await selectArea(page, rectOf(BALL));
    await edgeThere(page);
    await expect(aimLine(page)).toHaveText('Select a layer to erase from it');
    await expect(workButton(page, 'erase')).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await page.keyboard.press('Delete');
    await expect(
      page.getByText('There is no photo here. Select a layer first.'),
    ).toBeVisible();
    expect(await toolsNow(page)).toEqual([]);
  });
});
