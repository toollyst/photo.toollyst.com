import { describe, expect, test } from 'vitest';

import { createMemoryWindow, faceAt } from '../../testing';
import { connectAgent } from '../connect';

const PHOTO = 'beach.jpg';
const OTHERS = [
  {
    photo: 'near.jpg',
    name: 'near.jpg',
    points: faceAt(0.5, 0.5, 0.3),
    amiss: [],
  },
  {
    photo: 'aside.jpg',
    name: 'aside.jpg',
    points: faceAt(0.4, 0.4, 0.2),
    amiss: ['turned' as const],
  },
];

async function start(faces = 1) {
  const window = createMemoryWindow();
  window.faces.set(
    PHOTO,
    Array.from({ length: faces }, (_, i) => faceAt(0.3 + i * 0.4, 0.4, 0.25)),
  );
  window.openEyes_.set(PHOTO, OTHERS);
  return { window, agent: await connectAgent(window, 'auto') };
}

describe('open_eyes', () => {
  test('lists the photos of them with open eyes, and what may show', async () => {
    const { window, agent } = await start();
    const { data } = await agent.call('open_eyes', {
      photoId: null,
      face: 1,
    });
    expect(data.photos).toEqual([
      { photo: 'near.jpg', name: 'near.jpg' },
      {
        photo: 'aside.jpg',
        name: 'aside.jpg',
        may: ['their head is turned another way'],
      },
    ]);
    expect(data.note).toContain('7 photos');
    expect(window.committed.get(PHOTO)?.steps ?? []).toEqual([]);
  });

  test('puts the eyes of one on the face, and of another in their place', async () => {
    const { window, agent } = await start();
    const put = (from: string) =>
      agent.call('open_eyes', { photoId: null, face: 1, from });
    const { data } = await put('near.jpg');
    const steps = () => window.committed.get(PHOTO)?.steps ?? [];
    expect(steps()).toMatchObject([{ id: data.stepId, toolId: 'layer:patch' }]);
    const [{ values }] = steps();
    expect(values.asset).toBeTruthy();
    window.eyesEdge = 50;
    const again = await put('aside.jpg');
    expect(again.data.stepId).toBe(data.stepId);
    expect(again.data.note).toContain('edge may show');
    expect(steps()).toHaveLength(1);
    expect(steps()[0].values.asset).not.toBe(values.asset);
  });

  test('says which face there is none of, and a photo that has no open eyes of them', async () => {
    const { window, agent } = await start(2);
    const ask = (input: Record<string, unknown>) =>
      agent.attempt('open_eyes', { photoId: null, face: 1, ...input });
    expect((await ask({ face: 3 })).text).toContain('2 found');
    expect((await ask({ from: 'none.jpg' })).text).toContain('eyes open');
    window.openEyes_.clear();
    expect((await ask({})).text).toContain('too small');
  });
});
