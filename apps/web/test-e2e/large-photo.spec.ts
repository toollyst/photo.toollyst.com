import { readFile } from 'node:fs/promises';

import type { Page } from '@playwright/test';

import { expect, openWithPicker, photo, test, ui } from './fixtures';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

/** A PNG's width and height, from its header. */
const pngSize = (bytes: Buffer) => ({
  width: bytes.readUInt32BE(16),
  height: bytes.readUInt32BE(20),
});

/** One pixel of the canvas picture, at a fraction of its width and height. */
async function pixelAt(page: Page, name: string, x: number, y: number) {
  return page
    .getByRole('region', { name: 'Canvas', exact: true })
    .getByRole('img', { name, exact: true })
    .evaluate(
      (canvas, [fx, fy]) => {
        const element = canvas as HTMLCanvasElement;
        const context = element.getContext('2d');
        if (!context) return null;
        const px = Math.floor(element.width * fx);
        const py = Math.floor(element.height * fy);
        return [...context.getImageData(px, py, 1, 1).data];
      },
      [x, y],
    );
}

test.describe('on an iPhone', () => {
  test.use({ userAgent: IPHONE });

  test('a photo larger than the canvas limit opens smaller, says so, and saves at that size', async ({
    page,
  }) => {
    const { photoRows, toolsPanel, canvas } = ui(page);
    await page.goto('/');
    // 20 MP: over the 16.7 MP an iPhone canvas holds.
    await openWithPicker(page, [photo('huge.png', 5000, 4000)]);

    await expect(page.getByText('Opened at a smaller size')).toBeVisible();
    await expect(
      page.getByText(
        'huge.png is 5000×4000. This browser edits it at 4579×3663, and saves it at that size.',
      ),
    ).toBeVisible();
    await expect(photoRows.first()).toContainText('0 layers · 4579×3663');

    await toolsPanel
      .getByRole('button', { name: 'Black & White', exact: true })
      .click();
    await ui(page)
      .stepsPanel.getByRole('button', { name: /^Output/ })
      .click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      canvas.getByRole('button', { name: 'Download output' }).click(),
    ]);
    expect(pngSize(await readFile(await download.path()))).toEqual({
      width: 4579,
      height: 3663,
    });
  });

  test('a photo within the limit opens at its own size, without a notice', async ({
    page,
  }) => {
    const { photoRows } = ui(page);
    await page.goto('/');
    await openWithPicker(page, [photo('fits.png', 4000, 3000)]);
    await expect(photoRows.first()).toContainText('0 layers · 4000×3000');
    await expect(page.getByText('Opened at a smaller size')).toHaveCount(0);
  });
});

test('pixels let go under a small memory budget are computed again when needed', async ({
  page,
}) => {
  test.slow();
  // The smallest budget (192 MB); three 12 MP photos with a step each need 288 MB.
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'deviceMemory', {
      get: () => 0.25,
    });
  });
  await page.goto('/');
  const { toolsPanel, stepsPanel, photosPanel } = ui(page);
  await openWithPicker(page, [
    photo('a.png', 4000, 3000),
    photo('b.png', 4000, 3000),
    photo('c.png', 4000, 3000),
  ]);
  await toolsPanel
    .getByRole('button', { name: 'Black & White', exact: true })
    .click();
  await stepsPanel
    .getByRole('button', { name: 'Use these layers on all photos' })
    .click();
  await expect(page.getByText('Layers copied to 2 photos')).toBeVisible();

  // Every photo computes its step, then the first one is looked at again.
  for (const name of ['a.png', 'b.png', 'c.png', 'a.png']) {
    await photosPanel
      .getByRole('button', { name: new RegExp(`^${name}`) })
      .click();
    // The source is a file, so the step's picture starts from a blank canvas.
    await stepsPanel.getByRole('button', { name: /^Background/ }).click();
    await stepsPanel.getByRole('button', { name: /^Black & White/ }).click();
    // Away from the stripe the photo is orange; the step makes it gray.
    await expect
      .poll(() => pixelAt(page, `${name}, Black & White`, 0.8, 0.2), {
        timeout: 20_000,
      })
      .toEqual([
        expect.any(Number),
        expect.any(Number),
        expect.any(Number),
        255,
      ]);
    const [r, g, b] = (await pixelAt(
      page,
      `${name}, Black & White`,
      0.8,
      0.2,
    )) as number[];
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(2);
  }

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    photosPanel.getByRole('button', { name: /^Download all/ }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('photos.zip');
  await expect(page.getByText('3 files saved as a ZIP')).toBeVisible();
});

test('a large photo follows a slider as a preview, then saves at full size', async ({
  page,
}) => {
  test.slow();
  await page.goto('/');
  const { toolsPanel, settingsPanel, stepsPanel, canvas } = ui(page);
  // 12 MP: large enough to be previewed on a smaller copy.
  await openWithPicker(page, [photo('wide.png', 4000, 3000)]);
  await toolsPanel
    .getByRole('button', { name: 'Adjust Light & Color', exact: true })
    .click();
  await expect(
    canvas.getByRole('img', { name: 'wide.png, Adjust Light & Color' }),
  ).toBeVisible();
  await expect(canvas.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 20_000,
  });

  // Count how often the picture on the canvas changes.
  await page.evaluate(() => {
    const changes: number[] = [];
    (window as unknown as { changes: number[] }).changes = changes;
    let last = '';
    const watch = () => {
      const stage = document.querySelector<HTMLCanvasElement>(
        'section[aria-label="Canvas"] canvas[role="img"]',
      );
      const pixel = stage?.width
        ? stage
            .getContext('2d')
            ?.getImageData(stage.width * 0.8, stage.height * 0.3, 1, 1)
            .data.join()
        : '';
      if (pixel && pixel !== last) {
        last = pixel;
        changes.push(performance.now());
      }
      requestAnimationFrame(watch);
    };
    watch();
  });
  const changes = () =>
    page.evaluate(() => (window as unknown as { changes: number[] }).changes);
  const before = (await changes()).length;

  const exposure = settingsPanel
    .getByRole('group', { name: 'Exposure' })
    .getByRole('slider')
    .first();
  await exposure.focus();
  for (let i = 0; i < 8; i++) {
    await exposure.press('ArrowRight');
    await page.waitForTimeout(80);
  }
  // The picture moved with the slider, not only once it stopped.
  expect((await changes()).length - before).toBeGreaterThanOrEqual(2);

  await expect(canvas.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 20_000,
  });
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    canvas.getByRole('button', { name: 'Download output' }).click(),
  ]);
  expect(pngSize(await readFile(await download.path()))).toEqual({
    width: 4000,
    height: 3000,
  });
});
