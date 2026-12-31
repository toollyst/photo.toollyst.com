import type { Page } from '@playwright/test';
import { addLayer, call } from '../engine/agent';
import { standInDownloads } from '../files/found-downloads';
import { expect, settle, test, ui } from '../fixtures';
import { THINGS } from '../things';
import {
  blank,
  onScreen,
  photoBox,
  pull,
  title,
  undoOn,
  type XY,
} from './area-draw';
import {
  expectTitle,
  finder,
  finding,
  modelsCard,
  openThings,
  picks,
  press,
  readThere,
  THINGS_SIZE,
  takeFinder,
} from './find';
import { edgeThere, maskOf, selectArea, selectedNow } from './selection';

/*
 * Finding what to select by hand (docs/build/items/S-21.md): the subject,
 * all but it, the sky, people, a thing, a color and a depth, seen before
 * they are picked; the models they take, asked for and stopped; and what
 * was picked changed without picking it again. The models are stand-ins
 * whose answers are known (`found-models.ts`).
 */

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const undo = (page: Page) => page.keyboard.press(`${MOD}+z`);

/** Each pixel's value in the mask, kept in the page under a name to compare. */
const keepMask = (page: Page, name: string) =>
  page.evaluate(async (name) => {
    const host = window as unknown as {
      __masks?: Record<string, Uint8Array>;
      __photoE2E: { selectionMask(): Promise<{ data: Uint8Array } | null> };
    };
    const mask = await host.__photoE2E.selectionMask();
    if (!mask) throw new Error('Nothing is selected.');
    host.__masks = { ...host.__masks, [name]: mask.data };
  }, name);

type How = 'or' | 'less' | 'and' | 'rest';
/** Whether a kept mask is what two others make: both, one less the other, where they cross, or all but one; soft edges too. */
const isMade = (page: Page, made: string, a: string, how: How, b = a) =>
  page.evaluate(
    ([made, a, how, b]) => {
      const { __masks: masks } = window as unknown as {
        __masks: Record<string, Uint8Array>;
      };
      return masks[made].every((value, p) => {
        const [x, y] = [masks[a][p], masks[b][p]];
        const to = {
          or: x + y - (x * y) / 255,
          less: (x * (255 - y)) / 255,
          and: (x * y) / 255,
          rest: 255 - x,
        }[how as How];
        // To the rounding of a canvas.
        return Math.abs(value - to) <= 2;
      });
    },
    [made, a, how, b] as const,
  );

const photoSteps = async (page: Page) => undoOn(page).isEnabled();

