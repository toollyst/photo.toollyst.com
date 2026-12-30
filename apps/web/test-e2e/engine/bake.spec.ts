import type { Page } from '@playwright/test';

import { callTool, expect, test } from '../fixtures';
import {
  launchFile,
  colorsAt as outputColors,
  paste,
  pasteFile,
  photos,
  standInLaunchQueue,
} from './agent';

/*
 * Pixels kept as layers (assets): merging, rasterizing and stamping layers
 * into Pixels layers, and project files (.toollyst) that bring every layer
 * back. No screen offers these yet, so an agent does them, through the same
 * functions a screen will call. Ported from bake.spec.ts without its
 * screens.
 */

/** A white canvas with a red box layer under a blue ellipse layer. */
async function poster(page: Page) {
  await page.goto('/');
  await callTool(page, 'new_canvas', {
    width: 400,
    height: 300,
    background: '#ffffff',
    name: 'poster',
    pages: null,
    gap: null,
  });
  const add = async (values: Record<string, unknown>) =>
    (
      await callTool(
        page,
        'add_layer',
        { photoId: null, toolId: 'layer:shape', values, layerId: null },
        'auto',
      )
    ).data;
  const red = await add({
    shape: 'rect',
    fill: '#ff0000',
    placement: { x: 0.1, y: 0.1, width: 0.4, height: 0.4, rotation: 0 },
  });
  const blue = await add({
    shape: 'ellipse',
    fill: '#0000ff',
    placement: { x: 0.35, y: 0.35, width: 0.4, height: 0.4, rotation: 0 },
  });
  return {
    red: red.layerId as string,
    blue: blue.layerId as string,
    redShape: red.stepId as string,
  };
}

/** Inside the red box, where the two overlap, inside the ellipse, and blank. */
const POINTS: [number, number][] = [
  [0.15, 0.15],
  [0.45, 0.45],
  [0.6, 0.6],
  [0.95, 0.95],
];

const layersOf = async (page: Page) =>
  (await callTool(page, 'get_photo', { photoId: null, detail: 'layers' })).data
    .layers as Record<string, unknown>[];

const act = (page: Page, args: Record<string, unknown>) =>
  callTool(
    page,
    'layer',
    {
      photoId: null,
      name: null,
      with: null,
      ...args,
    },
    'auto',
  );

/** Within a step of 8 on each channel, as encoding may round. */
const same = (a: number[][], b: number[][]) =>
  a.every((color, i) =>
    color.every((value, c) => Math.abs(value - b[i][c]) <= 8),
  );

/** The output's colors at POINTS, with the output shown on the canvas. */
async function outputAt(page: Page) {
  return outputColors(page, POINTS);
}

test('merging two layers keeps the look in one Pixels layer, and one undo brings them back', async ({
  page,
}) => {
  const { blue } = await poster(page);
  const before = await outputAt(page);
  expect(await layersOf(page)).toHaveLength(2);

  const merged = await act(page, { id: blue, action: 'merge' });
  expect(merged.data).toMatchObject({ changed: true, did: 'Merge down' });
  const layers = await layersOf(page);
  expect(layers).toHaveLength(1);
  expect(JSON.stringify(layers)).toContain('layer:bitmap');
  expect(same(await outputAt(page), before)).toBe(true);

  await callTool(page, 'undo', { photoId: null, redo: false }, 'auto');
  expect(await layersOf(page)).toHaveLength(2);
  expect(same(await outputAt(page), before)).toBe(true);
});

test('rasterizing a shape and stamping the picture keep the look', async ({
  page,
}) => {
  const { redShape } = await poster(page);
  const before = await outputAt(page);

  await act(page, { id: redShape, action: 'rasterize' });
  const layers = await layersOf(page);
  expect(layers).toHaveLength(2);
  expect(JSON.stringify(layers[0])).toContain('layer:bitmap');
  expect(same(await outputAt(page), before)).toBe(true);

  await act(page, { id: redShape, action: 'stamp' });
  expect(await layersOf(page)).toHaveLength(3);
  expect(same(await outputAt(page), before)).toBe(true);
});

