import type { Locator, Page } from '@playwright/test';
import { call } from './engine/agent';
import { rgbPng } from './engine/models/noise';
import { expect, notBusy, openWithPicker, settle, test, ui } from './fixtures';
import { beforeOn, compareBar, compareButton, stageOf } from './photo/compare';
import { at100, photoBox } from './photo/detail';
import { openGroup, put } from './screens/column';
import { turnView } from './screens/turned';

/*
 * 100 % is a pixel of the photo on one of the screen's
 * (docs/build/items/S-26.md): what a picture of the screen shows against
 * the photo, on screens of 1 to 3 pixels to a CSS px. The browser itself
 * has them (`--force-device-scale-factor`): one that only plays them for a
 * page lays it out, and rounds, in CSS px.
 */

/** A photo no two neighbours of which are alike: whatever lies between two of its pixels is neither. */
export function codedPhoto(width: number, height: number) {
  const stride = 1 + width * 3;
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    let at = y * stride + 1;
    for (let x = 0; x < width; x++) {
      rows[at++] = (x * 97 + y * 57) & 255;
      rows[at++] = (x * 61 + y * 113 + ((x * y) >> 3)) & 255;
      rows[at++] = (x * 131 + y * 89) & 255;
    }
  }
  return rgbPng(`coded-${width}x${height}.png`, width, height, rows);
}

/** Every layer drawn, and nothing on its way. */
export const idle = async (page: Page) => {
  await notBusy(page, {
    timeout: 60_000,
  });
  await settle(page);
};

/**
 * How many pixels of the screen are not the coded photo's own there, of a
 * piece of what is seen of `picture` clear of what floats over it: where the
 * page says that lies, a pixel to a pixel, a quarter turned or mirrored too.
 */
export async function offPhoto(page: Page, picture: Locator) {
  await idle(page);
  const { photo, seen, stage, turned } = await picture.evaluate((picture) => {
    const box = picture.closest('[data-stage-now]') ?? picture;
    const { a, b, c, d } = new DOMMatrix(getComputedStyle(box).transform);
    const turned = [a, b, c, d].map(Math.round);
    const rect = (of: Element) => {
      const { left, top, right, bottom } = of.getBoundingClientRect();
      return { left, top, right, bottom };
    };
    const photo = rect(picture);
    const seen = { ...photo };
    // What cuts it off: the stage, and its own side of that of two.
    let around = picture.parentElement;
    for (; around; around = around.parentElement) {
      if (getComputedStyle(around).overflow !== 'hidden') continue;
      const cut = rect(around);
      seen.left = Math.max(seen.left, cut.left);
      seen.top = Math.max(seen.top, cut.top);
      seen.right = Math.min(seen.right, cut.right);
      seen.bottom = Math.min(seen.bottom, cut.bottom);
      if (around.matches('[data-stage]')) {
        return { photo, seen, stage: cut, turned };
      }
    }
    throw new Error('not on the stage');
  });
  const clip = {
    x: Math.round((seen.left + seen.right) / 2 - 50),
    // Between the bar and the dock.
    y: Math.round(stage.top + (stage.bottom - stage.top) * 0.4),
    width: 100,
    height: 80,
  };
  expect(clip.x).toBeGreaterThan(seen.left);
  expect(clip.y).toBeGreaterThan(seen.top);
  expect(clip.y + clip.height).toBeLessThan(seen.bottom);
  const png = await page.screenshot({ clip, scale: 'device' });
  return page.evaluate(
    async ({ base64, clip, photo, turned }) => {
      const url = `data:image/png;base64,${base64}`;
      const picture = await createImageBitmap(await (await fetch(url)).blob());
      const { width, height } = picture;
      const context = new OffscreenCanvas(width, height).getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(picture, 0, 0);
      const { data } = context.getImageData(0, 0, width, height);
      const ratio = window.devicePixelRatio;
      const x0 = Math.round(clip.x * ratio) - Math.round(photo.left * ratio);
      const y0 = Math.round(clip.y * ratio) - Math.round(photo.top * ratio);
      // Of the photo from the middle of it, as the view is turned.
      const [a, b, c, d] = turned;
      const wide = Math.round((photo.right - photo.left) * ratio);
      const high = Math.round((photo.bottom - photo.top) * ratio);
      const [width0, height0] = a ? [wide, high] : [high, wide];
      let off = 0;
      for (let j = 0; j < height; j++) {
        for (let i = 0; i < width; i++) {
          const [u, v] = [x0 + i + 0.5 - wide / 2, y0 + j + 0.5 - high / 2];
          const x = Math.floor(a * u + b * v + width0 / 2);
          const y = Math.floor(c * u + d * v + height0 / 2);
          const at = (j * width + i) * 4;
          if (
            data[at] !== ((x * 97 + y * 57) & 255) ||
            data[at + 1] !== ((x * 61 + y * 113 + ((x * y) >> 3)) & 255) ||
            data[at + 2] !== ((x * 131 + y * 89) & 255)
          ) {
            off++;
          }
        }
      }
      return { off, of: width * height };
    },
    { base64: png.toString('base64'), clip, photo, turned },
  );
}

