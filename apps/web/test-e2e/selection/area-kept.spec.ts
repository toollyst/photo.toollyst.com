import type { Page } from '@playwright/test';
import { call, exported, pasteFile, start } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import {
  areaStage,
  blank,
  onScreen,
  pull,
  take,
  title,
  type XY,
} from './area-draw';
import { edgeThere, maskOf, selectArea, selectedNow } from './selection';

/*
 * What is selected stays with the photo (docs/build/items/S-20.md): on the
 * same pixels as the crop changes, through Undo and Redo without the photo
 * being worked out again, in the work opened again and in its file.
 */

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const SIZE: XY = [600, 400];
const at = (page: Page, x: number, y: number) => onScreen(page, SIZE, [x, y]);

async function small(page: Page) {
  await start(page);
  await blank(page, ...SIZE);
  await expect(ui(page).stage).toBeVisible();
}

test('drawn, cropped and uncropped, a rectangle is the same pixels', async ({
  page,
}) => {
  await small(page);
  await take(page, 'm');
  await pull(page, [await at(page, 201, 101), await at(page, 333, 211)]);
  const drawn = await maskOf(page);
  expect(drawn?.box).toEqual([201, 101, 133, 111]);
  const crop = (await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:crop',
    values: { area: { x: 100 / 600, y: 0, width: 0.5, height: 1 } },
    layerId: null,
  })) as { stepId: string };
  const cut = await maskOf(page);
  expect(cut?.width).toBe(300);
  expect(cut?.box).toEqual([101, 101, 133, 111]);
  expect(cut?.between).toBe(0);
  await call(page, 'set_values', {
    photoId: null,
    stepId: crop.stepId,
    values: null,
    props: { 'layer.area': { x: 0, y: 0, width: 1, height: 1 } },
  });
  expect((await maskOf(page))?.digest).toBe(drawn?.digest);
});

test('six things done and undone, one by one: each mask again, and the photo never worked out anew', async ({
  page,
}) => {
  await small(page);
  await take(page, 'm');
  const masks: (string | undefined)[] = [(await maskOf(page))?.digest];
  const note = async () => masks.push((await maskOf(page))?.digest);
  await pull(page, [await at(page, 100, 100), await at(page, 220, 200)]);
  await note();
  await pull(page, [await at(page, 150, 150), await at(page, 190, 170)]);
  await note();
  await page.keyboard.down('Shift');
  await pull(page, [await at(page, 300, 100), await at(page, 420, 260)]);
  await page.keyboard.up('Shift');
  await note();
  await take(page, 'Shift+M');
  await page.keyboard.down('Alt');
  await pull(page, [await at(page, 320, 120), await at(page, 380, 200)]);
  await page.keyboard.up('Alt');
  await note();
  await page.keyboard.press(`Shift+${MOD}+i`);
  await note();
  await pull(page, [await at(page, 20, 300), await at(page, 40, 320)]);
  await note();
  expect(new Set(masks).size).toBe(7);

  // Any sign of the photo being worked out again.
  await page.evaluate(() => {
    const stage = document.querySelector('[data-stage]');
    const seen = { busy: 0 };
    Object.assign(window, { __busy: seen });
    if (!stage) return;
    new MutationObserver(() => {
      if (stage.getAttribute('aria-busy') === 'true') seen.busy++;
    }).observe(stage, { attributes: true, attributeFilter: ['aria-busy'] });
  });
  for (let i = 5; i >= 0; i--) {
    await page.keyboard.press(`${MOD}+z`);
    expect((await maskOf(page))?.digest, `undone to ${i}`).toBe(masks[i]);
  }
  for (let i = 1; i <= 6; i++) {
    await page.keyboard.press(`Shift+${MOD}+z`);
    expect((await maskOf(page))?.digest, `redone to ${i}`).toBe(masks[i]);
  }
  expect(
    await page.evaluate(
      () => (window as unknown as { __busy: { busy: number } }).__busy.busy,
    ),
  ).toBe(0);
});

