import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

/*
 * The white balance dropper and Auto as an agent uses them: where the values
 * go on a photo and on a RAW, how a RAW's exposure is said, and why a place
 * or a photo is refused.
 */

const steps = (window: ReturnType<typeof createMemoryWindow>, id: string) =>
  window.committed.get(id)?.steps ?? [];

/** A window with a photo and a RAW, both of one warm gray. */
function windowOf(color = '#8c806c') {
  const window = createMemoryWindow(['a.jpg', 'b.arw']);
  window.raws.add('b.arw');
  for (const id of ['a.jpg', 'b.arw']) {
    window.canvases.set(id, { width: 400, height: 300, color });
  }
  return window;
}

const AT = { x: 0.5, y: 0.5 };

describe('the white balance dropper', () => {
  test('sets temperature and tint where the photo has them, one change', async () => {
    const window = windowOf();
    const { call } = await connectAgent(window, 'auto');
    const { data } = await call('pick_white_balance', {
      photoId: 'a.jpg',
      at: AT,
    });
    // 140, 128, 108: 32 between red and blue, 0.8 a unit.
    expect(data).toMatchObject({
      changed: true,
      did: 'White balance',
      temperature: -40,
      tint: 10,
    });
    expect(data.short).toBeUndefined();
    expect(steps(window, 'a.jpg')).toMatchObject([
      { toolId: 'layer:adjust', values: { temperature: -40, tint: 10 } },
    ]);
    const raw = await call('pick_white_balance', { photoId: 'b.arw', at: AT });
    expect(raw.data).toMatchObject({ changed: true });
    expect(steps(window, 'b.arw')).toMatchObject([
      {
        toolId: 'layer:raw',
        values: {
          linear: 'camera-b.arw',
          temperature: raw.data.temperature,
          tint: raw.data.tint,
        },
      },
    ]);
  });

  test('says how far the sliders fell short, and why a place gives none', async () => {
    const far = await connectAgent(windowOf('#fab450'), 'auto');
    const { data } = await far.call('pick_white_balance', {
      photoId: 'a.jpg',
      at: AT,
    });
    expect(data).toMatchObject({ temperature: -100, short: true });
    for (const [color, why] of [
      ['#ffffff', 'clipped'],
      ['#050403', 'too dark'],
    ]) {
      const window = windowOf(color);
      const { attempt } = await connectAgent(window, 'auto');
      for (const photoId of ['a.jpg', 'b.arw']) {
        const refused = await attempt('pick_white_balance', {
          photoId,
          at: AT,
        });
        expect(refused.text, photoId).toContain(why);
        expect(steps(window, photoId)).toEqual([]);
      }
    }
  });

  test('changes nothing under a hidden Adjust, and says which', async () => {
    const window = windowOf();
    const { call, attempt } = await connectAgent(window, 'auto');
    const { data } = await call('add_layer', {
      photoId: 'a.jpg',
      toolId: 'layer:adjust',
      values: { contrast: 5 },
      layerId: null,
    });
    await call('set_hidden', {
      photoId: 'a.jpg',
      id: data.stepId,
      hidden: true,
    });
    const before = steps(window, 'a.jpg');
    const refused = await attempt('pick_white_balance', {
      photoId: 'a.jpg',
      at: AT,
    });
    expect(refused.text).toContain('hidden');
    const auto = await call('copy_to_all_photos', {
      photoId: 'a.jpg',
      action: 'auto',
    });
    expect(JSON.stringify(auto.data)).toContain('is hidden');
    expect(steps(window, 'a.jpg')).toEqual(before);
  });
});

test('Auto and matching exposures say a RAW’s exposure is in stops', async () => {
  const window = windowOf('#303030');
  const { call } = await connectAgent(window, 'auto');
  const { data } = await call('copy_to_all_photos', {
    photoId: 'a.jpg',
    to: ['a.jpg', 'b.arw'],
    only: ['tone'],
    action: 'auto',
  });
  expect(data.photos).toMatchObject([
    { photoId: 'a.jpg', changed: true },
    {
      photoId: 'b.arw',
      changed: true,
      exposureIn: expect.stringContaining('stops'),
    },
  ]);
  expect(JSON.stringify((data.photos as object[])[0])).not.toContain('stops');
  expect(steps(window, 'b.arw')[0]).toMatchObject({ toolId: 'layer:raw' });
});