export const bar = (page: Page) =>
  ui(page).editor.getByRole('toolbar', { name: 'Zoom' });

/** The zoom the bar says, to the eye and to a screen reader. */
export async function expectZoom(page: Page, percent: string) {
  const level = bar(page).getByTestId('zoom-level');
  await expect(level.locator('span span:not([aria-hidden])')).toHaveText(
    percent,
  );
  await expect(level).toHaveAttribute(
    'aria-label',
    `${percent}, fit on screen`,
  );
}

/** The photo on the stage, and nothing on it selected. */
export async function openCoded(page: Page, width: number, height: number) {
  await page.goto('/');
  await openWithPicker(page, [codedPhoto(width, height)]);
  await idle(page);
}

/** A layer that changes nothing: the stage has the engine's pixels. */
export async function engineDraws(page: Page) {
  await put(page, 'layer:adjust', { exposure: 0 });
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await idle(page);
}

/** Where the photo is put so it fits, never larger than a CSS px a pixel, in the middle of the room there is. */
const fitted = (page: Page, width: number, height: number) =>
  stageOf(page).evaluate(
    (stage, [width, height]) => {
      const box = stage.getBoundingClientRect();
      const style = getComputedStyle(stage);
      const px = (value: string) => Number.parseFloat(value);
      const [left, top] = [px(style.paddingLeft), px(style.paddingTop)];
      const wide = stage.clientWidth - left - px(style.paddingRight);
      const high = stage.clientHeight - top - px(style.paddingBottom);
      const scale = Math.min(wide / width, high / height, 1);
      return {
        x: box.left + left + (wide - width * scale) / 2,
        y: box.top + top + (high - height * scale) / 2,
        width: width * scale,
        height: height * scale,
        scale,
      };
    },
    [width, height],
  );

const [LARGE, SMALL] = [
  [3000, 2000],
  [701, 501],
] as const;

