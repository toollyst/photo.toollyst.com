import type { Page } from '@playwright/test';

import { addByTyping, steps } from './add-sheet';
import { blank } from './area-draw';
import {
  blurred,
  centerOf,
  DEPTH_IS_BLUE,
  DEPTHS,
  depths,
  drawn,
  held,
  MIDDLE,
  ON,
  offAt,
  painted,
  partButton,
  undo,
} from './blur';
import { onPhoto } from './column';
import { call } from './engine/agent';
import { startWithEveryModel } from './engine/every-model';
import { answersSaved } from './engine/kept';
import { detailAt } from './engine/looked';
import { openFromDisk } from './engine/on-disk';
import { expect, openWithPicker, settle, test, ui } from './fixtures';
import { standInDownloads } from './found-downloads';

/*
 * A blur by depth by hand (docs/build/items/S-16.md, criteria 3–5 and 9):
 * what is in focus found as it goes on, picked on the photo, set on its bar
 * and looked at; painted where the depth is wrong; and its model, asked for
 * before anything changes. The depth model is stood in for: how blue the
 * photo is says how near it is.
 */

test.describe.configure({ timeout: 90_000 });

const SHARP = 0;
/** What is left of the squares where all of the blur is. */
const GONE = 25;

async function open(page: Page, items = ['depth']) {
  const models = await startWithEveryModel(page, {
    items,
    nearness: DEPTH_IS_BLUE,
  });
  await openWithPicker(page, [depths()]);
  return models;
}

/** The blur there is, by what an agent reads. */
async function blurOf(page: Page) {
  const found = (await steps(page)).filter(
    ({ toolId }) => toolId === 'layer:blur',
  );
  return found.at(-1)?.stepId ?? '';
}

async function added(page: Page, typed = 'bokeh') {
  await addByTyping(page, typed);
  await expect.poll(() => blurOf(page), { timeout: 20_000 }).not.toBe('');
  await settle(page);
  await drawn(page);
  return blurOf(page);
}

const focusOf = async (page: Page, id: string) => {
  const { focalDepth, depthRange, depthFade } = await held(page, id);
  return { focalDepth, depthRange, depthFade };
};

async function pressOn(page: Page, at: readonly [number, number]) {
  const { x, y } = await onPhoto(page, at[0], at[1]);
  await page.mouse.click(x, y);
}

/** What a pick makes of the focus, once it is there. */
async function picked(page: Page, id: string, pick: () => Promise<unknown>) {
  const before = JSON.stringify(await focusOf(page, id));
  await pick();
  await expect
    .poll(async () => JSON.stringify(await focusOf(page, id)))
    .not.toBe(before);
  await drawn(page);
  return focusOf(page, id);
}

