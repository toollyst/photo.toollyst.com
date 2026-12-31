import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const documentOf = (window: MemoryWindow, photoId: string) =>
  window.drafts.get(photoId) ?? window.committed.get(photoId);

const ACTIONS = {
  photoId: null,
  id: null,
  name: null,
  count: null,
  on: null,
  command: null,
};

const ADD = { photoId: 'a.jpg', layerId: null, name: null };

describe('actions for agents', () => {
  test('records edits, plays them on other photos, and on works in Recent', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.jpg', 'c.jpg']);
    window.recent = [
      {
        id: 'kept-1',
        name: 'kept.jpg',
        editedAt: 0,
        width: 10,
        height: 10,
        open: false,
        photo: 'file',
        createdAt: 0,
        edited: false,
      },
    ] as unknown as MemoryWindow['recent'];
    const { call, attempt } = await connectAgent(window, 'auto');
    await call('actions', {
      ...ACTIONS,
      photoId: 'a.jpg',
      action: 'record',
      name: 'Warm',
    });
    const added = await call('add_layer', {
      ...ADD,
      toolId: 'layer:levels',
      values: null,
    });
    await call('set_values', {
      photoId: 'a.jpg',
      stepId: added.data.stepId,
      values: { gamma: 1.3 },
    });
    const kept = await call('actions', { ...ACTIONS, action: 'stop' });
    expect(kept.data.name).toBe('Warm');
    expect(kept.data.commands).toHaveLength(2);

    const played = await call('actions', {
      ...ACTIONS,
      action: 'play',
      id: 'warm',
      on: ['b.jpg', 'c.jpg', 'kept-1', 'nothing'],
    });
    expect(played.data.photos).toMatchObject([
      { photoId: 'b.jpg', changed: true },
      { photoId: 'c.jpg', changed: true },
      { workId: 'kept-1', changed: true },
    ]);
    expect(played.data.missing).toEqual(['nothing']);
    const levels = documentOf(window, 'b.jpg')?.steps.find(
      (step) => step.toolId === 'layer:levels',
    );
    expect(levels?.values.gamma).toBe(1.3);

    // Off, the second command no longer plays.
    await call('actions', {
      ...ACTIONS,
      action: 'change',
      id: kept.data.id,
      command: {
        index: 1,
        on: false,
        values: null,
        anew: null,
        to: null,
        remove: null,
      },
    });
    const list = await call('actions', { ...ACTIONS, action: 'list' });
    expect(list.data.actions).toMatchObject([
      { name: 'Warm', commands: [{}, { on: false }] },
    ]);

    // The last undo steps, after the fact.
    const after = await call('actions', {
      ...ACTIONS,
      photoId: 'a.jpg',
      action: 'from_history',
      count: 1,
      name: 'Gamma',
    });
    expect(after.data.commands).toHaveLength(1);
    await call('actions', { ...ACTIONS, action: 'remove', id: 'Gamma' });

    const wrong = await attempt('actions', {
      ...ACTIONS,
      action: 'play',
      id: 'nothing',
    });
    expect(wrong.result.isError).toBe(true);
  });

  test('says why an action could not be kept, and the recording goes on to stop again (RT-156)', async () => {
    const window = createMemoryWindow(['a.jpg']);
    const { call, attempt } = await connectAgent(window, 'auto');
    await call('actions', {
      ...ACTIONS,
      photoId: 'a.jpg',
      action: 'record',
      name: 'Warm',
    });
    await call('add_layer', { ...ADD, toolId: 'layer:levels', values: null });
    window.actionsFailing = 'The disk is full.';
    const stopped = await attempt('actions', { ...ACTIONS, action: 'stop' });
    expect(stopped.result.isError).toBe(true);
    expect(stopped.text).toBe(
      'Couldn’t save the action: The disk is full. The recording goes on: "stop" again keeps it.',
    );
    const late = await attempt('actions', {
      ...ACTIONS,
      photoId: 'a.jpg',
      action: 'from_history',
      count: 1,
      name: 'Late',
    });
    expect(late.text).toBe('Couldn’t save the action: The disk is full.');

    window.actionsFailing = null;
    const kept = await call('actions', { ...ACTIONS, action: 'stop' });
    expect(kept.data).toMatchObject({ name: 'Warm', commands: [{}] });
  });

  test('proposing plays as a proposal; works in Recent take permission to make changes', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.jpg']);
    const auto = await connectAgent(window, 'auto');
    await auto.call('add_layer', {
      ...ADD,
      toolId: 'layer:levels',
      values: null,
    });
    await auto.call('actions', {
      ...ACTIONS,
      photoId: 'a.jpg',
      action: 'from_history',
      count: 1,
      name: 'Levels',
    });
    const { call, attempt } = await connectAgent(window, 'propose');
    const played = await call('actions', {
      ...ACTIONS,
      action: 'play',
      id: 'Levels',
      on: ['b.jpg'],
    });
    expect(played.data.photos).toMatchObject([
      { photoId: 'b.jpg', proposed: true },
    ]);
    const refused = await attempt('actions', {
      ...ACTIONS,
      action: 'play',
      id: 'Levels',
      on: ['kept-1'],
    });
    expect(refused.result.isError).toBe(true);
  });
});
