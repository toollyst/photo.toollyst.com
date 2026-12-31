import type { JsonObject } from '@photo/director-mcp';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

/*
 * A photo asked to straighten itself, by every tool that can be asked: what
 * is found is written as the Lens correction's sliders, the same whichever
 * is asked, and no Upright is left on to be measured as it is drawn.
 */

const LENS = 'layer:lens-correction';
const documentOf = (window: MemoryWindow) => window.committed.get('beach.jpg');
const lensOf = (window: MemoryWindow) =>
  documentOf(window)?.steps.find(({ toolId }) => toolId === LENS);
const lensIdOf = (window: MemoryWindow) => lensOf(window)?.id ?? null;
const slidersOf = (window: MemoryWindow) => {
  const { rotate, vertical, horizontal, upright, constrain } =
    lensOf(window)?.values ?? {};
  return { rotate, vertical, horizontal, upright: upright ?? 'off', constrain };
};
const noteOf = ({ data }: { data: JsonObject }) => String(data.note ?? '');

/** The tools' ways to ask: what is asked, and the same of a photo that has a lens correction. */
const WAYS = ['add_layer', 'set_values', 'props', 'straighten'] as const;

async function ask(
  way: (typeof WAYS)[number],
  upright: 'auto' | 'vertical' | 'full' | 'level',
  prepare?: (window: MemoryWindow) => void,
) {
  const window = createMemoryWindow();
  prepare?.(window);
  const { call } = await connectAgent(window, 'auto');
  if (way === 'add_layer') {
    const said = await call('add_layer', {
      photoId: null,
      toolId: LENS,
      values: { upright },
      layerId: null,
    });
    return { window, said };
  }
  if (way === 'straighten') {
    const by = upright === 'vertical' ? 'upright' : upright;
    return { window, said: await call('straighten', { photoId: null, by }) };
  }
  await call('add_layer', {
    photoId: null,
    toolId: LENS,
    values: { vignette: 10 },
    layerId: null,
  });
  const stepId = lensIdOf(window);
  const said = await call('set_values', {
    photoId: null,
    stepId,
    values: way === 'props' ? null : { upright },
    props: way === 'props' ? { 'layer.upright': upright } : null,
    reset: null,
  });
  return { window, said };
}

describe('a photo that straightens itself', () => {
  test.each(WAYS)('has the same sliders by %s, and no Upright', async (way) => {
    const sliders = { rotate: 1, vertical: 20, upright: 'off' };
    for (const upright of ['auto', 'full'] as const) {
      const { window, said } = await ask(way, upright);
      expect(said.data).toMatchObject({ changed: true });
      expect(slidersOf(window)).toEqual({
        ...sliders,
        horizontal: 10,
        constrain: true,
      });
    }
    const { window } = await ask(way, 'vertical');
    expect(slidersOf(window)).toEqual({
      ...sliders,
      horizontal: 0,
      constrain: true,
    });
    // In one undo.
    const edits = way === 'add_layer' || way === 'straighten' ? 1 : 2;
    expect([...window.commits.values()][0]).toHaveLength(edits);
  });

  test.each(['add_layer', 'set_values', 'props'] as const)(
    'is only turned level by %s',
    async (way) => {
      const { window } = await ask(way, 'level');
      expect(slidersOf(window)).toMatchObject({
        rotate: -2,
        vertical: 0,
        horizontal: 0,
        upright: 'off',
      });
    },
  );

  test('is told why nothing is found, and set by the rest it is given', async () => {
    const lost = (window: MemoryWindow) => {
      window.perspective = async () => ({ problem: 'apart' });
    };
    for (const way of WAYS) {
      const { window, said } = await ask(way, 'auto', lost);
      expect(said.data.changed).toBe(false);
      expect(noteOf(said)).toContain('left and on the right');
      expect(lensOf(window)?.values.upright ?? 'off').toBe('off');
      if (way === 'add_layer' || way === 'straighten') {
        expect(documentOf(window)?.steps).toEqual([]);
      }
    }
    const window = createMemoryWindow();
    lost(window);
    const { call } = await connectAgent(window, 'auto');
    const added = await call('add_layer', {
      photoId: null,
      toolId: LENS,
      values: { upright: 'full', distortion: 12 },
      layerId: null,
    });
    expect(added.data.changed).toBe(true);
    expect(noteOf(added)).toContain('Not straightened: no turn and keystones');
    const set = await call('set_values', {
      photoId: null,
      stepId: lensIdOf(window),
      values: { upright: 'full', vignette: 5 },
      props: null,
      reset: null,
    });
    expect(set.data.changed).toBe(true);
    expect(noteOf(set)).toContain('Not straightened');
    expect(lensOf(window)?.values).toMatchObject({
      distortion: 12,
      vignette: 5,
    });
    expect(lensOf(window)?.values.upright ?? 'off').toBe('off');
  });

  test('says so when it is straight, and what it left', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    await call('straighten', { photoId: null, by: 'full' });
    const again = await call('straighten', { photoId: null, by: 'full' });
    expect(again.data).toMatchObject({ changed: false });
    expect(noteOf(again)).toContain('straight already');
    const { perspective } = window;
    window.perspective = async (...asked) => {
      const said = await perspective(...asked);
      if ('found' in said) said.found.said = 'uprights';
      return said;
    };
    const walls = await call('straighten', { photoId: null, by: 'upright' });
    expect(walls.data).toMatchObject({ changed: true });
    expect(noteOf(walls)).toContain('Only its walls stand');
    // Which walls to go by can still be drawn.
    const guided = await call('set_values', {
      photoId: null,
      stepId: lensIdOf(window),
      values: { upright: 'guided' },
      props: null,
      reset: null,
    });
    expect(guided.data).toMatchObject({ changed: true });
    expect(lensOf(window)?.values.upright).toBe('guided');
  });
});