test.describe('what is in focus', () => {
  test('is found as it goes on, with it in one undo, and once it is made one by depth', async ({
    page,
  }) => {
    await open(page);
    const id = await added(page);
    await expect(
      ui(page).layers.getByRole('button', { name: 'Blur by depth' }).first(),
    ).toBeVisible();
    // Who is in the middle is as opened, the wall behind is gone.
    expect(await offAt(page, [ON.middle])).toEqual([SHARP]);
    expect((await detailAt(page, [ON.wall], 8))[0]).toBeLessThan(GONE);
    // The next press focuses it.
    await expect(partButton(page, 'Pick focus')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const found = await focusOf(page, id);
    await undo(page);
    await expect.poll(() => blurOf(page)).toBe('');

    // Another way first, then by depth: the same, one undo back to that way.
    const other = await blurred(page, null, { method: 'lens', radius: 3 });
    await ui(page).column.locator('[data-method="depth"]').click();
    await expect
      .poll(async () => (await held(page, other)).method)
      .toBe('depth');
    expect(await focusOf(page, other)).toEqual(found);
    expect((await held(page, other)).radius).toBe(3);
    await undo(page);
    await expect
      .poll(async () => (await held(page, other)).method)
      .toBe('lens');
  });

  test('is what is pressed, with ⇧ what was too, and what is in a box; an agent’s the same', async ({
    page,
  }) => {
    await open(page);
    const id = await added(page);
    const first = await focusOf(page, id);
    const pick = partButton(page, 'Pick focus');
    if ((await pick.getAttribute('aria-pressed')) !== 'true')
      await pick.click();

    const near = await picked(page, id, () => pressOn(page, ON.near));
    expect(await offAt(page, [ON.near])).toEqual([SHARP]);
    expect((await detailAt(page, [ON.wall], 8))[0]).toBeLessThan(GONE);
    const both = await picked(page, id, async () => {
      await page.keyboard.down('Shift');
      await pressOn(page, ON.low);
      await page.keyboard.up('Shift');
    });
    expect(await offAt(page, [ON.near, ON.middle, ON.low])).toEqual([
      SHARP,
      SHARP,
      SHARP,
    ]);
    // Round who is in the middle: the wall between is left out.
    const box = await picked(page, id, async () => {
      const from = await onPhoto(page, MIDDLE.x - 0.03, MIDDLE.y - 0.05);
      const to = await onPhoto(
        page,
        MIDDLE.x + MIDDLE.width + 0.03,
        MIDDLE.y + MIDDLE.height,
      );
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 6 });
      await page.mouse.up();
    });
    expect(await offAt(page, [ON.middle])).toEqual([SHARP]);
    expect((await detailAt(page, [ON.wall], 8))[0]).toBeLessThan(GONE);

    // As it was found at first.
    const subject = await picked(page, id, () =>
      partButton(page, 'Fit the subject').click(),
    );
    expect(subject).toEqual(first);
    // Each its own undo.
    for (const was of [box, both, near, first]) {
      await undo(page);
      await expect.poll(() => focusOf(page, id)).toEqual(was);
    }

    // The same places by an agent.
    const agent = async (on: Record<string, unknown>) => {
      await call(page, 'focus_blur', { photoId: null, stepId: id, ...on });
      return focusOf(page, id);
    };
    const [x, y] = ON.near;
    const at = await agent({ at: { x, y } });
    expect(at.focalDepth).toBeCloseTo(near.focalDepth, 1);
    expect(at.depthRange).toBe(near.depthRange);
    expect(await agent({})).toEqual(first);
  });

  test('of a photo cropped to someone is that one, however near who was cropped off is', async ({
    page,
  }) => {
    await open(page);
    const area = { x: 0.34, y: 0, width: 0.66, height: 1 };
    await call(page, 'add_layer', {
      photoId: null,
      toolId: 'layer:crop',
      values: { area, aspect: 'free' },
      layerId: null,
    });
    await settle(page);
    await added(page);
    const from: [number, number] = [Math.round(area.x * DEPTHS.width), 0];
    expect(await offAt(page, [ON.middle], { from })).toEqual([SHARP]);
    const [far] = await detailAt(
      page,
      [[(ON.wall[0] - area.x) / area.width, ON.wall[1]]],
      8,
    );
    expect(far).toBeLessThan(GONE);
  });

  test('picked by the keys: a cross moved with the arrows, Enter, ⇧Enter', async ({
    page,
  }) => {
    await open(page);
    const id = await added(page);
    const surface = page.locator('[data-place-surface]');
    await expect(surface).toBeFocused();
    await expect(surface).toHaveAccessibleName(
      /Press what should be in focus.*Enter/,
    );
    await page.keyboard.press('ArrowRight');
    // From the middle of the photo to the one on the left.
    const near = await picked(page, id, async () => {
      for (let i = 0; i < 17; i++) await page.keyboard.press('Shift+ArrowLeft');
      await page.keyboard.press('Enter');
    });
    expect(near.focalDepth).toBeLessThan(3);
    await page.keyboard.press('Escape');
    await expect(surface).toHaveCount(0);
    await expect(partButton(page, 'Pick focus')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });
});

/** The color the page shows at a place of the photo. */
async function shownAt(page: Page, [u, v]: readonly [number, number]) {
  const { x, y } = await onPhoto(page, u, v);
  const shot = await page.screenshot({
    clip: { x: Math.round(x) - 8, y: Math.round(y) - 8, width: 16, height: 16 },
  });
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(
      await (await fetch(`data:image/png;base64,${data}`)).blob(),
    );
    const canvas = new OffscreenCanvas(1, 1);
    const context = canvas.getContext(
      '2d',
    ) as OffscreenCanvasRenderingContext2D;
    context.drawImage(bitmap, 0, 0, 1, 1);
    return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, shot.toString('base64'));
}

