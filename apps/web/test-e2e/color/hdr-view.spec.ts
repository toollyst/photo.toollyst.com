import type { Page } from '@playwright/test';

import { hdrPhoto } from '../engine/files/hdr-photo';
import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  photo,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import {
  expectSdrWhite,
  levelsAt,
  litPicture,
  picture,
  toggleOf,
} from './hdr-view';

/*
 * An HDR photo on a screen that shows light brighter than white (E-09):
 * its light is shown, and one toggle by the zoom shows it as every other
 * screen does. What the light itself looks like is the GPU's to say
 * (`engine/gpu-hdr-screen.spec.ts`, on a Mac): this browser only says its
 * screen can.
 */

test.use({
  launchOptions: {
    args: [
      '--enable-unsafe-webgpu',
      process.platform === 'darwin'
        ? '--use-angle=metal'
        : '--enable-unsafe-swiftshader',
      '--force-color-profile=scrgb-linear',
    ],
  },
});

/** Counts the frames painted with no picture on the stage, from the first that shows it on. */
async function watchBlanks(page: Page) {
  await picture(page).evaluate((shown) => {
    const stage = shown.parentElement as HTMLElement;
    const seen = { frames: 0, blanks: 0 };
    Object.assign(window, { stageSeen: seen });
    const look = () => {
      const drawn = [...stage.querySelectorAll('canvas')].some((canvas) => {
        if (!canvas.width || !canvas.height) return false;
        const copy = new OffscreenCanvas(8, 8);
        const context = copy.getContext('2d');
        context?.drawImage(canvas, 0, 0, 8, 8);
        return (context?.getImageData(4, 4, 1, 1).data[3] ?? 0) > 0;
      });
      if (drawn || seen.frames) seen.frames++;
      if (seen.frames && !drawn) seen.blanks++;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  // A photo just opened may still be on its way to the screen.
  await page.waitForFunction(
    () =>
      (window as unknown as { stageSeen: { frames: number } }).stageSeen
        .frames > 0,
  );
  return () =>
    page.evaluate(
      () =>
        (window as unknown as { stageSeen: { frames: number; blanks: number } })
          .stageSeen,
    );
}

test('HDR by the zoom shows the photo as other screens do, and back, with no empty frame and nothing to undo', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [await hdrPhoto(page)]);
  const toggle = toggleOf(page);
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(litPicture(page)).toBeVisible();
  const zoom = ui(page).editor.getByTestId('zoom-level');
  const at = await zoom.boundingBox();
  const seen = await watchBlanks(page);
  // By the keyboard.
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(litPicture(page)).toHaveCount(0);
  // Its SDR picture: white 237, and what is brighter told apart from it.
  await expectSdrWhite(page);
  const [white, two, four] = await levelsAt(page, [0.5, 0.7, 0.9]);
  expect(white).toBeLessThan(two);
  expect(two).toBeLessThan(four);
  expect(four).toBeLessThan(255);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(litPicture(page)).toBeVisible();
  const { frames, blanks } = await seen();
  expect(frames).toBeGreaterThan(5);
  expect(blanks).toBe(0);
  expect(await zoom.boundingBox()).toEqual(at);
  // A way of looking: the photo is as it was.
  await expect(
    ui(page).dock.getByRole('button', { name: 'Undo' }),
  ).toBeDisabled();
});

test('the choice is kept on the device; the light gone from the photo, so is the toggle', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [await hdrPhoto(page)]);
  await toggleOf(page).click();
  await expect(toggleOf(page)).toHaveAttribute('aria-pressed', 'false');
  await page.goto('/');
  await openWithPicker(page, [await hdrPhoto(page, 'again.jpg')]);
  await expect(toggleOf(page)).toHaveAttribute('aria-pressed', 'false');
  await toggleOf(page).click();
  await expect(litPicture(page)).toBeVisible();
  const darker = await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:exposure',
      values: { exposure: -3 },
      layerId: null,
    },
    'auto',
  );
  expect(darker.isError).toBeFalsy();
  await expect(toggleOf(page)).toHaveCount(0);
});

test('an ordinary photo is as before: no toggle, made brighter than white or not', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 400)]);
  const brighter = await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:exposure',
      values: { exposure: 3 },
      layerId: null,
    },
    'auto',
  );
  expect(brighter.isError).toBeFalsy();
  await expect(ui(page).layerRows).toHaveCount(2);
  await expect(ui(page).stage.locator('[aria-busy="true"]')).toHaveCount(0);
  await expect(toggleOf(page)).toHaveCount(0);
  await expect(litPicture(page)).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  for (const path of ['/', '/ko']) {
    test(`the toggle fits: ${scheme} ${path}`, async ({ page }) => {
      await page.setViewportSize({ width: 1024, height: 700 });
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(path);
      await openWithPicker(page, [await hdrPhoto(page)]);
      await expect(toggleOf(page)).toBeVisible();
      await expectNoCutText(page, 'the HDR toggle');
      await expectNoHorizontalOverflow(page);
      expect(await wrappedLabels(page)).toEqual([]);
    });
  }
}