test.describe('by a press alone', () => {
  test('the subject, all but it and the sky are the model’s, each one undo and by its name', async ({
    page,
  }) => {
    const { runs } = await openThings(page);
    await page.keyboard.press('m');
    for (const [thing, name] of [
      ['subject', 'Subject'],
      ['background', 'Background'],
      ['sky', 'Sky'],
    ] as const) {
      await finder(page, thing).click();
      await expectTitle(page, name);
      await edgeThere(page);
      await keepMask(page, thing);
      await undo(page);
      expect(await selectedNow(page)).toBeUndefined();
      await expect(undoOn(page)).toBeDisabled();
    }
    // Exactly all but it, and as an agent has each.
    expect(await isMade(page, 'background', 'subject', 'rest')).toBe(true);
    await selectArea(page, { kind: 'sky' });
    expect((await maskOf(page))?.box).toEqual([0, 0, 600, 200]);
    expect([runs.subject, runs.sky]).toEqual([1, 1]);
  });

  test('they combine as the buttons and ⇧ and ⌥ say, as shapes drawn do', async ({
    page,
  }) => {
    await openThings(page);
    await page.keyboard.press('m');
    for (const thing of ['subject', 'sky'] as const) {
      await finder(page, thing).click();
      await edgeThere(page);
      await keepMask(page, thing);
      await undo(page);
    }
    for (const [how, keys, button] of [
      ['or', ['Shift'], 'add'],
      ['less', ['Alt'], 'subtract'],
      ['and', ['Shift', 'Alt'], 'intersect'],
    ] as const) {
      await finder(page, 'subject').click();
      await edgeThere(page);
      await finder(page, 'sky').click({ modifiers: [...keys] });
      await expect(title(page)).toHaveText('Selection');
      await edgeThere(page);
      await keepMask(page, `keys ${how}`);
      expect(await isMade(page, `keys ${how}`, 'subject', how, 'sky')).toBe(
        true,
      );
      await undo(page);
      await page.locator(`[data-change="${button}"]`).click();
      await finder(page, 'sky').click();
      await expect(title(page)).toHaveText('Selection');
      await edgeThere(page);
      await keepMask(page, `button ${how}`);
      expect(await isMade(page, `button ${how}`, 'subject', how, 'sky')).toBe(
        true,
      );
      await undo(page);
      await undo(page);
      await page.locator('[data-change="replace"]').click();
    }
  });

  test('from the photo’s features too; what isn’t there is said, and nothing changes', async ({
    page,
  }) => {
    await openThings(page);
    await page.locator('[data-feature="select-subject"]').click();
    await expectTitle(page, 'Subject');
    await call(page, 'new_canvas', {
      width: 300,
      height: 200,
      background: '#ffffff',
      name: 'white',
      pages: null,
      gap: null,
    });
    await settle(page);
    await page.keyboard.press('m');
    await finder(page, 'subject').click();
    await expect(page.getByText('No subject was found')).toBeVisible();
    expect(await selectedNow(page)).toBeUndefined();
    expect(await photoSteps(page)).toBe(false);
  });
});

