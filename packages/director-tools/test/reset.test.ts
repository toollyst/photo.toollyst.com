import type { JsonObject } from '@photo/director-mcp';
import { changedValues, ownValues, resetStepValues, settle } from '@photo/doc';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../testing';
import { connectAgent } from './connect';

const BOX = { x: 0.2, y: 0.1, width: 0.4, height: 0.5, rotation: 0 };

async function agent() {
  const window = createMemoryWindow();
  const { call } = await connectAgent(window, 'auto');
  const add = async (toolId: string, values: JsonObject) =>
    (await call('add_layer', { photoId: null, toolId, values, layerId: null }))
      .data.stepId as string;
  const set = (stepId: string, more: JsonObject) =>
    call('set_values', { photoId: null, stepId, values: null, ...more });
  const document = () => {
    const found = window.committed.get('beach.jpg');
    if (!found) throw new Error('nothing committed');
    return found;
  };
  const valuesOf = (id: string) =>
    document().steps.find((step) => step.id === id)?.values ?? {};
  return { add, set, document, valuesOf };
}

describe('set_values reset', () => {
  test('leaves the document a person’s resets leave, by name and all', async () => {
    const { add, set, document, valuesOf } = await agent();
    const id = await add('layer:blur', { radius: 40, opacity: 50 });
    await set(id, { values: { method: 'motion', distance: 20 } });

    const before = document();
    const byHand = (what: Parameters<typeof resetStepValues>[2]) => {
      const edit = resetStepValues(before, id, what);
      if (!edit) throw new Error('nothing to do');
      return settle(before, edit).steps;
    };
    await set(id, { reset: ['distance'] });
    expect(document().steps).toEqual(byHand({ keys: ['distance'] }));

    await set(id, { values: { distance: 20 } });
    expect(document().steps).toEqual(before.steps);
    await set(id, { reset: 'all' });
    expect(document().steps).toEqual(
      byHand({ within: ownValues('layer:blur') }),
    );
    expect(valuesOf(id)).toMatchObject({
      method: 'gaussian',
      radius: 1.5,
      opacity: 50,
    });
  });

  test('resets first, then sets', async () => {
    const { add, set, valuesOf } = await agent();
    const id = await add('layer:adjust', { exposure: 40, contrast: 10 });
    await set(id, { reset: 'all', values: { contrast: 5 } });
    expect(valuesOf(id)).toMatchObject({ exposure: 0, contrast: 5 });
  });

  test('refuses what has no default, saying why, and changes nothing', async () => {
    const { add, set, document } = await agent();
    const id = await add('layer:text', { text: 'Hello', lineHeight: 2 });
    const before = document();
    const refused = set(id, { reset: ['text', 'lineHeight', 'nope'] });
    await expect(refused).rejects.toThrow('- text: what was made or chosen');
    await expect(refused).rejects.toThrow('- nope: Text has no such field');
    await expect(refused).rejects.not.toThrow('- lineHeight');
    expect(document()).toBe(before);
  });

  test('turns back a box that holds its own place, and says so', async () => {
    const { add, set, valuesOf } = await agent();
    const id = await add('layer:path', { placement: { ...BOX, rotation: 30 } });
    const { data } = await set(id, { reset: ['placement'] });
    expect(data.note).toContain('its place and size');
    expect(valuesOf(id).placement).toMatchObject(BOX);
    await expect(set(id, { reset: ['placement'] })).rejects.toThrow(
      'it is not turned',
    );
  });
});

test('nothing differs once an agent reset everything', async () => {
  const { add, set, document } = await agent();
  const id = await add('layer:selective-color', {
    redsCyan: 10,
    blacksBlack: 5,
  });
  await set(id, { reset: 'all' });
  const step = document().steps.find((each) => each.id === id);
  if (!step) throw new Error('gone');
  expect(changedValues(document(), step).size).toBe(0);
});