test.describe('on a disk', () => {
  // A private window's room follows the machine's memory: on a small one it
  // is less than the system keeps free, and no project file opens.
  test.use({ diskProfile: true });

  test('a project file opens again with every layer, still editable', async ({
    page,
  }) => {
    await standInLaunchQueue(page);
    const { blue, red } = await poster(page);
    // Pixels too: the merged layer's asset goes in the file.
    await act(page, { id: blue, action: 'merge', with: [red] });
    const before = await outputAt(page);
    const layersBefore = await layersOf(page);

    const exported = await page.evaluate(() =>
      (
        window as unknown as {
          __photoE2E: {
            callTool(
              name: string,
              args: object,
              mode: string,
            ): Promise<{
              content: {
                type: string;
                resource?: { mimeType: string; blob: string };
              }[];
            }>;
          };
        }
      ).__photoE2E.callTool(
        'export',
        { photoId: null, saveFor: 'original', format: 'project' },
        'ask',
      ),
    );
    const [file, about] = exported.content;
    expect(file.resource?.mimeType).toBe(
      'application/vnd.toollyst.project+zip',
    );
    expect(
      JSON.parse((about as unknown as { text: string }).text),
    ).toMatchObject({ name: 'poster.toollyst' });

    await callTool(page, 'close_photo', { photoId: null }, 'auto');
    expect(await photos(page)).toEqual([]);
    const project = {
      name: 'poster.toollyst',
      mimeType: '',
      buffer: Buffer.from(file.resource?.blob ?? '', 'base64'),
    };
    // The merged pixels go in as their float TIFF, stored as they are
    // (RT-129): its name, and a TIFF's first bytes.
    expect(project.buffer.toString('latin1')).toMatch(/assets\/[\w-]+\.tif/);
    expect(project.buffer.includes(Buffer.from([0x49, 0x49, 42, 0]))).toBe(
      true,
    );
    // Pasted from another app, it opens with its layers.
    await pasteFile(page, project);
    expect(await layersOf(page)).toHaveLength(layersBefore.length);
    await callTool(page, 'close_photo', { photoId: null }, 'auto');
    // Opened with the app, as the system hands it over (no tool opens a
    // project on the web).
    await launchFile(page, project);
    const reopened = await layersOf(page);
    expect(reopened).toHaveLength(layersBefore.length);
    expect(JSON.stringify(reopened)).toContain('layer:bitmap');
    expect(same(await outputAt(page), before)).toBe(true);

    // Editable: the Pixels layer moves like any other.
    const pixels = (
      (reopened[0].contains as { stepId: string; toolId: string }[]) ?? []
    ).find((step) => step.toolId === 'layer:bitmap');
    expect(pixels).toBeTruthy();
    const moved = await callTool(
      page,
      'set_values',
      {
        photoId: null,
        stepId: pixels?.stepId,
        values: {
          placement: { x: 0.5, y: 0.5, width: 0.4, height: 0.4, rotation: 0 },
        },
      },
      'auto',
    );
    expect(moved.data).toMatchObject({ changed: true });
    expect(same(await outputAt(page), before)).toBe(false);
  });
});

test('a project the disk has no room for says so, never that it is damaged', async ({
  page,
}) => {
  // Less free than what the system keeps (`roomOnDisk`), then next to none.
  await page.addInitScript(() => {
    StorageManager.prototype.estimate = async () => ({
      quota: Number(sessionStorage.getItem('free') ?? 3 * 1024 ** 3),
      usage: 0,
    });
  });
  await page.goto('/');
  await callTool(page, 'new_canvas', {
    width: 40,
    height: 30,
    background: '#ffffff',
    name: 'full',
    pages: null,
    gap: null,
  });
  const project = await callTool(
    page,
    'export',
    { photoId: null, saveFor: 'original', format: 'project' },
    'ask',
  );
  const [file] = project.content as unknown as {
    resource?: { blob: string };
  }[];
  const again = () =>
    paste(page, [
      {
        name: 'full.toollyst',
        mimeType: '',
        buffer: Buffer.from(file.resource?.blob ?? '', 'base64'),
      },
    ]);
  // A small one opens on a disk nearly full.
  await again();
  await expect.poll(async () => (await photos(page)).length).toBe(2);
  await page.evaluate(() => sessionStorage.setItem('free', '1000'));
  await again();
  await expect(
    page.getByRole('dialog', { name: "Couldn't open full.toollyst" }),
  ).toContainText('There isn’t room on the disk to open this project.');
  expect(await photos(page)).toHaveLength(2);
});
