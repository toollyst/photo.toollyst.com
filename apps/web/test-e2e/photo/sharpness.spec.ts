import type { Page } from '@playwright/test';
import {
  dragSlider,
  fill,
  numberOf,
  open,
  panelOf,
  undoOnce,
} from '../color/develop';
import { call, exported } from '../engine/agent';
import { roomPhoto, stepsOf, valuesOf } from '../engine/develop';
import { roughPhoto } from '../engine/models/noise';
import { expect, notBusy, settle, test, ui } from '../fixtures';
import { openGroup, openValues, pickStep } from '../screens/column';
import {
  add,
  at100,
  goTo100,
  keepStage,
  offBy,
  openDetails,
  pan,
  photoBox,
} from './detail';

/*
 * Sharpness in the develop panel (docs/build/items/S-14.md): judged at
 * 100 %, where a drag shows the photo's own pixels, and the edges Masking
 * keeps to, shown black and white.
 */

const idle = (page: Page) =>
  notBusy(page, {
    timeout: 60_000,
  });

const level = (page: Page) =>
  ui(page).editor.getByRole('toolbar', { name: 'Zoom' });

const edges = (page: Page) =>
  page.locator('[data-clipping-marks="edges"]:visible');

const edgesButton = (page: Page) =>
  ui(page).column.getByRole('button', { name: 'Show the edges' });

/** Keeps what the stage shows once it no longer changes. */
async function drawn(page: Page, name: string) {
  await expect
    .poll(
      async () => {
        await keepStage(page, `${name}?`);
        await page.waitForTimeout(150);
        await keepStage(page, name);
        return (await offBy(page, `${name}?`, name)).mean;
      },
      { timeout: 20_000 },
    )
    .toBe(0);
}

/** How far what the stage shows now is from a picture of it kept before: the mean, of 255. */
async function offFrom(page: Page, name: string) {
  await keepStage(page, 'now');
  return (await offBy(page, name, 'now')).mean;
}

test.describe('View at 100%', () => {
  test('brings what is looked at to 100 %, and goes back to where it was; the keyboard too', async ({
    page,
  }) => {
    await page.goto('/');
    await open(page, roughPhoto(3000, 2000));
    await openGroup(page, 'Sharpness');
    const fit = await photoBox(page);
    await at100(page).click();
    await expect(level(page)).toContainText('100%');
    const large = await photoBox(page);
    expect(large.width).toBeCloseTo(3000, 0);
    // The middle stays in the middle.
    const middle = (box: typeof fit) => [
      box.x + box.width / 2,
      box.y + box.height / 2,
    ];
    for (const [i, at] of middle(large).entries()) {
      expect(Math.abs(at - middle(fit)[i])).toBeLessThan(20);
    }
    await at100(page).press('Enter');
    await expect.poll(() => photoBox(page)).toEqual(fit);

    // From closer in and moved: there again after.
    await page.keyboard.press('ControlOrMeta+=');
    await page.keyboard.press('ControlOrMeta+=');
    await page.keyboard.press('ControlOrMeta+=');
    await pan(page, -90, -60);
    await settle(page);
    const close = await photoBox(page);
    expect(close.width).toBeLessThan(3000);
    await at100(page).click();
    await expect(level(page)).toContainText('100%');
    await openGroup(page, 'Noise');
    await expect(at100(page, 'Noise')).toHaveAttribute('aria-pressed', 'true');
    await at100(page, 'Noise').click();
    await expect.poll(() => photoBox(page)).toEqual(close);
  });

  test('is off for a photo that fits at 100 % already', async ({ page }) => {
    await page.goto('/');
    await open(page, roomPhoto());
    await openGroup(page, 'Sharpness');
    await expect(level(page)).toContainText('100%');
    await expect(at100(page)).toBeDisabled();
  });
});

