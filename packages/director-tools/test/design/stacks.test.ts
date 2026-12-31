import { NO_INFO } from '@photo/doc';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const STACKS = { stackId: null, workIds: null, seconds: null };

/** A kept work taken `seconds` after 18:35:00. */
const work = (id: string, seconds: number): MemoryWindow['recent'][number] => ({
  id,
  name: `${id}.jpg`,
  editedAt: 0,
  editedBy: null,
  width: 10,
  height: 10,
  open: false,
  photo: 'file',
  createdAt: 0,
  edited: false,
  info: NO_INFO,
  file: { taken: `2026-09-29T18:35:${String(seconds).padStart(2, '0')}` },
});

describe('stacks for agents', () => {
  test('stacks by hand and by capture time, puts one on top, opens and takes apart', async () => {
    const window = createMemoryWindow();
    window.recent = [work('a', 0), work('b', 3), work('c', 30), work('d', 32)];
    const { call, attempt } = await connectAgent(window, 'auto');
    const auto = await call('stacks', {
      ...STACKS,
      action: 'auto',
      seconds: 5,
    });
    expect(auto.data.stacks).toMatchObject([
      { workIds: ['a', 'b'] },
      { workIds: ['c', 'd'] },
    ]);
    expect(auto.data.made).toHaveLength(2);
    const [first, second] = window.stacks_.map((stack) => stack.id);

    await call('stacks', { ...STACKS, action: 'top', workIds: ['b'] });
    await call('stacks', { ...STACKS, action: 'expand', stackId: first });
    // A stack one of them is in joins.
    await call('stacks', {
      ...STACKS,
      action: 'stack',
      workIds: ['work-rooftop', 'c'],
    });
    const list = await call('stacks', { ...STACKS, action: 'list' });
    expect(list.data.stacks).toMatchObject([
      { stackId: first, workIds: ['b', 'a'], expanded: true },
      { workIds: ['work-rooftop', 'c', 'd'] },
    ]);
    expect(window.stacks_.some((stack) => stack.id === second)).toBe(false);

    await call('stacks', { ...STACKS, action: 'remove', workIds: ['a'] });
    expect(window.stacks_).toHaveLength(1);
    const bad = await attempt('stacks', {
      ...STACKS,
      action: 'unstack',
      stackId: 'nope',
    });
    expect(bad.result.isError).toBe(true);
  });

  test('looking only lists them', async () => {
    const window = createMemoryWindow();
    const { attempt, call } = await connectAgent(window, 'ask');
    expect((await call('stacks', { ...STACKS, action: 'list' })).data).toEqual({
      stacks: [],
    });
    const refused = await attempt('stacks', {
      ...STACKS,
      action: 'stack',
      workIds: ['a', 'b'],
    });
    expect(refused.result.isError).toBe(true);
  });
});
