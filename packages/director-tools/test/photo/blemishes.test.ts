import { describe, expect, test } from 'vitest';

import { createMemoryWindow, faceAt } from '../../testing';
import { connectAgent } from '../connect';

const mark = (x: number, kind: 'sore' | 'mole', strength = 0.3) => ({
  x,
  y: 0.4,
  size: 0.01,
  strength,
  kind,
  fine: false,
  sure: 2,
  face: 0,
});

const PHOTO = 'beach.jpg';

async function start(marks = [mark(0.4, 'sore'), mark(0.5, 'mole')]) {
  const window = createMemoryWindow();
  window.faces.set(PHOTO, [faceAt(0.45, 0.4, 0.3)]);
  window.blemishes.set(PHOTO, marks);
  return { window, agent: await connectAgent(window, 'auto') };
}

describe('heal_blemishes', () => {
  test('heals the sores on a layer of their own and tells of the moles', async () => {
    const { window, agent } = await start();
    const { data } = await agent.call('heal_blemishes', { photoId: null });
    expect(data).toMatchObject({
      healed: 1,
      left: [{ at: [0.5, 0.4], size: 0.01 }],
    });
    const steps = window.committed.get(PHOTO)?.steps ?? [];
    expect(steps).toMatchObject([
      { toolId: 'layer:heal', name: 'Blemishes', id: data.stepId },
    ]);
    expect(steps[0].values.strokes).toMatchObject([{ points: [0.4, 0.4] }]);
  });

  test('goes over the same layer again, moles too when they are asked for', async () => {
    const { window, agent } = await start();
    await agent.call('heal_blemishes', { photoId: null });
    const { data } = await agent.call('heal_blemishes', {
      photoId: null,
      own: true,
    });
    expect(data).toMatchObject({ healed: 2, left: [] });
    expect(window.committed.get(PHOTO)?.steps).toHaveLength(1);
  });

  test('says when there is nothing to heal, or no face', async () => {
    const { window, agent } = await start([mark(0.5, 'mole')]);
    const none = await agent.attempt('heal_blemishes', { photoId: null });
    expect(none.text).toContain('which stay');
    window.faces.set(PHOTO, []);
    const gone = await agent.attempt('heal_blemishes', { photoId: null });
    expect(gone.text).toContain('No face');
  });
});
