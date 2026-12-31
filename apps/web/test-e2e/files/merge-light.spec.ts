import { sdrLight } from '@photo/engine/testing';

import {
  colorsAt,
  newCanvas,
  openImage,
  standInLibRaw,
  start,
} from '../engine/agent';
import {
  callTool,
  expect,
  expectNoCutText,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';

/*
 * A Merge photos layer already on a photo, taken by hand to "HDR (keeps
 * the light)": the RAW files' camera data is read as the mode is picked,
 * and one undo takes it all back.
 */

test('a merge set by hand to keep the light reads the RAWs, one undo', async ({
  page,
}) => {
  await standInLibRaw(
    page,
    40,
    40,
    Array.from({ length: 1600 }, () => [9000, 6000, 3000]).flat(),
  );
  await start(page);
  const scene = await openImage(page, {
    name: 'scene.arw',
    mimeType: 'image/x-raw',
    buffer: Buffer.from('not really a raw'),
  });
  const [opened] = await colorsAt(page, [[0.5, 0.5]], scene);
  const dark = await newCanvas(page, 40, 40, '#404040', 'Dark');
  const added = await callTool(
    page,
    'add_layer',
    {
      photoId: scene,
      toolId: 'layer:stack',
      values: { photos: [dark], mode: 'median' },
      layerId: null,
    },
    'auto',
  );
  expect(added.isError).toBeFalsy();
  const stepId = added.data.stepId as string;
  const kinds = async () => {
    const { data } = await callTool(
      page,
      'get_photo',
      { photoId: scene, detail: null },
      'auto',
    );
    return JSON.stringify(data).match(/layer:(raw|stack)/g);
  };
  await callTool(page, 'select', { photoId: scene, id: stepId }, 'auto');
  const bar = ui(page).selectionBar.getByRole('region', {
    name: 'Merge photos',
  });
  await expect(bar).toBeVisible();
  const mode = bar.getByRole('combobox', { name: 'Merge' });
  await expect(mode).toHaveValue('median');
  await mode.selectOption({ label: 'HDR (keeps the light)' });
  await expect.poll(kinds).toEqual(['layer:raw', 'layer:stack']);
  await expect(mode).toHaveValue('light');
  await expectNoCutText(page, 'the merge’s settings');
  expect(await wrappedLabels(page)).toEqual([]);
  // The RAW opened at 0.9 of white rolled off to 0.88; merged, its light is
  // whole, seen here as an HDR photo's SDR picture.
  const [merged] = await colorsAt(page, [[0.5, 0.5]], scene);
  const linear = (v: number) => ((v / 255 + 0.055) / 1.055) ** 2.4;
  expect(linear(opened[0])).toBeCloseTo(0.88, 1);
  for (const [c, light] of [0.9, 0.6, 0.3].entries()) {
    expect(linear(merged[c]) / ((light * sdrLight(0.9)) / 0.9)).toBeCloseTo(
      1,
      1,
    );
  }
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(kinds).toEqual(['layer:stack']);
  await expect(mode).toHaveValue('median');
});