test.describe('the depths looked at', () => {
  test('are near warm and far cool, in focus white, and in nothing but the view', async ({
    page,
  }) => {
    await open(page);
    const id = await added(page);
    await picked(page, id, () => pressOn(page, ON.middle));
    await page.keyboard.press('Escape');
    const file = await offAt(page, [ON.near, ON.middle, ON.wall]);
    const thumb = await ui(page)
      .layers.locator('img')
      .first()
      .getAttribute('src');
    const show = partButton(page, 'Show depth');
    await show.click();
    await expect(painted(page)).toHaveAttribute('data-painted', 'there');
    await expect
      .poll(async () => {
        const [red, , blue] = await shownAt(page, ON.near);
        return red - blue;
      })
      .toBeGreaterThan(60);
    const [red, , blue] = await shownAt(page, ON.wall);
    expect(blue - red).toBeGreaterThan(40);
    expect(Math.min(...(await shownAt(page, ON.middle)))).toBeGreaterThan(200);
    // Not in what is saved, nor in what an agent sees, nor in the layer's picture.
    expect(await offAt(page, [ON.near, ON.middle, ON.wall])).toEqual(file);
    expect(
      await ui(page).layers.locator('img').first().getAttribute('src'),
    ).toBe(thumb);
    await show.click();
    await expect(painted(page)).toHaveAttribute('data-painted', 'none');
    await expect
      .poll(async () => {
        const [r, , b] = await shownAt(page, ON.near);
        return Math.abs(r - b);
      })
      .toBeLessThan(130);
  });

  test('show by themselves while the bar is dragged, and go; the drag is one undo', async ({
    page,
  }) => {
    await open(page);
    const id = await added(page);
    const near = await picked(page, id, () => pressOn(page, ON.near));
    await page.keyboard.press('Escape');
    await expect(painted(page)).toHaveAttribute('data-painted', 'none');
    const far = page.locator('[data-handle="focus-high"]');
    const track = await far.locator('..').boundingBox();
    if (!track) throw new Error('no bar');
    const from = await centerOf(far);
    const was = Number(await far.getAttribute('aria-valuenow'));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + track.width * 0.3, from.y, { steps: 5 });
    await expect(painted(page)).toHaveAttribute('data-painted', 'there');
    const now = async () => Number(await far.getAttribute('aria-valuenow'));
    await expect.poll(now).toBeGreaterThan(was + 27);
    expect(await now()).toBeLessThan(was + 33);
    // The layer has it once it is let go of.
    expect(await focusOf(page, id)).toEqual(near);
    await page.mouse.up();
    await expect
      .poll(async () => {
        const { focalDepth, depthRange } = await focusOf(page, id);
        return focalDepth + depthRange;
      })
      .toBeGreaterThan(was + 25);
    await expect(painted(page)).toHaveAttribute('data-painted', 'none');
    await drawn(page);
    expect(await offAt(page, [ON.near, ON.middle])).toEqual([SHARP, SHARP]);
    await undo(page);
    await expect.poll(() => focusOf(page, id)).toEqual(near);

    // Called off: as it was, and the photo again.
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 40, from.y, { steps: 4 });
    await expect(painted(page)).toHaveAttribute('data-painted', 'there');
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(painted(page)).toHaveAttribute('data-painted', 'none');
    expect(await focusOf(page, id)).toEqual(near);
    // By the keys, a step of the bar.
    await far.focus();
    await page.keyboard.press('Shift+ArrowRight');
    await expect
      .poll(async () => {
        const { focalDepth, depthRange } = await focusOf(page, id);
        return focalDepth + depthRange;
      })
      .toBeGreaterThan(near.focalDepth + near.depthRange + 5);
  });

  test('of a close crop go from its nearest to its farthest, the bar too', async ({
    page,
  }) => {
    await open(page);
    // The wall alone.
    await call(page, 'add_layer', {
      photoId: null,
      toolId: 'layer:crop',
      values: {
        area: { x: 0.7, y: 0, width: 0.25, height: 1 },
        aspect: 'free',
      },
      layerId: null,
    });
    await settle(page);
    const id = await added(page);
    await page.keyboard.press('Escape');
    const { focalDepth, depthRange } = await focusOf(page, id);
    expect(focalDepth - depthRange).toBeGreaterThan(65);
    const [low, high] = ['low', 'high'].map((end) =>
      page.locator(`[data-handle="focus-${end}"]`),
    );
    const at = async (each: typeof low) =>
      Number(await each.getAttribute('aria-valuenow'));
    expect((await at(high)) - (await at(low))).toBeGreaterThan(25);
    await partButton(page, 'Show depth').click();
    await expect(painted(page)).toHaveAttribute('data-painted', 'there');
    const [red, , blue] = await shownAt(page, [0.5, 0.05]);
    expect(blue - red).toBeGreaterThan(40);
  });

  test('are there from a press until the photo has it, with nothing blank between', async ({
    page,
  }) => {
    await open(page);
    const id = await added(page);
    // How what is over the photo goes, and whether the stage ever shows nothing.
    await page.evaluate(() => {
      const host = window as unknown as { __said: string[] };
      host.__said = [];
      const element = document.querySelector('[data-stage] [data-painted]');
      if (!element) throw new Error('no paint');
      new MutationObserver(() => {
        host.__said.push(String((element as HTMLElement).dataset.painted));
      }).observe(element, { attributes: true });
    });
    await picked(page, id, () => pressOn(page, ON.near));
    await expect(painted(page)).toHaveAttribute('data-painted', 'none');
    const said = await page.evaluate(
      () => (window as unknown as { __said: string[] }).__said,
    );
    expect(said).toContain('there');
    expect(said.at(-1)).toBe('none');
    expect(said.filter((each) => each === 'none')).toHaveLength(1);
    expect(await offAt(page, [ON.near])).toEqual([SHARP]);
  });
});

