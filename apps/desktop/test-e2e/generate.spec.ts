import { closeSync, ftruncateSync, mkdirSync, openSync } from 'node:fs';
import { join } from 'node:path';

import { connectHttp } from '@photo/director-mcp-http/testing';
import { itemModels } from '@photo/engine/testing';
import { GENERATOR_MODELS } from '@photo/platform-desktop/main';

import {
  connectClaudeCode,
  expect,
  openPhotos,
  solidPhoto,
  test,
} from './fixtures';

/*
 * Generative Fill in the app: the window shows the picture around the
 * selection to the app's generator, which runs stable-diffusion.cpp's
 * server. A stand-in server (the same API, answering with the picture it
 * was shown, or a red one made from words alone) runs in its place, and
 * the model's files are on the device as a past download left them
 * (empty, but their sizes).
 */

/** The model as a download leaves it, in the app's data folder. */
function keepModel(dataFolder: string) {
  const [model] = itemModels('generate');
  const folder = join(dataFolder, 'generator', 'models', model.id);
  mkdirSync(folder, { recursive: true });
  for (const file of model.files) {
    const handle = openSync(join(folder, file.name), 'w');
    ftruncateSync(handle, file.bytes);
    closeSync(handle);
  }
}

const SERVER = require.resolve('@photo/platform-desktop/testing/sd-server.mjs');

test('the app runs the models the catalog names, with the same files', () => {
  const plain = ({ id, files }: (typeof GENERATOR_MODELS)[number]) => ({
    id,
    files: files.map(({ name, url, sha256, bytes, role }) => ({
      name,
      url,
      sha256,
      bytes,
      role,
    })),
  });
  expect(itemModels('generate').map(plain)).toEqual(
    GENERATOR_MODELS.map(plain),
  );
});

/** retouch's generate, its other ways left out. */
const generate = (args: Record<string, unknown>) => ({
  photoId: null,
  kind: 'generate',
  strokes: null,
  box: null,
  by: null,
  stepId: null,
  ...args,
});

