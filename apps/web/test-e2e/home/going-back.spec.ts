import type { Page } from '@playwright/test';

import {
  addLayer,
  call,
  newCanvas,
  setValues,
  start,
  undo,
} from '../engine/agent';
import { expect, test, ui } from '../fixtures';

/*
 * A photo past 2560 px gone back to a value it had, or undone: its preview
 * shows at once, as a new value's does, and full size after it; never the
 * value left behind again, nor nothing. The full-size pass is held
 * (`holdMerge`, so the layer is a merge: of black and white it is one or
 * the other), and the layer stack's thumbnail does not wait for it.
 */

type Client = {
  photoShown(photoId: string): { previews: string[]; steps: string[] };
  holdMerge(): Promise<void>;
  releaseMerge(): void;
};
type Watched = Window & {
  __photoE2E: Client;
  __seen: { colors: string[]; stop: boolean };
};

const shown = (page: Page, photoId: string) =>
  page.evaluate(
    (id) => (window as unknown as Watched).__photoE2E.photoShown(id),
    photoId,
  );

/** What the middle of the stage shows, noted every frame as it changes. */
const watchStage = (page: Page) =>
  page.evaluate(() => {
    const seen = { colors: [] as string[], stop: false };
    (window as unknown as Watched).__seen = seen;
    requestAnimationFrame(function tick() {
      const canvas = document.querySelector<HTMLCanvasElement>(
        '[data-stage] canvas[role="img"]',
      );
      const middle = canvas
        ?.getContext('2d')
        ?.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data;
      const color = !middle?.[3]
        ? 'nothing'
        : middle[0] > 250
          ? 'white'
          : middle[0] < 5
            ? 'black'
            : `gray ${middle[0]}`;
      if (seen.colors.at(-1) !== color) seen.colors.push(color);
      if (!seen.stop) requestAnimationFrame(tick);
    });
  });
const colorsSeen = (page: Page) =>
  page.evaluate(() => (window as unknown as Watched).__seen.colors);

/** The middle of the layer's thumbnail in the stack, 0–255. */
const thumbOf = async (page: Page) =>
  ui(page)
    .layerRows.first()
    .locator('img')
    .first()
    .evaluate(async (img: HTMLImageElement) => {
      await img.decode();
      const canvas = new OffscreenCanvas(1, 1);
      const context = canvas.getContext('2d');
      context?.drawImage(img, 0, 0, 1, 1);
      return context?.getImageData(0, 0, 1, 1).data[0];
    })
    // Another picture took its place while it was read.
    .catch(() => undefined);

for (const [how, goBack] of [
  [
    'a value set back',
    (page: Page, stepId: string) =>
      setValues(page, stepId, { mode: 'lighten' }),
  ],
  ['an undo', (page: Page) => undo(page)],
] as const) {
  test(`${how} on a large photo shows its preview, then full size`, async ({
    page,
  }) => {
    test.slow();
    await start(page);
    const white = await newCanvas(page, 2600, 1950, '#ffffff', 'White');
    const photoId = await newCanvas(page, 2600, 1950, '#000000', 'Black');
    await call(page, 'show', { what: 'photo', photoId });
    const { stepId } = (await addLayer(page, 'layer:stack', {
      photos: [white],
      mode: 'lighten',
      align: false,
    })) as { stepId: string };
    const atFullSize = () =>
      expect
        .poll(() => shown(page, photoId), { timeout: 30_000 })
        .toEqual({ previews: [], steps: [stepId] });
    await atFullSize();
    await expect.poll(() => thumbOf(page)).toBeGreaterThan(250);

    await watchStage(page);
    await expect.poll(() => colorsSeen(page)).toEqual(['white']);
    await setValues(page, stepId, { mode: 'darken' });
    // Its preview is up, so the full size waited for is its own. Its file
    // is still being made: the photo's last one is of the value gone back to.
    await expect.poll(() => colorsSeen(page)).toEqual(['white', 'black']);
    await atFullSize();
    const held = page.evaluate(() =>
      (window as unknown as Watched).__photoE2E.holdMerge(),
    );
    await goBack(page, stepId);
    await held;
    // Full size waits; the preview and the thumbnail don't.
    await expect
      .poll(() => colorsSeen(page))
      .toEqual(['white', 'black', 'white']);
    await expect.poll(() => thumbOf(page)).toBeGreaterThan(250);
    expect(await shown(page, photoId)).toEqual({
      previews: [stepId],
      steps: [],
    });

    await page.evaluate(() =>
      (window as unknown as Watched).__photoE2E.releaseMerge(),
    );
    await atFullSize();
    await expect(page.locator('[data-stage]')).toHaveAttribute(
      'aria-busy',
      'false',
    );
    expect(await colorsSeen(page)).toEqual(['white', 'black', 'white']);
  });
}
