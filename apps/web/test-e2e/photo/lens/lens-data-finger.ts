import { LCP_50, lcpFile } from '@photo/engine/testing';
import { directory, jpeg, shot } from '@photo/test-assets/camera-notes';
import type { Page } from '@playwright/test';

import { colorsAt, photoOf, start } from '../../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  type TestFile,
  test,
  ui,
} from '../../fixtures';
import { openGroup } from '../../screens/column';
import { lensFinder, lensProfile } from './lens';

/*
 * A person's own lens profiles (.lcp) and what the camera undid already
 * (docs/build/items/N-20.md), on a screen of any size.
 */

/** A camera's JPEG, 600 × 400, white with a black line across near its top; `bend`: what it says of its distortion correction. */
export async function cameraPhoto(
  page: Page,
  { lens = '', bend = 0, name = 'DSC0001.jpg' } = {},
): Promise<TestFile> {
  const base64 = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(600, 400);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, 600, 400);
    context.fillStyle = '#000';
    context.fillRect(0, 38, 600, 4);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 1 });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return btoa(String.fromCharCode(...bytes));
  });
  const picture = Buffer.from(base64, 'base64');
  const block = shot({
    make: 'SONY',
    model: 'ILCE-7M3',
    size: [600, 400],
    notes: (at) =>
      directory(
        [
          [0x2011, { long: [0] }],
          [0x2012, { long: [0] }],
          [0x2013, { long: [bend] }],
        ],
        at,
      ),
    exif: [
      [0x829d, { rational: [[28, 10]] }],
      [0x920a, { rational: [[24, 1]] }],
      ...(lens ? [[0xa434, { text: lens }] as [number, { text: string }]] : []),
    ],
  });
  // The EXIF alone, without the end of a picture it has none of.
  const exif = Buffer.from(jpeg(block)).subarray(2, -2);
  return {
    name,
    mimeType: 'image/jpeg',
    buffer: Buffer.concat([picture.subarray(0, 2), exif, picture.subarray(2)]),
  };
}

export const WIDE = 'FE 24mm F2.8 TEST';
/** A wide lens that bulges a good deal, from raw files of that camera. */
export const wideLcp = (name = 'wide.lcp'): TestFile => ({
  name,
  mimeType: 'application/octet-stream',
  buffer: Buffer.from(
    lcpFile([
      {
        ...LCP_50,
        make: 'SONY',
        camera: 'ILCE-7M3',
        lens: WIDE,
        focal: 24,
        aperture: 2.8,
        crop: 1,
        raw: true,
        model: { f: 0.67, k: [-0.12, 0.02, 0], vignetting: [-0.4, 0, 0] },
      },
    ]),
  ),
});

/** How high the black line's middle is at a share across, 0–1 of the photo. */
export async function lineAt(page: Page, x: number): Promise<number> {
  const rows = Array.from({ length: 100 }, (_, i) => i);
  const colors = await colorsAt(
    page,
    rows.map((y) => [x, (y + 0.5) / 400]),
  );
  const dark = rows.filter((_, i) => colors[i][0] < 110);
  return (dark[0] + dark[dark.length - 1]) / 2;
}
/** How far the line bows: its middle against its end, px. */
export const bowOf = async (page: Page) =>
  (await lineAt(page, 0.5)) - (await lineAt(page, 0.9));

export const lensValues = async (page: Page) => {
  const { canvas = [] } = (await photoOf(page, null, 'layers')) as {
    canvas?: { toolId: string; values: Record<string, unknown> }[];
  };
  return canvas.find(({ toolId }) => toolId === 'layer:lens-correction')
    ?.values;
};

/** lensfun's files never come whole: what is added is all there is. */
export const noLensfun = (page: Page) =>
  page.route('https://cdn.jsdelivr.net/gh/lensfun/**', (route) =>
    route.fulfill({ contentType: 'application/xml', body: '' }),
  );

/** Picks lens profile files where the lenses are chosen. */
export async function addLcp(page: Page, files: TestFile[]) {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    lensFinder(page)
      .getByRole('button', { name: 'Add lens profile files (.lcp)…' })
      .click(),
  ]);
  await chooser.setFiles(files);
}

export function lensDataByHand() {
  test('a lens profile file is added where the lens is chosen, and put on', async ({
    page,
  }) => {
    await noLensfun(page);
    await start(page);
    await openWithPicker(page, [await cameraPhoto(page, { lens: WIDE })]);
    await openGroup(page, 'Lens');
    await lensProfile(page).click();
    await expect(lensFinder(page)).toBeVisible();
    await addLcp(page, [
      wideLcp(),
      { ...wideLcp('broken.lcp'), buffer: Buffer.from('not one') },
    ]);
    await expect(
      page
        .getByText('Couldn’t open broken.lcp')
        .or(page.getByText("Couldn't open broken.lcp")),
    ).toBeVisible();
    await expect(lensProfile(page)).toBeChecked();
    await expect(lensFinder(page)).toHaveCount(0);
    await expect
      .poll(async () => (await lensValues(page))?.profile)
      .toBe(`SONY ${WIDE}`);
    expect(Math.abs(await bowOf(page))).toBeGreaterThan(3);

    // It is among those that can be taken off, and nothing is wider than the screen.
    await ui(page).editor.getByRole('button', { name: 'Change…' }).click();
    const mine = lensFinder(page).getByRole('list', {
      name: 'Lenses you added',
    });
    await expect(mine).toContainText(WIDE);
    await expectNoCutText(page, 'Lens');
    await expectNoHorizontalOverflow(page);
    await mine.getByRole('button', { name: `Remove SONY ${WIDE}` }).click();
    await expect(mine).toHaveCount(0);
    // The photo keeps what it has of it.
    await expect(lensProfile(page)).toBeChecked();
  });

  test('what the camera undid is left alone, and can be undone all the same', async ({
    page,
  }) => {
    await noLensfun(page);
    await start(page);
    await openWithPicker(page, [
      await cameraPhoto(page, { lens: WIDE, bend: 2 }),
    ]);
    const group = await openGroup(page, 'Lens');
    await expect(group).toContainText(
      'The camera undid this already: distortion',
    );
    await lensProfile(page).click();
    await addLcp(page, [wideLcp()]);
    await expect(lensProfile(page)).toBeChecked();
    await expect(group).toContainText('Left alone');
    // Its dark corners are lightened, and no line is bent.
    expect(Math.abs(await bowOf(page))).toBeLessThan(1);
    await expect(group.getByText('Profile distortion')).toHaveCount(0);
    await group.getByRole('button', { name: 'Undo it all the same' }).click();
    await expect(group).not.toContainText('Left alone');
    await expect
      .poll(async () => Math.abs(await bowOf(page)))
      .toBeGreaterThan(3);
  });
}
