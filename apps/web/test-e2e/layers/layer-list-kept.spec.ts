import { reopened } from '../engine/models/kept';
import { expect, pasteFiles, settle, stubAgPsd, test, ui } from '../fixtures';
import {
  BOX,
  listed,
  made,
  openWith,
  pickedRows,
  pressRow,
  rowOf,
} from './layer-list-drags';

/*
 * What the layers' list says and keeps: runs of layers listed as one, a
 * color, letters without room, what is folded once the photo is opened
 * again and in a Photoshop file, and the features beside it.
 */

test('the photo’s own settings, retouching and a blend’s steps are a line each', async ({
  page,
}) => {
  await openWith(page, []);
  for (const toolId of ['layer:adjust', 'layer:curve']) {
    await made(page, 'select', { id: 'source' });
    await made(page, 'add_layer', { toolId, values: {} });
  }
  for (const name of ['A', 'B']) {
    const { layerId } = await made(page, 'add_layer', {
      toolId: 'layer:shape',
      values: {},
    });
    await made(page, 'layer', { id: layerId, action: 'rename', name });
  }
  await made(page, 'select', { id: 'source' });
  await expect
    .poll(() => listed(page))
    .toEqual([
      'B',
      'A',
      'Photo adjustments · 2',
      '-Curves',
      '-Brightness & color',
      'Photo',
    ]);
  // Opened for what was selected in it; folded, it stays so.
  const run = rowOf(page, 'Photo adjustments · 2');
  await run.getByRole('button').first().click();
  await expect.poll(() => listed(page)).toHaveLength(4);
  // Its eye is for all of them.
  await run.hover();
  await run.getByRole('button', { name: 'Hide' }).click();
  await expect(run.getByRole('button', { name: 'Show' })).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(run.getByRole('button', { name: 'Hide' })).toHaveCount(1);
});

test('a picked color is told by its own', async ({ page }) => {
  await openWith(page, []);
  for (const color of ['#ff0000', '#00ff00']) {
    await made(page, 'select', { id: 'source' });
    await made(page, 'add_layer', {
      toolId: 'layer:point-color',
      values: { color },
    });
  }
  await expect(page.locator('[data-row-color]')).toHaveCount(2);
});

test('a text whose letters have no room says so without being selected', async ({
  page,
}) => {
  await openWith(page, ['A']);
  // Along a line shorter than its words.
  await made(page, 'add_layer', {
    toolId: 'layer:text',
    values: {
      text: 'Many more words than there is any room for in here',
      position: 'free',
      size: 20,
      path: [
        {
          closed: false,
          points: [
            { x: 0, y: 0.5 },
            { x: 1, y: 0.5 },
          ],
        },
      ],
      placement: { ...BOX(0.1, 0.1), height: 0.12 },
    },
  });
  await pressRow(page, 'A');
  await settle(page);
  await expect(rowOf(page, 'Text').locator('[data-no-room]')).toHaveCount(1);
  await expect(rowOf(page, 'A').locator('[data-no-room]')).toHaveCount(0);
});

test('what is folded, named and marked is there when it is opened again', async ({
  page,
}) => {
  const layers = await openWith(page, ['A', 'B', 'C'], false, true);
  const { layerId } = await made(page, 'group_into_layer', {
    stepIds: [layers.A.stepId, layers.B.stepId],
    name: 'Group',
  });
  await made(page, 'layer', { id: layerId, action: 'mark', name: 'green' });
  await rowOf(page, 'Group')
    .getByRole('button', { name: 'Fold Group' })
    .click();
  await pressRow(page, 'C');
  expect(await listed(page)).toEqual(['C', 'Group', 'Photo']);
  await settle(page);
  // It is kept once it rests.
  await page.waitForTimeout(1500);
  await reopened(page);
  await expect.poll(() => listed(page)).toEqual(['C', 'Group', 'Photo']);
  await expect(
    rowOf(page, 'Group').locator('[data-row-mark="green"]'),
  ).toHaveCount(1);
});

test('⌥] and ⌥[ go through the rows there are', async ({ page }) => {
  const layers = await openWith(page, ['A', 'B', 'C']);
  await made(page, 'group_into_layer', {
    stepIds: [layers.A.stepId, layers.B.stepId],
    name: 'Group',
  });
  await pressRow(page, 'C');
  const below = async (name: string) => {
    await page.keyboard.press('Alt+[');
    await expect.poll(() => pickedRows(page)).toEqual([name]);
  };
  await below('Group');
  await below('B');
  await below('A');
  await below('Photo');
  await page.keyboard.press('Alt+]');
  await expect.poll(() => pickedRows(page)).toEqual(['A']);
});

test('a shape is slanted, and made a frame for an open photo', async ({
  page,
}) => {
  await openWith(page, ['A']);
  await pressRow(page, 'A');
  const { column } = ui(page);
  await column.locator('[data-feature="skew"]').click();
  await column.getByRole('spinbutton', { name: 'Sideways' }).fill('20');
  await page.keyboard.press('Enter');
  await column.getByRole('button', { name: 'Apply' }).click();
  await expect
    .poll(async () =>
      JSON.stringify(await made(page, 'get_photo', { detail: 'layers' })),
    )
    .toContain('"skewX":20');
  await column.locator('[data-feature="frame"]').click();
  await column.getByRole('button', { name: 'Apply' }).click();
  await expect
    .poll(async () =>
      JSON.stringify(await made(page, 'get_photo', { detail: 'summary' })),
    )
    .toContain('"hidden":true');
});

test('names, colors and folding go to a Photoshop file and back', async ({
  page,
}) => {
  await stubAgPsd(page);
  const layers = await openWith(page, ['A', 'B', 'C']);
  const { layerId } = await made(page, 'group_into_layer', {
    stepIds: [layers.A.stepId, layers.B.stepId],
    name: '그룹',
  });
  await made(page, 'layer', { id: layerId, action: 'mark', name: 'red' });
  await rowOf(page, '그룹').getByRole('button', { name: 'Fold 그룹' }).click();
  await settle(page);
  const file = await page.evaluate(async () => {
    const { callTool } = (
      window as unknown as {
        __photoE2E: {
          callTool(
            n: string,
            a: unknown,
            m: string,
          ): Promise<{ content: { resource?: { blob?: string } }[] }>;
        };
      }
    ).__photoE2E;
    const result = await callTool(
      'export',
      { photoId: null, saveFor: 'original', format: 'psd' },
      'auto',
    );
    return result.content.find(({ resource }) => resource)?.resource?.blob;
  });
  if (!file) throw new Error('no file');
  await pasteFiles(page, [
    {
      name: 'back.psd',
      mimeType: 'image/vnd.adobe.photoshop',
      buffer: Buffer.from(file, 'base64'),
    },
  ]);
  await expect(ui(page).topBar).toContainText('back');
  await expect
    .poll(() => listed(page))
    .toEqual(['C', '그룹', 'Background', 'Photo']);
  await expect(
    rowOf(page, '그룹').locator('[data-row-mark="red"]'),
  ).toHaveCount(1);
});