test.describe('its models', () => {
  test('are asked for first, come with a bar, and what was pressed goes on by itself', async ({
    page,
  }) => {
    const downloads = await standInDownloads(page);
    await openThings(page, { items: [] });
    await page.keyboard.press('m');
    await finder(page, 'sky').click();
    const card = modelsCard(page);
    await expect(card).toHaveAttribute('data-models-card', 'missing');
    // The catalog's 176 MB, as Settings writes it.
    await expect(card).toContainText('167.8 MB');
    await takeFinder(page, 'select-object');
    await expect(card).toHaveAttribute('data-models-card', 'missing');
    await expect(card).toContainText('148.4 MB');
    await press(page, THINGS.ball.at);
    expect(await downloads.asked()).toBe(0);

    await page.keyboard.press('m');
    await finder(page, 'sky').click();
    await card.getByRole('button', { name: 'Download' }).click();
    await expect(card).toHaveAttribute('data-models-card', 'getting');
    await downloads.come(0.25);
    await expect(card).toContainText('42.0 MB of 167.8 MB');
    // The same in Settings.
    await ui(page).topBar.getByRole('button', { name: 'Settings' }).click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await settings.getByRole('tab', { name: /On this device/ }).click();
    await expect(settings).toContainText('42.0 MB of 167.8 MB');
    await page.keyboard.press('Escape');
    await expect(settings).toHaveCount(0);
    // Other work goes on meanwhile.
    await downloads.come(1);
    await expectTitle(page, 'Sky');
    await expect(card).toHaveCount(0);
    expect((await maskOf(page))?.box).toEqual([0, 0, 600, 200]);
    await undo(page);
    expect(await selectedNow(page)).toBeUndefined();
    // On this device from now on.
    const asked = await downloads.asked();
    await finder(page, 'sky').click();
    await expectTitle(page, 'Sky');
    expect(await downloads.asked()).toBe(asked);
  });

  test('come though the person went on to something else, which is said, and nothing is selected by itself', async ({
    page,
  }) => {
    const downloads = await standInDownloads(page);
    await openThings(page, { items: [] });
    await page.keyboard.press('m');
    await finder(page, 'sky').click();
    await modelsCard(page).getByRole('button', { name: 'Download' }).click();
    await downloads.come(0.1);
    // Something drawn meanwhile: that is the selection now.
    await pull(page, [
      await onScreen(page, THINGS_SIZE, [300, 20]),
      await onScreen(page, THINGS_SIZE, [340, 50]),
    ]);
    await expectTitle(page, 'Rectangle');
    await downloads.come(1);
    await expect(page.getByText('Ready to find the sky')).toBeVisible();
    await page.waitForTimeout(500);
    expect((await selectedNow(page))?.shapes).toBe('rect');

    // For a tool, put down before they came.
    await downloads.come(0);
    await takeFinder(page, 'depth-range');
    await modelsCard(page).getByRole('button', { name: 'Download' }).click();
    await expect.poll(downloads.asked).toBe(2);
    await page.keyboard.press('Escape');
    await downloads.come(1);
    await expect(page.getByText('Ready to select by depth')).toBeVisible();
    expect((await selectedNow(page))?.shapes).toBe('rect');
  });

  test('come though another photo was gone on to: said, and nothing is selected on either', async ({
    page,
  }) => {
    const downloads = await standInDownloads(page);
    await openThings(page, { items: [] });
    await page.keyboard.press('m');
    await finder(page, 'sky').click();
    const card = modelsCard(page);
    await card.getByRole('button', { name: 'Download' }).click();
    await downloads.come(0.2);
    await expect(card).toContainText('of 167.8 MB');
    await blank(page, 300, 200);
    await settle(page);
    // It wasn't stopped: the rest of the same file comes.
    await downloads.come(1);
    await expect(page.getByText('Ready to find the sky')).toBeVisible();
    expect(await downloads.asked()).toBe(1);
    await page.waitForTimeout(500);
    expect(await selectedOnEach(page)).toEqual([false, false]);
    await expect(undoOn(page)).toBeDisabled();
  });

  test('stopped, without a network, or with no room on the disk: said, and nothing else happens', async ({
    page,
  }) => {
    const downloads = await standInDownloads(page);
    await openThings(page, { items: [] });
    await page.keyboard.press('m');
    const card = modelsCard(page);
    await finder(page, 'sky').click();
    await card.getByRole('button', { name: 'Download' }).click();
    await downloads.come(0.5);
    await card.getByRole('button', { name: 'Stop' }).click();
    await expect(card).toHaveCount(0);
    expect(await downloads.asked()).toBe(1);

    await downloads.set({ gone: true });
    await finder(page, 'sky').click();
    await card.getByRole('button', { name: 'Download' }).click();
    await expect(card).toContainText('Check the connection and try again.');
    await downloads.set({ gone: false, full: true });
    await downloads.come(1);
    await card.getByRole('button', { name: 'Try again' }).click();
    await expect(card).toContainText('Its disk may be full.');
    const asked = await downloads.asked();
    await page.waitForTimeout(800);
    expect(await downloads.asked()).toBe(asked);
    expect(await selectedNow(page)).toBeUndefined();
    expect(await photoSteps(page)).toBe(false);

    await downloads.set({ full: false });
    await card.getByRole('button', { name: 'Try again' }).click();
    await expectTitle(page, 'Sky');
  });

  test('the cut-out’s are asked for in the same way, under its button', async ({
    page,
  }) => {
    const downloads = await standInDownloads(page);
    await openThings(page, { items: [] });
    const cut = ui(page).column.getByRole('button', {
      name: 'Cut out the subject',
    });
    await cut.click();
    const card = modelsCard(page);
    await expect(card).toHaveAttribute('data-models-card', 'missing');
    expect(await downloads.asked()).toBe(0);
    await card.getByRole('button', { name: 'Close' }).click();
    await expect(card).toHaveCount(0);
    await cut.click();
    await card.getByRole('button', { name: 'Download' }).click();
    await downloads.come(1);
    await expect(
      ui(page).column.getByRole('button', {
        name: 'Bring the background back',
      }),
    ).toBeVisible();
  });
});