test('fills the selection, the canvas or its new space with what the model makes, as a layer of variations', async ({
  launch,
  dataFolder,
}) => {
  keepModel(dataFolder);
  const { page } = await launch({ env: { PHOTO_DESKTOP_SD_SERVER: SERVER } });
  await openPhotos(page, [solidPhoto('wall.png', 300, 200, [40, 90, 200])]);
  const { url, token } = await connectClaudeCode(page, 'Make changes');
  const agent = await connectHttp(url, token);

  // The model is on this device.
  const models = (await agent.callTool('models', {})).structuredContent as {
    items: { item: string; state: string }[];
  };
  expect(models.items.find((item) => item.item === 'generate')?.state).toBe(
    'on this device',
  );

  // The selection: what is made of the picture around it, masked to it.
  const selected = await agent.callTool('select_area', {
    photoId: null,
    kind: 'rect',
    how: 'replace',
    xy: [0.4, 0.4, 0.2, 0.2],
    tolerance: null,
    contiguous: null,
    layerId: null,
    range: null,
    colors: null,
    strokes: null,
    channel: null,
    mask: null,
    people: null,
  });
  expect(selected.isError, JSON.stringify(selected.content)).toBeFalsy();
  const filled = await agent.callTool(
    'retouch',
    generate({ prompt: 'a window', count: 1 }),
  );
  expect(filled.isError, JSON.stringify(filled.content)).toBeFalsy();
  const fill = (
    await agent.callTool('get_photo', {
      photoId: null,
      detail: (filled.structuredContent as { stepId: string }).stepId,
    })
  ).structuredContent as {
    values: { mask: string; placement: { x: number; width: number } };
  };
  expect(fill.values.mask).toBe('rect');
  // The selection's 60 px and 48 px around it on each side, of 300.
  expect(fill.values.placement.x).toBeCloseTo(0.24, 2);
  expect(fill.values.placement.width).toBeCloseTo(0.52, 2);
  // What it was shown came back: the wall, as it was.
  const wall = (
    await agent.callTool('sample', {
      photoId: null,
      points: [{ x: 0.5, y: 0.5 }],
      size: null,
      region: null,
      upTo: null,
    })
  ).structuredContent as { samples: { hex: string }[] };
  expect(wall.samples[0].hex).toBe('#285ac8');

  // Without a selection (the fill let it go): a picture from the words over
  // the canvas.
  // Asked for, the generator's steps come as the call's progress.
  const progress: unknown[] = [];
  const made = await agent.callTool(
    'retouch',
    generate({ prompt: 'a red sky', count: 1 }),
    { onProgress: (each) => progress.push(each) },
  );
  expect(made.isError, JSON.stringify(made.content)).toBeFalsy();
  expect(progress.length).toBeGreaterThan(0);
  expect(progress.at(-1)).toMatchObject({ message: 'Generating' });
  const { stepId } = made.structuredContent as { stepId: string };
  const red = (
    await agent.callTool('sample', {
      photoId: null,
      points: [{ x: 0.5, y: 0.5 }],
      size: null,
      region: null,
      upTo: null,
    })
  ).structuredContent as { samples: { hex: string }[] };
  expect(red.samples[0].hex).toBe('#ff0000');

  // Two more of it, the first new one shown.
  const more = await agent.callTool(
    'retouch',
    generate({ prompt: 'a red sky', count: 2, stepId }),
  );
  expect(more.isError, JSON.stringify(more.content)).toBeFalsy();
  const step = (
    await agent.callTool('get_photo', { photoId: null, detail: stepId })
  ).structuredContent as { values: { variants: number; variant: number } };
  expect(step.values.variants).toBe(3);
  expect(step.values.variant).toBe(2);

  // Generative Expand: the canvas grows to the right, the new space made
  // on a Generated layer masked to all but the picture.
  const expanded = await agent.callTool('canvas_size', {
    photoId: null,
    width: 400,
    height: 200,
    reveal: null,
    anchor: 'left',
    color: null,
    fill: 'generate',
  });
  expect(expanded.isError, JSON.stringify(expanded.content)).toBeFalsy();
  const grown = expanded.structuredContent as {
    stepId: string;
    canvas: { width: number; height: number };
  };
  expect(grown.canvas).toEqual({ width: 400, height: 200 });
  const outward = (
    await agent.callTool('get_photo', { photoId: null, detail: grown.stepId })
  ).structuredContent as { values: { mask: string; maskInvert: boolean } };
  expect(outward.values).toMatchObject({ mask: 'rect', maskInvert: true });

  // The person is told once that the generator stays ready, and where to
  // stop it: Settings › On this device.
  const told = page
    .locator('[data-slot="toast"]')
    .filter({ hasText: 'The generator stays ready for 5 minutes' });
  await expect(told).toHaveCount(1);
  await told.getByRole('button', { name: 'Settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  const generator = settings.getByRole('region', { name: 'Generator' });
  await expect(generator).toContainText('Ready');
  await expect(generator).toContainText('other programs on this computer');
  await generator.getByRole('button', { name: 'Stop the generator' }).click();
  await expect(generator).toContainText('Off');
  await generator
    .getByLabel('Keep ready after a picture')
    .selectOption({ label: 'Until it is done' });
  // Kept for none: down as soon as a picture is made.
  const again = await agent.callTool(
    'retouch',
    generate({ prompt: 'a blue sky', count: 1 }),
  );
  expect(again.isError, JSON.stringify(again.content)).toBeFalsy();
  await expect(generator).toContainText('Off');
  await expect(
    generator.getByRole('button', { name: 'Stop the generator' }),
  ).toBeDisabled();

  // Reference Image: another open photo, green, shown to the model (the
  // stand-in answers with it), as it is now.
  const wallId = (
    (await agent.callTool('list_photos', {})).structuredContent as {
      editing: string;
    }
  ).editing;
  const green = (
    await agent.callTool('new_canvas', {
      width: 300,
      height: 200,
      background: '#20a040',
    })
  ).structuredContent as { photoId: string };
  const followed = await agent.callTool(
    'retouch',
    generate({
      photoId: wallId,
      prompt: 'a sky like this',
      references: [green.photoId],
    }),
  );
  expect(followed.isError, JSON.stringify(followed.content)).toBeFalsy();
  const like = (
    await agent.callTool('sample', {
      photoId: wallId,
      points: [{ x: 0.5, y: 0.5 }],
      size: null,
      region: null,
      upTo: null,
    })
  ).structuredContent as { samples: { hex: string }[] };
  expect(like.samples[0].hex).toBe('#20a040');
  const unknown = await agent.callTool(
    'retouch',
    generate({ photoId: wallId, prompt: 'x', references: ['nope'] }),
  );
  expect(JSON.stringify(unknown.content)).toContain(
    'nope is not an open photo',
  );
  await agent.close();
});
