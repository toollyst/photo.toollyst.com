import type { Page } from '@playwright/test';

import { callTool, expect, stubRawDecoder, test, ui } from '../fixtures';
import { hidePhoto, importDrawn, importFiles, libraryOf } from './library';

/*
 * Photos kept small too, to be edited while their files are away
 * (docs/build/items/N-27.md).
 */

test.use({ diskProfile: true });

const keep = async (page: Page, name: string) => {
  await libraryOf(page).press(name).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Keep small copies' }).click();
  await expect(page.getByText('1 photo is kept small too')).toBeVisible();
};

/** How large the photo open now comes out, and its color at a place. */
async function seen(page: Page, x = 0.3, y = 0.3) {
  const { data } = await callTool(
    page,
    'sample',
    {
      photoId: null,
      points: [{ x, y }],
      size: null,
      region: null,
      upTo: null,
    },
    'ask',
  );
  const { size, samples } = data as {
    size: { width: number; height: number };
    samples: { rgb: [number, number, number] | Record<string, number> }[];
  };
  return { ...size, rgb: Object.values(samples[0].rgb).map(Number) };
}

const near = (a: number[], b: number[]) =>
  Math.max(...a.map((value, i) => Math.abs(value - b[i])));

/** The file is away, or back, as the app opens anew. */
async function file(page: Page, name: string, away: boolean) {
  await hidePhoto(page, name, away);
  await page.reload();
  await expect(libraryOf(page).cells.first()).toBeVisible();
}

test('a photo opens on its small copy while its file is away, as large as it is, and its edits are on the photo once it is back', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, [
    { name: 'big.jpg', width: 3600, height: 2400, color: '#3c78b4' },
  ]);
  const library = libraryOf(page);
  await keep(page, 'big.jpg');
  await file(page, 'big.jpg', true);

  await library.press('big.jpg').dblclick();
  await expect(ui(page).stage).toBeVisible();
  await expect(page.getByText('big.jpg is on its small copy')).toBeVisible();
  const away = await seen(page);
  expect([away.width, away.height]).toEqual([3600, 2400]);
  expect(near(away.rgb, [0x3c, 0x78, 0xb4])).toBeLessThanOrEqual(4);
  const added = await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:adjust',
      values: { exposure: 30 },
      layerId: null,
    },
    'auto',
  );
  expect(added.isError, added.text).toBeFalsy();
  const edited = await seen(page);
  expect(near(edited.rgb, away.rgb)).toBeGreaterThan(10);
  // A file made of it says so.
  const made = await callTool(
    page,
    'export',
    { photoId: null, saveFor: 'original', format: null },
    'ask',
  );
  expect(made.text).toContain('small copy, 2560 px a side');
  await page.goBack();
  await expect(library.cells).toHaveCount(1);
  await page.waitForTimeout(1500);

  await file(page, 'big.jpg', false);
  await library.press('big.jpg').dblclick();
  await expect(ui(page).stage).toBeVisible();
  const back = await seen(page);
  expect([back.width, back.height]).toEqual([3600, 2400]);
  expect(near(back.rgb, edited.rgb)).toBeLessThanOrEqual(5);
  await expect(page.getByText('big.jpg is on its small copy')).toHaveCount(0);
  await expect(page.getByText('different')).toHaveCount(0);
  const again = await callTool(
    page,
    'export',
    { photoId: null, saveFor: 'original', format: null },
    'ask',
  );
  expect(again.text).not.toContain('small copy');

  // Let go of, the photo is asked for when its file is away.
  await page.goBack();
  await library.press('big.jpg').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Remove the small copies' }).click();
  await page.waitForTimeout(300);
  await file(page, 'big.jpg', true);
  await library.press('big.jpg').dblclick();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(ui(page).stage).toBeHidden();
});

test('a camera RAW’s small copy has its light: developed again with no decoder', async ({
  page,
}) => {
  const raws = await stubRawDecoder(page);
  await page.goto('/');
  await importFiles(page, [
    { name: 'DSC_1.NEF', bytes: Buffer.from('a camera RAW') },
  ]);
  const library = libraryOf(page);
  await library.press('DSC_1.NEF').dblclick();
  await expect(ui(page).stage).toBeVisible();
  const develop = async (exposure: number) => {
    const done = await callTool(
      page,
      'add_layer',
      {
        photoId: null,
        toolId: 'layer:raw',
        values: { exposure },
        layerId: null,
      },
      'auto',
    );
    expect(done.isError, done.text).toBeFalsy();
    return seen(page, 0.1, 0.5);
  };
  const plain = await seen(page, 0.1, 0.5);
  await page.goBack();
  // An agent's way to the same.
  const listed = await callTool(
    page,
    'list_recent',
    { name: null, limit: null },
    'ask',
  );
  const [{ workId }] = (listed.data as { works: { workId: string }[] }).works;
  const kept = await callTool(
    page,
    'virtual_copy',
    { id: workId, scan: null, small: 'keep' },
    'propose',
  );
  expect(kept.data).toEqual({ workId, small: true });
  await file(page, 'DSC_1.NEF', true);
  raws.count = 0;
  await library.press('DSC_1.NEF').dblclick();
  await expect(ui(page).stage).toBeVisible();
  await expect(page.getByText('DSC_1.NEF is on its small copy')).toBeVisible();
  const away = await seen(page, 0.1, 0.5);
  expect(near(away.rgb, plain.rgb)).toBeLessThanOrEqual(2);
  const darker = await develop(-1);
  expect(near(darker.rgb, away.rgb)).toBeGreaterThan(10);
  expect(raws.count).toBe(0);
  await page.goBack();
  await page.waitForTimeout(1500);

  // Back on the RAW itself, it is developed just so.
  await file(page, 'DSC_1.NEF', false);
  await library.press('DSC_1.NEF').dblclick();
  await expect(ui(page).stage).toBeVisible();
  await expect
    .poll(async () => near((await seen(page, 0.1, 0.5)).rgb, darker.rgb))
    .toBeLessThanOrEqual(2);
  expect(raws.count).toBeGreaterThan(0);
});
