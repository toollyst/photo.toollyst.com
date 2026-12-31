import type { JsonObject } from '@photo/director-mcp';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

async function agent() {
  const window = createMemoryWindow();
  const { call } = await connectAgent(window, 'auto');
  const add = async (toolId: string, values: JsonObject = {}, more = {}) =>
    (
      await call('add_layer', {
        photoId: null,
        toolId,
        values,
        layerId: null,
        ...more,
      })
    ).data;
  const kinds = () =>
    (window.committed.get('beach.jpg')?.steps ?? []).map((step) =>
      step.toolId.slice('layer:'.length),
    );
  const read = async () =>
    (await call('get_photo', { photoId: null, detail: 'layers' })).data;
  return { add, call, kinds, read };
}

describe('add_layer: the photo’s own settings', () => {
  test('go in their order whatever is added first, as a person’s do', async () => {
    const { add, kinds } = await agent();
    await add('layer:color-grading', { shadowsSaturation: 40 });
    await add('layer:mixer', { blueSaturation: 30 });
    await add('layer:point-color', { color: '#336699' });
    await add('layer:point-color', { color: '#996633' });
    await add('layer:black-white');
    await add('layer:adjust', { exposure: 5 });
    expect(kinds()).toEqual([
      'adjust',
      'black-white',
      'mixer',
      'point-color',
      'point-color',
      'color-grading',
    ]);
  });

  test('a second one, one with a mask, an effect: on top', async () => {
    const { add, kinds } = await agent();
    await add('layer:color-grading', { shadowsSaturation: 40 });
    await add('layer:mixer', { mask: 'subject' });
    await add('layer:color-grading', { shadowsHue: 200 });
    await add('layer:grain');
    expect(kinds()).toEqual([
      'color-grading',
      'mixer',
      'color-grading',
      'grain',
    ]);
  });

  test('once the photo has layers: over them all, as before', async () => {
    const { add, kinds } = await agent();
    await add('layer:color-grading', { shadowsSaturation: 40 });
    await add('layer:text');
    await add('layer:black-white');
    expect(kinds()).toEqual(['color-grading', 'board', 'text', 'black-white']);
  });
});

test('get_photo says a color the photo’s Black & white leaves nothing is not drawn, and why', async () => {
  const { add, call, read } = await agent();
  await add('layer:mixer', { blueSaturation: 30 });
  const gray = await add('layer:black-white');
  const layers = async () => (await read()).layers as JsonObject[];
  const mixer = (all: JsonObject[]) =>
    all.find(({ toolId }) => toolId === 'layer:mixer');
  expect(mixer(await layers())).toMatchObject({
    hidden: true,
    note: expect.stringContaining('black and white'),
  });
  await call('set_hidden', { photoId: null, id: gray.stepId, hidden: true });
  const color = mixer(await layers());
  expect(color).not.toHaveProperty('hidden');
  expect(color).not.toHaveProperty('note');
});