test.describe('while it is looked for', () => {
  const HOLD = { sky: 2500, encoder: 2500 };

  test('it says what, the photo is worked on, and stopped it is as it was', async ({
    page,
  }) => {
    const { runs, ended } = await openThings(page, { hold: HOLD });
    await page.keyboard.press('m');
    await finder(page, 'sky').click();
    await expect(finding(page)).toContainText('Finding the sky…');
    const zoom = () =>
      page
        .locator('[data-stage]')
        .first()
        .evaluate((stage) => (stage as HTMLElement).dataset.zoom);
    const before = await zoom();
    await page.keyboard.press(`${MOD}+=`);
    await expect.poll(zoom).not.toBe(before);
    const since = Date.now();
    await finding(page).getByRole('button', { name: 'Stop' }).click();
    await expect(finding(page)).toHaveCount(0);
    expect(Date.now() - since).toBeLessThan(200);
    // The answer comes all the same, and is no edit.
    await expect.poll(() => ended.sky).toBe(1);
    await page.waitForTimeout(300);
    expect(await selectedNow(page)).toBeUndefined();
    expect(await photoSteps(page)).toBe(false);
    // Pressed again, it is there, and no model runs for it.
    await finder(page, 'sky').click();
    await expectTitle(page, 'Sky');
    expect(runs.sky).toBe(1);
  });

  test('stopped and pressed again at once, the same run goes on; something else waits for it', async ({
    page,
  }) => {
    const { runs } = await openThings(page, { hold: HOLD });
    await page.keyboard.press('m');
    await finder(page, 'sky').click();
    await expect.poll(() => runs.sky).toBe(1);
    await page.keyboard.press('Escape');
    await finder(page, 'subject').click();
    await expect(finding(page)).toContainText(
      'Waiting for the last search to finish…',
    );
    await finder(page, 'sky').click();
    await expect(finding(page)).toContainText('Finding the sky…');
    await expectTitle(page, 'Sky');
    expect([runs.sky, runs.subject]).toEqual([1, 0]);
  });

  test('a value changed meanwhile: it is found in the photo as it is then', async ({
    page,
  }) => {
    const { runs } = await openThings(page, { hold: HOLD });
    await page.keyboard.press('m');
    await finder(page, 'sky').click();
    await expect.poll(() => runs.sky).toBe(1);
    await addLayer(page, 'layer:adjust', { exposure: 1 });
    // Again, in the photo as it was changed, once the first is over.
    await expect.poll(() => runs.sky, { timeout: 15_000 }).toBe(2);
    await expectTitle(page, 'Sky');
    expect(runs.sky).toBe(2);
    await expect(finding(page)).toHaveCount(0);
  });

  test('Undo meanwhile takes back the edit before, and the answer changes nothing, nor what Redo has', async ({
    page,
  }) => {
    const { runs, ended } = await openThings(page, { hold: HOLD });
    await page.keyboard.press('m');
    await pull(page, [
      await onScreen(page, THINGS_SIZE, [300, 20]),
      await onScreen(page, THINGS_SIZE, [340, 50]),
    ]);
    await edgeThere(page);
    await finder(page, 'sky').click();
    await expect.poll(() => runs.sky).toBe(1);
    await undo(page);
    await expect(finding(page)).toHaveCount(0);
    await expect.poll(() => ended.sky).toBe(1);
    await page.waitForTimeout(300);
    expect(await selectedNow(page)).toBeUndefined();
    await page.keyboard.press(`Shift+${MOD}+z`);
    expect((await selectedNow(page))?.shapes).toBe('rect');
  });

  test('another photo is gone on to, and nothing is selected on either', async ({
    page,
  }) => {
    const { runs, ended } = await openThings(page, { hold: HOLD });
    await page.keyboard.press('m');
    await finder(page, 'sky').click();
    await expect.poll(() => runs.sky).toBe(1);
    await call(page, 'new_canvas', {
      width: 300,
      height: 200,
      background: '#8899aa',
      name: 'another',
      pages: null,
      gap: null,
    });
    await expect(finding(page)).toHaveCount(0);
    await expect.poll(() => ended.sky).toBe(1);
    await page.waitForTimeout(300);
    expect(await selectedOnEach(page)).toEqual([false, false]);
  });
});