test.describe('at 100 %, dragged', () => {
  test.describe.configure({ timeout: 120_000 });

  const EVERY: [string, Record<string, unknown>][] = [
    ['layer:adjust', { exposure: 10, saturation: 10 }],
    ['layer:tone', { shadows: 30, highlights: -30 }],
    ['layer:presence', { clarity: 20, texture: 20 }],
    ['layer:curve', { highlights: -10 }],
    ['layer:mixer', { blueSaturation: 30 }],
    ['layer:color-grading', { shadowsHue: 220, shadowsSaturation: 20 }],
    ['layer:vignette', { amount: 40 }],
    ['layer:grain', { amount: 20 }],
  ];
  // The large one is as a camera's; the others only as large as has a copy.
  for (const { name, of, group, size, over } of [
    { name: 'sharpening on 24 MP', of: 'Sharpening', size: [6000, 4000] },
    { name: 'luminance noise', of: 'Luminance', group: 'Noise' },
    { name: 'grain', of: 'Grain', group: 'Effects' },
    { name: 'sharpening under every value', of: 'Sharpening', over: EVERY },
  ] as {
    name: string;
    of: string;
    group?: string;
    size?: [number, number];
    over?: typeof EVERY;
  }[]) {
    test(`${name}: the photo’s own pixels show, in the drag and till it is done`, async ({
      page,
    }) => {
      await page.goto('/');
      await open(page, roughPhoto(...(size ?? [3000, 2000])));
      // A layer under them all, so the stage has the engine's pixels.
      await add(page, 'layer:transform', { flipH: true });
      for (const [toolId, values] of over ?? [])
        await add(page, toolId, values);
      await openValues(page);
      await goTo100(page, 'Sharpness');
      await openGroup(page, group ?? 'Sharpness');
      await idle(page);
      await drawn(page, 'before');
      await dragSlider(page, of, 0.5);
      await idle(page);
      await drawn(page, 'finished');
      expect((await offBy(page, 'before', 'finished')).mean).toBeGreaterThan(2);
      await undoOnce(page);
      await expect
        .poll(() => offFrom(page, 'before'), { timeout: 20_000 })
        .toBe(0);
      await idle(page);

      // Dragged there again: the same picture while it is held, not a
      // smaller copy of it, and none other till it is done.
      await dragSlider(page, of, 0.5, { up: false });
      await expect
        .poll(() => offFrom(page, 'finished'), { timeout: 20_000 })
        .toBeLessThan(1);
      await page.mouse.up();
      const off: number[] = [];
      do off.push(await offFrom(page, 'finished'));
      while (await page.locator('[aria-busy="true"]').count());
      expect(Math.max(...off)).toBeLessThan(1);
      await expect(panelOf(page).locator('[data-soft]')).toHaveCount(0);

      // The view moved before the photo is done again: there too.
      await dragSlider(page, of, 0.3, { up: false });
      await expect
        .poll(() => offFrom(page, 'finished'), { timeout: 20_000 })
        .toBeGreaterThan(1);
      await page.mouse.up();
      await pan(page, -200, -120);
      const meanwhile: string[] = [];
      while (await page.locator('[aria-busy="true"]').count()) {
        meanwhile.push(`moved ${meanwhile.length % 8}`);
        await keepStage(page, meanwhile[meanwhile.length - 1]);
        await page.waitForTimeout(100);
      }
      await drawn(page, 'moved');
      const last = meanwhile.at(-1);
      if (last) expect((await offBy(page, last, 'moved')).mean).toBeLessThan(1);
    });
  }

  test('under a text, a mask or Dehaze it says what keeps it soft', async ({
    page,
  }) => {
    await page.goto('/');
    await open(page, roughPhoto(3000, 2000));
    await openGroup(page, 'Sharpness');
    const said = panelOf(page).locator('[data-soft]');
    const { layerId: text } = (await call(page, 'add_layer', {
      photoId: null,
      toolId: 'layer:text',
      values: { text: 'Hello' },
      layerId: null,
    })) as { layerId: string };
    await call(page, 'select', { photoId: null, id: 'source', same: null });
    // Only where it matters.
    await expect(said).toHaveCount(0);
    await goTo100(page);
    await expect(said).toContainText('Text is over it');
    await call(page, 'remove', { photoId: null, id: text });
    await expect(said).toHaveCount(0);
    // Its own sharpening is under what is laid over it since.
    await fill(page, 'Sharpening', 30);
    const masked = await add(page, 'layer:adjust', {
      exposure: 10,
      mask: 'linear',
    });
    await expect(said).toContainText('has a mask');
    await call(page, 'remove', { photoId: null, id: masked });
    await openGroup(page, 'Effects');
    await fill(page, 'Dehaze', 20);
    await expect(said).toContainText('Dehaze');
    await fill(page, 'Dehaze', 0);
    await expect(said).toHaveCount(0);
  });
});

