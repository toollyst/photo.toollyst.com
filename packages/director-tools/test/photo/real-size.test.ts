import { groundOf } from '@photo/doc';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

/** A photo of a level field under a horizon (0–1), with a person's picture put on it, their feet at 0.8. */
async function onField(horizon: number | null) {
  const window = createMemoryWindow(['field.jpg', 'person.png']);
  window.activeId = 'field.jpg';
  const [width, height] = [120, 80];
  window.answers = async ({ ask }) => {
    if (ask.kind !== 'depth') throw new Error(ask.kind);
    return {
      kind: 'depth',
      map: {
        width,
        height,
        endless: 100,
        data: Float32Array.from({ length: width * height }, (_, i) => {
          if (horizon === null) return 0;
          const under = (Math.floor(i / width) + 0.5) / height - horizon;
          return 100 * (1 - Math.max(0, under) / (1 - horizon));
        }),
      },
    };
  };
  const agent = await connectAgent(window, 'auto');
  const { data } = await agent.call('add_layer', {
    photoId: null,
    toolId: 'layer:image',
    values: {
      photos: ['person.png'],
      placement: { x: 0.4, y: 0.3, width: 0.2, height: 0.5, rotation: 0 },
    },
    layerId: null,
  });
  const id = data.stepId as string;
  const now = () => {
    const photo = window.committed.get('field.jpg');
    const step = photo?.steps.find((each) => each.id === id);
    return {
      ground: photo && groundOf(photo),
      box: step?.values.placement as { y: number; height: number },
    };
  };
  return { ...agent, id, now };
}

describe('real_size', () => {
  test('tells how tall it stands by the ground it finds, kept, then makes it as tall as it is said to be', async () => {
    const { call, id, now } = await onField(0.4);
    const told = await call('real_size', { photoId: null, id });
    expect(told.data.meters).toBeCloseTo(2, 1);
    expect(told.data.horizon).toBeCloseTo(0.4, 1);
    expect(told.data.camera).toBe(1.6);
    expect(now().ground).toBeTruthy();
    const { box } = now();

    const made = await call('real_size', { photoId: null, id, meters: 1 });
    expect(made.data.meters).toBe(1);
    expect(now().box.height).toBeCloseTo(box.height / 2, 1);
    expect(now().box.y + now().box.height).toBeCloseTo(box.y + box.height, 6);

    // As it is now: only told, no edit.
    const again = await call('real_size', { photoId: null, id });
    expect(again.data).toMatchObject({ meters: 1, camera: 1.6 });
  });

  test('goes by the horizon and the camera it is given, and says when it found none', async () => {
    const { call, id, now } = await onField(null);
    const none = await call('real_size', { photoId: null, id });
    expect(none.data.note).toContain('No ground was found');
    const { data } = await call('real_size', {
      photoId: null,
      id,
      horizon: 0.3,
      camera: 50,
    });
    expect(data).toMatchObject({ meters: 50, horizon: 0.3, camera: 50 });
    expect(data.note).toBeUndefined();
    expect(now().ground?.camera).toBe(50);
    // Over the horizon there is no telling.
    const high = await call('real_size', { photoId: null, id, horizon: 0.95 });
    expect(high.data.meters).toBeNull();
  });

  test('takes a picture put on the photo, nothing else', async () => {
    const { attempt, call } = await onField(0.4);
    const words = await call('add_layer', {
      photoId: null,
      toolId: 'layer:text',
      values: null,
      layerId: null,
    });
    const said = await attempt('real_size', {
      photoId: null,
      id: words.data.stepId,
      meters: 1,
    });
    expect(said.result.isError).toBe(true);
    expect(said.text).toContain('with a picture on it');
  });
});