/** Whether anything is selected, on each open photo. */
async function selectedOnEach(page: Page) {
  const { photos } = (await call(page, 'list_photos')) as {
    photos: { photoId: string }[];
  };
  const selected: boolean[] = [];
  for (const { photoId } of photos) {
    const photo = (await call(page, 'get_photo', {
      photoId,
      detail: null,
    })) as { area?: unknown };
    selected.push(!!photo.area);
  }
  return selected;
}

test.describe('a thing', () => {
  test('pressed or boxed is that thing, on what is selected too; its part, middle and whole are the model’s', async ({
    page,
  }) => {
    const { runs } = await openThings(page);
    await takeFinder(page, 'select-object');
    await readThere(page);
    for (const [thing, at] of [
      ['shirt', THINGS.shirt.at],
      ['ball', THINGS.ball.at],
      ['box', THINGS.box.at],
    ] as const) {
      await picks(page, () => press(page, at));
      await expectTitle(page, 'Object');
      const mask = await maskOf(page);
      for (const [i, side] of THINGS[thing].part.entries()) {
        expect(
          Math.abs((mask?.box?.[i] ?? 0) - side),
          `${thing} ${mask?.box}`,
        ).toBeLessThanOrEqual(4);
      }
    }
    expect(runs.encoder).toBe(1);

    // The shirt, then who wears it: no model looks again.
    await picks(page, () => press(page, THINGS.shirt.at));
    const asks = runs.decoder;
    const takes = ui(page).column.getByRole('group', {
      name: 'How much of it',
    });
    await expect(takes.getByRole('button', { name: 'Part' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const widths: number[] = [(await maskOf(page))?.box?.[2] ?? 0];
    for (const take of ['Middle', 'Whole']) {
      await takes.getByRole('button', { name: take }).click();
      await expect
        .poll(async () => (await maskOf(page))?.box?.[2])
        .toBeGreaterThan(widths[widths.length - 1] + 4);
      widths.push((await maskOf(page))?.box?.[2] ?? 0);
    }
    expect(runs.decoder).toBe(asks);
    // One undo for all of it.
    await undo(page);
    await expect
      .poll(async () => (await maskOf(page))?.box?.[2])
      .toBe(widths[0]);

    // Boxed round, over what is selected: what is in the box.
    const corners = [
      await onScreen(page, THINGS_SIZE, [370, 205]),
      await onScreen(page, THINGS_SIZE, [510, 350]),
    ];
    await picks(page, () => pull(page, corners));
    const boxed = await maskOf(page, [THINGS.ball.at, THINGS.shirt.at]);
    expect(boxed?.values).toEqual([255, 0]);

    // Nothing where nothing is.
    await press(page, THINGS.nowhere);
    await expect(page.getByText('Nothing was found there')).toBeVisible();
    expect((await maskOf(page))?.digest).toBe(boxed?.digest);
  });

  test('is the one under the pointer at 800%, cropped, turned and straightened, and on artboards', async ({
    page,
  }) => {
    await openThings(page);
    await takeFinder(page, 'select-object');
    await readThere(page);
    // The ball's edge, large: the pixel pressed is in what is picked.
    const edge: XY = [THINGS.ball.at[0] - 56, THINGS.ball.at[1]];
    const at = await onScreen(page, THINGS_SIZE, edge);
    await page.mouse.move(...at);
    for (let i = 0; i < 40; i++) {
      const zoom = await page
        .locator('[data-stage]')
        .first()
        .evaluate((stage) => Number((stage as HTMLElement).dataset.zoom));
      if (zoom >= 8) break;
      await page.keyboard.down(MOD);
      await page.mouse.wheel(0, -120);
      await page.keyboard.up(MOD);
      await page.waitForTimeout(30);
    }
    await press(page, edge);
    await expectTitle(page, 'Object');
    expect((await maskOf(page, [edge, THINGS.ball.at]))?.values).toEqual([
      255, 255,
    ]);
    await page.keyboard.press(`${MOD}+0`);
    await page.keyboard.press(`${MOD}+d`);

    // Cropped to the right half, then turned 90° and straightened.
    await addLayer(page, 'layer:crop', {
      area: { x: 0.5, y: 0, width: 0.5, height: 1 },
    });
    await settle(page);
    await readThere(page);
    const size: XY = [300, 400];
    await press(page, [THINGS.ball.at[0] - 300, THINGS.ball.at[1]], size);
    await expectTitle(page, 'Object');
    await edgeThere(page);
    const [left, top, width] = (await maskOf(page))?.box ?? [0, 0, 0];
    expect(Math.abs(left - 80)).toBeLessThanOrEqual(4);
    expect(Math.abs(top - 220)).toBeLessThanOrEqual(4);
    expect(Math.abs(width - 120)).toBeLessThanOrEqual(8);
    await page.keyboard.press(`${MOD}+d`);
    await addLayer(page, 'layer:transform', { rotate: 90, angle: 4 });
    await settle(page);
    await readThere(page);
    // Where the ball went, by its color.
    const pressBlue = async () => {
      const [x, y] = await blueIn(page);
      const room = await photoBox(page);
      await page.mouse.click(
        room.left + x * room.width,
        room.top + y * room.height,
      );
      await expectTitle(page, 'Object');
      await edgeThere(page);
      const { width = 1, height = 1 } = (await maskOf(page)) ?? {};
      const mask = await maskOf(page, [
        [x * width, y * height],
        [width - 3, 3],
      ]);
      expect(mask?.values).toEqual([255, 0]);
      return mask?.box ?? [0, 0, 0, 0];
    };
    const [, , wide, high] = await pressBlue();
    expect(Math.abs(wide - high)).toBeLessThanOrEqual(6);

    // Two artboards, the ball on the second.
    await call(page, 'new_canvas', {
      width: 300,
      height: 200,
      background: '#ffffff',
      name: 'two',
      pages: 2,
      gap: 40,
    });
    await addLayer(page, 'layer:shape', {
      shape: 'ellipse',
      fill: '#283cc8',
      strokeWidth: 0,
      placement: { x: 0.7, y: 0.3, width: 0.15, height: 0.4, rotation: 0 },
    });
    await settle(page);
    await page.keyboard.press('m');
    await takeFinder(page, 'select-object');
    await readThere(page);
    const [left2] = await pressBlue();
    expect(left2).toBeGreaterThan(340);
  });
});

/** The middle of what is blue in the photo as it comes out, 0–1. */
async function blueIn(page: Page): Promise<[number, number]> {
  const grid = Array.from({ length: 40 * 40 }, (_, i) => ({
    x: ((i % 40) + 0.5) / 40,
    y: (Math.floor(i / 40) + 0.5) / 40,
  }));
  const { samples } = (await call(page, 'sample', {
    photoId: null,
    points: grid,
    size: null,
    region: null,
    upTo: null,
  })) as { samples: { hex: string }[] };
  const blue = grid.filter((_, i) => {
    const value = Number.parseInt(samples[i].hex.slice(1, 7), 16);
    return (value & 255) > 150 && value >> 16 < 90;
  });
  if (!blue.length) throw new Error('No blue is in the photo.');
  const mean = (of: (at: { x: number; y: number }) => number) =>
    blue.reduce((sum, at) => sum + of(at), 0) / blue.length;
  return [mean(({ x }) => x), mean(({ y }) => y)];
}