test('a hand’s and an agent’s of the same points are the same mask, and an agent reads the hand’s', async ({
  page,
}) => {
  await small(page);
  // At a place no pixel's middle: the polygon is where it was pressed.
  await take(page, 'Shift+L');
  const corners: XY[] = [
    [100, 60],
    [301, 88],
    [250, 260],
    [90, 231],
  ];
  for (const [x, y] of corners) {
    await page.mouse.click(...(await at(page, x, y)));
  }
  await page.keyboard.press('Enter');
  const mine = await maskOf(page);
  expect((await selectedNow(page))?.shapes).toBe('lasso');
  await selectArea(page, {
    kind: 'lasso',
    xy: corners.flatMap(([x, y]) => [(x + 0.5) / 600, (y + 0.5) / 400]),
  });
  expect((await maskOf(page))?.digest).toBe(mine?.digest);

  // What an agent selects, the hand adds to and moves.
  await selectArea(page, { kind: 'rect', xy: [0.1, 0.1, 0.1, 0.1] });
  await take(page, 'm');
  await page.keyboard.down('Shift');
  await pull(page, [await at(page, 300, 300), await at(page, 339, 319)]);
  await page.keyboard.up('Shift');
  await page.keyboard.press('Shift+ArrowRight');
  const both = await maskOf(page);
  expect(both?.all).toBe(60 * 40 + 40 * 20);
  expect(both?.box?.slice(0, 2)).toEqual([70, 40]);
});

test.describe('on a disk', () => {
  // A private window's room follows the machine's memory: on a small one it
  // is less than the system keeps free, and no project file opens.
  test.use({ diskProfile: true });

  test('the work opened again and its project file have what was selected', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await small(page);
    await take(page, 'Shift+M');
    await ui(page).column.getByRole('switch', { name: 'Smooth edge' }).click();
    await pull(page, [await at(page, -30, 50), await at(page, 200, 180)]);
    await take(page, 'l');
    await page.keyboard.down('Shift');
    await pull(page, [
      await at(page, 300, 100),
      await at(page, 420, 130),
      await at(page, 350, 280),
    ]);
    await page.keyboard.up('Shift');
    const drawn = await maskOf(page);
    expect(drawn?.between).toBe(0);
    const project = await exported(page, { format: 'project' });

    // Kept once it rests, then the address opens it again.
    await page.waitForTimeout(1500);
    await page.reload();
    await page.waitForFunction(() => '__photoE2E' in window);
    await expect(ui(page).stage).toBeVisible();
    await expect(title(page)).toHaveText('Selection');
    await edgeThere(page);
    expect((await maskOf(page))?.digest).toBe(drawn?.digest);
    await expect(areaStage(page)).toHaveCount(0);

    await call(page, 'close_photo', { photoId: null });
    await pasteFile(page, {
      name: 'area.toollyst',
      mimeType: '',
      buffer: project.bytes,
    });
    await expect(ui(page).stage).toBeVisible();
    await expect(title(page)).toHaveText('Selection');
    expect((await maskOf(page))?.digest).toBe(drawn?.digest);
  });

  test('drawn, then the photo cropped small inside it: whole in the work opened again and in its file', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await small(page);
    await take(page, 'Shift+L');
    for (const [x, y] of [
      [20, 60],
      [580, 200],
      [20, 340],
    ]) {
      await page.mouse.click(...(await at(page, x, y)));
    }
    await page.keyboard.press('Enter');
    const { stepId } = (await call(page, 'add_layer', {
      photoId: null,
      toolId: 'layer:crop',
      values: { area: { x: 0.1, y: 0, width: 0.15, height: 1 } },
      layerId: null,
    })) as { stepId: string };
    const frame = (area: Record<string, number>) =>
      call(page, 'set_values', {
        photoId: null,
        stepId,
        values: null,
        props: { 'layer.area': area },
      });
    const whole = { x: 0, y: 0, width: 1, height: 1 };
    const cut = await maskOf(page);
    expect(cut?.width).toBe(90);
    // What it is again once the crop goes, nothing read in between.
    await frame(whole);
    const back = await maskOf(page);
    expect(back?.box?.slice(0, 1)).toEqual([20]);
    expect(back?.box?.[2]).toBeGreaterThan(550);
    await page.keyboard.press(`${MOD}+z`);
    expect((await maskOf(page))?.digest).toBe(cut?.digest);
    const project = await exported(page, { format: 'project' });

    const same = async () => {
      await expect(title(page)).toHaveText('Selection · Lasso');
      expect((await maskOf(page))?.digest).toBe(cut?.digest);
      await frame(whole);
      expect((await maskOf(page))?.digest).toBe(back?.digest);
    };
    await page.waitForTimeout(1500);
    await page.reload();
    await page.waitForFunction(() => '__photoE2E' in window);
    await same();

    await call(page, 'close_photo', { photoId: null });
    await pasteFile(page, {
      name: 'area.toollyst',
      mimeType: '',
      buffer: project.bytes,
    });
    await same();
  });
});
