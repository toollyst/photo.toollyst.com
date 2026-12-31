import type { JsonValue } from '@photo/director-mcp';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent as connect } from '../connect';

/* The history as an agent reads and walks it. */

type Entry = {
  entryId: string;
  did: string;
  by?: string;
  undone?: boolean;
  left?: { leftId: string; edits: number; last: string }[];
};

const toolsOf = (window: ReturnType<typeof createMemoryWindow>) =>
  window.committed
    .get('beach.jpg')
    ?.steps.map((step) => step.toolId)
    .filter((toolId) => toolId !== 'layer:board');

const add = (
  call: Awaited<ReturnType<typeof connect>>['call'],
  toolId: string,
  values: Record<string, JsonValue> | null = null,
) => call('add_layer', { photoId: null, toolId, values, layerId: null });

describe('the history of a photo', () => {
  test('is listed edit by edit, says who did it, and is gone straight through', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'auto');
    await add(call, 'layer:adjust', { exposure: 35 });
    await add(call, 'layer:grain');
    await add(call, 'layer:shape');
    const { data } = await call('history', { photoId: null, action: 'list' });
    expect(data).toMatchObject({ count: 3, done: 3 });
    const entries = data.entries as Entry[];
    expect(entries.map(({ did }) => did)).toEqual([
      'Exposure 0 → 35',
      expect.stringMatching(/^Add /),
      expect.stringMatching(/^Add /),
    ]);
    expect(entries.every(({ by }) => by)).toBe(true);
    const gone = await call('history', {
      photoId: null,
      action: 'go',
      entryId: entries[0].entryId,
    });
    expect(gone.data).toMatchObject({
      changed: true,
      done: 1,
      at: 'Exposure 0 → 35',
    });
    expect(toolsOf(window)).toEqual(['layer:adjust']);
    // Something else there: what came after is left, and comes back.
    await add(call, 'layer:text');
    const left = (await call('history', { photoId: null, action: 'list' })).data
      .entries as Entry[];
    expect(left[0].left).toEqual([
      expect.objectContaining({ edits: 2, last: entries[2].did }),
    ]);
    await call('history', {
      photoId: null,
      action: 'bring_back',
      leftId: left[0].left?.[0].leftId ?? '',
    });
    expect(toolsOf(window)).toEqual([
      'layer:adjust',
      'layer:grain',
      'layer:shape',
    ]);
    await call('history', { photoId: null, action: 'go', entryId: null });
    expect(toolsOf(window)).toEqual([]);
    const undone = (await call('history', { photoId: null, action: 'list' }))
      .data;
    expect(undone).toMatchObject({ count: 3, done: 0 });
    expect((undone.entries as Entry[]).every((each) => each.undone)).toBe(true);
  });

  test('is read a page at a time from its end', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'auto');
    for (let n = 0; n < 5; n++) await add(call, 'layer:grain');
    const last = (
      await call('history', { photoId: null, action: 'list', limit: 2 })
    ).data;
    expect(last).toMatchObject({ count: 5, earlier: 3 });
    const [{ entryId }] = last.entries as Entry[];
    const before = (
      await call('history', {
        photoId: null,
        action: 'list',
        limit: 10,
        before: entryId,
      })
    ).data;
    expect(before.entries).toHaveLength(3);
    expect(before.earlier).toBeUndefined();
    await expect(
      call('history', { photoId: null, action: 'list', before: 'gone' }),
    ).rejects.toThrow('no edit gone');
  });

  test('is read by one who may only look, and walked only with permission', async () => {
    const window = createMemoryWindow();
    const auto = await connect(window, 'auto');
    await add(auto.call, 'layer:grain');
    const looking = await connect(window, 'ask');
    const { data } = await looking.call('history', {
      photoId: null,
      action: 'list',
    });
    expect(data.count).toBe(1);
    await expect(
      looking.call('history', { photoId: null, action: 'go', entryId: null }),
    ).rejects.toThrow('permission');
    expect(toolsOf(window)).toEqual(['layer:grain']);
  });

  test('it is let go of when asked, the photo as it is; not by one who only suggests', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'auto');
    await add(call, 'layer:adjust', { exposure: 35 });
    await add(call, 'layer:grain');
    await call('undo', { photoId: null, redo: false });
    const suggests = await connect(window, 'propose');
    await expect(
      suggests.call('history', { photoId: null, action: 'clear' }),
    ).rejects.toThrow('permission');
    const { data } = await call('history', { photoId: null, action: 'clear' });
    expect(data).toMatchObject({ cleared: 2 });
    const list = await call('history', { photoId: null, action: 'list' });
    expect(list.data).toMatchObject({ count: 0, done: 0 });
    expect(toolsOf(window)).toEqual(['layer:adjust']);
  });

  test('the photo is looked at as it was opened, at a snapshot and at an edit, on the canvas as it is now', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'ask');
    const auto = await connect(window, 'auto');
    await add(auto.call, 'layer:adjust', { exposure: 35 });
    const { data: taken } = await auto.call('snapshots', {
      photoId: null,
      action: 'take',
    });
    await add(auto.call, 'layer:grain');
    await add(auto.call, 'layer:transform', { rotate: 90 });
    const look = async (before: string) => {
      const { data } = await call('render_photo', {
        photoId: null,
        longestSide: 256,
        region: null,
        before,
      });
      expect(data).toMatchObject({ before });
      const { layers, keptOnly } = window.rendered.at(-1) ?? {};
      expect(keptOnly).toBe(true);
      return layers;
    };
    expect(await look('opened')).toEqual(['layer:transform']);
    expect(await look(String(taken.snapshotId))).toEqual([
      'layer:transform',
      'layer:adjust',
    ]);
    const { data } = await call('history', { photoId: null, action: 'list' });
    const [, grain] = data.entries as Entry[];
    expect(await look(grain.entryId)).toEqual([
      'layer:transform',
      'layer:adjust',
      'layer:grain',
    ]);
    // Nothing of the photo changed by looking.
    expect(toolsOf(window)).toEqual([
      'layer:transform',
      'layer:adjust',
      'layer:grain',
    ]);
    await expect(look('gone')).rejects.toThrow('There is no gone to show');
    // A trim over another picture would cut it elsewhere.
    await add(auto.call, 'layer:denoise', { strength: 50 });
    await add(auto.call, 'layer:trim');
    await expect(look('opened')).rejects.toThrow('wouldn’t lie on each other');
  });
});