async function stroke(
  page: Page,
  from: readonly [number, number],
  to: readonly [number, number],
) {
  const a = await onPhoto(page, ...from);
  const b = await onPhoto(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
}

test.describe('painted where the depth is wrong', () => {
  test('sharp is as opened, blurry all blurred, each stroke one undo; another focus leaves them', async ({
    page,
  }) => {
    await open(page);
    const id = await added(page);
    await call(page, 'set_values', {
      photoId: null,
      stepId: id,
      values: { radius: 3 },
      props: null,
    });
    await picked(page, id, () => pressOn(page, ON.middle));
    await partButton(page, 'Paint focus').click();
    const { column } = ui(page);
    await expect(
      column.getByRole('button', { name: 'Sharp', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await stroke(page, [0.76, 0.1], [0.84, 0.1]);
    await drawn(page);
    expect(await offAt(page, [ON.wall], { reach: 4 })).toEqual([SHARP]);
    // ⌥ paints the other way: over who is in focus.
    await page.keyboard.down('Alt');
    await stroke(page, [0.48, 0.6], [0.56, 0.6]);
    await page.keyboard.up('Alt');
    await drawn(page);
    expect((await detailAt(page, [ON.middle], 6))[0]).toBeLessThan(GONE);
    expect(await offAt(page, [[0.52, 0.85]])).toEqual([SHARP]);
    const strokes = async () =>
      (await held(page, id)).focusStrokes.map(({ color }) => color);
    expect(await strokes()).toEqual(['#000000', '#ffffff']);

    // Another focus: what was painted is as it was.
    await page.keyboard.press('Escape');
    await partButton(page, 'Pick focus').click();
    await picked(page, id, () => pressOn(page, ON.near));
    expect(await offAt(page, [ON.wall], { reach: 4 })).toEqual([SHARP]);
    // The view has it too.
    await page.keyboard.press('Escape');
    await partButton(page, 'Show depth').click();
    await expect(painted(page)).toHaveAttribute('data-painted', 'there');
    expect(Math.min(...(await shownAt(page, ON.wall)))).toBeGreaterThan(200);
    await partButton(page, 'Show depth').click();
    await undo(page);
    await undo(page);
    await expect.poll(strokes).toEqual(['#000000']);
    await partButton(page, 'Paint focus').click();
    await column.getByRole('button', { name: 'Clear what is painted' }).click();
    await expect.poll(strokes).toEqual([]);
    await undo(page);
    await expect.poll(strokes).toEqual(['#000000']);
  });
});

test.describe('its model', () => {
  test('is asked for before anything changes: from Add, and from the list of ways', async ({
    page,
  }) => {
    const downloads = await standInDownloads(page, ['depth']);
    await open(page, []);
    const card = ui(page).column.locator('[data-models-card]');

    await addByTyping(page, 'bokeh');
    await expect(card).toHaveAttribute('data-models-card', 'missing');
    await expect(card).toContainText('How far things are'.toLowerCase(), {
      ignoreCase: true,
    });
    expect(await downloads.asked()).toBe(0);
    expect(await steps(page)).toEqual([]);
    // Something else is done meanwhile, and what was asked for goes on.
    await card.getByRole('button', { name: 'Download' }).click();
    await downloads.come(0.3);
    await expect(card).toHaveAttribute('data-models-card', 'getting');
    const light = ui(page).column.getByRole('spinbutton', {
      name: 'Brightness',
      exact: true,
    });
    await light.fill('12');
    await light.press('Enter');
    await expect.poll(async () => (await steps(page)).length).toBe(1);
    await downloads.come(1);
    await expect.poll(() => blurOf(page), { timeout: 30_000 }).not.toBe('');
    await expect(card).toHaveCount(0);
    expect(await downloads.asked()).toBe(1);
  });

  test('keeps a blur as it is until it is here; gone on to another photo, that it came is said once', async ({
    page,
  }) => {
    const downloads = await standInDownloads(page, ['depth']);
    await open(page, []);
    const id = await blurred(page, null, { method: 'iris' });
    const card = ui(page).column.locator('[data-models-card]');
    await ui(page).column.locator('[data-method="depth"]').click();
    await expect(card).toHaveAttribute('data-models-card', 'missing');
    expect((await held(page, id)).method).toBe('iris');
    expect(await downloads.asked()).toBe(0);
    await card.getByRole('button', { name: 'Download' }).click();
    await downloads.come(0.2);
    // Another photo meanwhile.
    const { photos } = (await call(page, 'list_photos', {}, 'ask')) as {
      photos: { photoId: string }[];
    };
    await blank(page, 300, 200);
    await settle(page);
    await downloads.come(1);
    await expect(page.getByText('Ready to blur by depth')).toHaveCount(1);
    await page.waitForTimeout(500);
    await call(page, 'show', { what: 'photo', photoId: photos[0].photoId });
    await settle(page);
    expect((await held(page, id)).method).toBe('iris');
    expect(await steps(page)).toHaveLength(1);
  });
});

test.describe('its model, the photo closed and opened again', () => {
  // The file is as real as a person's (`on-disk.ts`).
  test.use({ diskProfile: true });

  test.describe('of a photo opened again', () => {
    // As every test that finds a file of the person's again (engine/on-disk.ts).
    test.use({ diskProfile: true });

    test('is not run again for another focus, a stronger blur or the photo opened again, nor asked for without it', async ({
      page,
    }) => {
      const models = await startWithEveryModel(page, {
        items: ['depth'],
        nearness: DEPTH_IS_BLUE,
      });
      // Of a file the device finds again.
      const photoId = await openFromDisk(page, depths());
      await settle(page);
      const id = await added(page);
      expect(models.all()).toBe(1);
      await picked(page, id, () => pressOn(page, ON.near));
      await partButton(page, 'Show depth').click();
      await expect(painted(page)).toHaveAttribute('data-painted', 'there');
      await call(page, 'set_values', {
        photoId: null,
        stepId: id,
        values: { radius: 3, depthFade: 20 },
        props: null,
      });
      await drawn(page);
      await partButton(page, 'Paint focus').click();
      await stroke(page, [0.76, 0.1], [0.84, 0.1]);
      await drawn(page);
      const { focusStrokes } = await held(page, id);
      expect(focusStrokes).toHaveLength(1);
      expect(models.all()).toBe(1);
      await answersSaved(page, photoId, 1);

      await models.without();
      await ui(page).recent.getByRole('button').first().click();
      await settle(page);
      await drawn(page);
      await ui(page)
        .layers.getByRole('button', { name: 'Blur by depth' })
        .first()
        .click();
      await partButton(page, 'Show depth').click();
      await expect(painted(page)).toHaveAttribute('data-painted', 'there');
      await partButton(page, 'Pick focus').click();
      await picked(page, id, () => pressOn(page, ON.middle));
      expect(await offAt(page, [ON.middle])).toEqual([SHARP]);
      // What was painted is as it was too.
      expect((await held(page, id)).focusStrokes).toEqual(focusStrokes);
      expect(await offAt(page, [ON.wall], { reach: 4 })).toEqual([SHARP]);
      expect(models.all()).toBe(1);
      expect(models.asked.filter((url) => /huggingface/.test(url))).toEqual([]);
    });
  });
});