test.describe('Masking', () => {
  test('dragged with ⌥ shows the edges it keeps to, and what is sharpened is within them', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.goto('/');
    await open(page, roughPhoto(3000, 2000));
    await add(page, 'layer:transform', { flipH: true });
    await goTo100(page);
    await openDetails(page, 'Sharpening details');
    await idle(page);
    await drawn(page, 'none');
    await expect(edges(page)).toHaveCount(0);
    await dragSlider(page, 'Masking', 0.3, { up: false });
    await expect(edges(page)).toHaveCount(0);
    await page.keyboard.down('Alt');
    await expect(edges(page)).toBeVisible();
    await page.keyboard.up('Alt');
    await expect(edges(page)).toHaveCount(0);
    await page.mouse.up();

    await fill(page, 'Masking', 40);
    await fill(page, 'Sharpening', 200);
    await idle(page);
    await drawn(page, 'sharp');
    await edgesButton(page).click();
    await expect(edges(page)).toBeVisible();
    // Every pixel that changed is one the mask isn't black at.
    await expect
      .poll(() =>
        page.evaluate(() => {
          type Kept = { __stage: Record<string, ImageData> };
          const { none, sharp } = (window as unknown as Kept).__stage;
          const marks = document.querySelector<HTMLCanvasElement>(
            '[data-clipping-marks="edges"]',
          );
          const stage = document.querySelector<HTMLCanvasElement>(
            '[data-stage] canvas[role="img"]',
          );
          if (!marks || !stage) return null;
          const canvas = new OffscreenCanvas(none.width, none.height);
          const context = canvas.getContext('2d');
          if (!context) return null;
          context.imageSmoothingEnabled = false;
          const [a, b] = [marks, stage].map((e) => e.getBoundingClientRect());
          context.drawImage(marks, a.x - b.x, a.y - b.y, a.width, a.height);
          const mask = context.getImageData(0, 0, none.width, none.height).data;
          let changed = 0;
          let outside = 0;
          let white = 0;
          for (let i = 0; i < mask.length; i += 4) {
            if (mask[i] > 200) white++;
            if (
              none.data[i] === sharp.data[i] &&
              none.data[i + 1] === sharp.data[i + 1] &&
              none.data[i + 2] === sharp.data[i + 2]
            ) {
              continue;
            }
            changed++;
            if (!mask[i]) outside++;
          }
          return { some: changed > 1000 && white > 1000, outside };
        }),
      )
      .toEqual({ some: true, outside: 0 });
  });

  test('by its button, for a finger and the keys: off with its group, another layer, and on a layer laid over', async ({
    page,
  }) => {
    await page.goto('/');
    await open(page, roughPhoto(1200, 800));
    await openGroup(page, 'Sharpness');
    await openDetails(page, 'Sharpening details');
    await edgesButton(page).press('Enter');
    await expect(edgesButton(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(edges(page)).toBeVisible();
    // Dragged with it on, it stays.
    await dragSlider(page, 'Masking', 0.5);
    await expect(edges(page)).toBeVisible();
    const heading = panelOf(page).getByRole('button', { name: /^Sharpness/ });
    await heading.click();
    await expect(edges(page)).toHaveCount(0);
    await heading.click();
    await expect(edgesButton(page)).toHaveAttribute('aria-pressed', 'false');

    // One laid over the photo has the same, and Masking only once.
    await fill(page, 'Sharpening', 50);
    const laid = await add(page, 'layer:sharpen', { masking: 50 });
    await pickStep(page, laid);
    const { column } = ui(page);
    await expect(
      column.getByRole('spinbutton', { name: 'Masking', exact: true }),
    ).toHaveCount(1);
    await expect(
      column.getByRole('button', { name: 'View at 100%' }),
    ).toBeVisible();
    await edgesButton(page).click();
    await expect(edges(page)).toBeVisible();
    await call(page, 'select', { photoId: null, id: 'source', same: null });
    await expect(edges(page)).toHaveCount(0);
  });
});

test('a drag is one undo, the values start where the panel says, and put back the file is as opened', async ({
  page,
}) => {
  await page.goto('/');
  await open(page, roughPhoto(600, 400));
  const opened = await exported(page);
  await openGroup(page, 'Sharpness');
  await dragSlider(page, 'Sharpening', 0.4);
  expect(await valuesOf(page, 'layer:sharpen')).toMatchObject({ detail: 25 });
  await expect.poll(async () => (await stepsOf(page)).length).toBe(1);
  await undoOnce(page);
  await expect.poll(async () => (await stepsOf(page)).length).toBe(0);
  await expect(numberOf(page, 'Sharpening')).toHaveValue('0');

  await openGroup(page, 'Noise');
  await fill(page, 'Luminance', 30);
  // Its layer's color starts at 25: here none of it, until it is moved.
  expect(await valuesOf(page, 'layer:noise-reduction')).toMatchObject({
    luminance: 30,
    color: 0,
  });
  await openGroup(page, 'Effects');
  await fill(page, 'Grain', 20);
  await openGroup(page, 'Light');
  await fill(page, 'Exposure', 10);
  await openGroup(page, 'Sharpness');
  await fill(page, 'Sharpening', 60);
  expect((await stepsOf(page)).map(({ toolId }) => toolId)).toEqual([
    'layer:noise-reduction',
    'layer:sharpen',
    'layer:adjust',
    'layer:grain',
  ]);
  await panelOf(page).getByRole('button', { name: 'Reset values' }).click();
  await expect.poll(async () => (await stepsOf(page)).length).toBe(0);
  expect((await exported(page)).bytes.equals(opened.bytes)).toBe(true);
});