export function pixelsTrue(ratio: number) {
  test('a quarter turned and mirrored, 100 % is still the photo pixel for pixel', async ({
    page,
  }) => {
    const [width, height] = LARGE;
    await openCoded(page, width, height);
    await openGroup(page, 'Sharpness');
    await at100(page).click();
    for (const [turn, mirrored] of [
      [0, true],
      [90, false],
      [-90, true],
      [180, false],
    ] as const) {
      await turnView(page, turn, mirrored);
      await expectZoom(page, '100%');
      const { off } = await offPhoto(page, ui(page).stage);
      expect(off, `${turn}°${mirrored ? ', mirrored' : ''}`).toBe(0);
    }
  });

  for (const [width, height] of [LARGE, SMALL]) {
    test(`${width} × ${height} at 100 % is the photo pixel for pixel, moved and beside how it was too`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await openCoded(page, width, height);
      expect(await page.evaluate(() => window.devicePixelRatio)).toBe(ratio);
      const now = ui(page).stage;
      const fit = await fitted(page, width, height);
      const fits = await photoBox(page);
      for (const side of ['x', 'y', 'width', 'height'] as const) {
        expect(Math.abs(fits[side] - fit[side]), side).toBeLessThan(0.05);
      }

      await openGroup(page, 'Sharpness');
      const whole = Math.abs(fit.scale * ratio - 1) < 1e-6;
      if (whole) {
        await expect(at100(page)).toBeDisabled();
        // There by the keys: no longer as it happens to fit.
        await page.keyboard.press('ControlOrMeta+=');
        await page.keyboard.press('ControlOrMeta+-');
      } else {
        await at100(page).click();
        await expect(at100(page)).toHaveAttribute('aria-pressed', 'true');
      }
      await expectZoom(page, '100%');
      await expect(stageOf(page)).toHaveAttribute('data-zoom', '1');
      expect((await photoBox(page)).width).toBeCloseTo(width / ratio, 1);
      expect((await offPhoto(page, now)).off, 'as opened').toBe(0);
      await engineDraws(page);
      expect((await offPhoto(page, now)).off, 'drawn').toBe(0);

      const stage = await stageOf(page).boundingBox();
      if (!stage) throw new Error('no stage');
      const [x, y] = [
        stage.x + stage.width * 0.5,
        stage.y + stage.height * 0.45,
      ];
      await page.keyboard.down('Space');
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - 37, y - 23, { steps: 3 });
      await page.mouse.up();
      await page.keyboard.up('Space');
      expect((await offPhoto(page, now)).off, 'pushed').toBe(0);
      const before = await photoBox(page);
      await page.mouse.wheel(10.3, 7.7);
      await expect.poll(() => photoBox(page)).not.toEqual(before);
      expect((await offPhoto(page, now)).off, 'scrolled').toBe(0);

      await compareButton(page).click();
      await compareBar(page)
        .getByRole('button', { name: 'Side by side' })
        .click();
      await expect(beforeOn(page)).toBeVisible();
      await expectZoom(page, '100%');
      const beside = beforeOn(page).locator('xpath=..');
      expect((await offPhoto(page, now)).off, 'beside, now').toBe(0);
      expect((await offPhoto(page, beside)).off, 'beside, before').toBe(0);
      await page.mouse.move(x, y);
      await page.mouse.wheel(3.4, 5.3);
      expect((await offPhoto(page, now)).off, 'both scrolled').toBe(0);
      expect((await offPhoto(page, beside)).off, 'both scrolled').toBe(0);
    });
  }

  test('the zoom is of the screen’s pixels: its levels by the keys, and 100 % and back by the button', async ({
    page,
  }) => {
    await openCoded(page, SMALL[0], SMALL[1]);
    // It fits at a CSS px a pixel, as before: that many of the screen's.
    await expectZoom(page, `${Math.round(ratio * 100)}%`);
    expect((await photoBox(page)).width).toBe(SMALL[0]);
    await openGroup(page, 'Sharpness');
    // A little closer in and off the middle: there again after.
    await page.keyboard.press('ControlOrMeta+=');
    await page.mouse.move(400, 400);
    await page.mouse.wheel(12, 9);
    await settle(page);
    const close = await photoBox(page);
    await at100(page).click();
    await expect(at100(page)).toHaveAttribute('aria-pressed', 'true');
    await expectZoom(page, '100%');
    await at100(page).click();
    await expect.poll(() => photoBox(page)).toEqual(close);
    await expect(at100(page)).toHaveAttribute('aria-pressed', 'false');

    await at100(page).click();
    for (const percent of ['150%', '200%', '300%']) {
      await page.keyboard.press('ControlOrMeta+=');
      await expectZoom(page, percent);
    }
    for (const percent of ['200%', '150%', '100%', '67%', '50%']) {
      await page.keyboard.press('ControlOrMeta+-');
      await expectZoom(page, percent);
    }
    expect((await photoBox(page)).width).toBeCloseTo(SMALL[0] / 2 / ratio, 1);
    await page.keyboard.press('ControlOrMeta+0');
    await expectZoom(page, `${Math.round(ratio * 100)}%`);
  });
}
