import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../testing';
import { connectAgent } from './connect';

const documentOf = (window: ReturnType<typeof createMemoryWindow>) =>
  window.drafts.get('beach.jpg') ?? window.committed.get('beach.jpg');

describe('trace', () => {
  test('proposes the traced shapes as path layers on one new layer on top', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window);
    const made = await call('trace', {
      photoId: null,
      preset: 'logo',
      colors: 3,
      from: null,
    });
    expect(made.data).toMatchObject({
      changed: true,
      proposed: true,
      did: 'Image trace',
    });
    expect(window.traced).toEqual([
      {
        photoId: 'beach.jpg',
        job: { under: [] },
        settings: { preset: 'logo', colors: 3 },
      },
    ]);
    const photo = documentOf(window);
    const layerId = made.data.layerId as string;
    expect(photo?.groups[layerId]).toMatchObject({
      name: 'Image trace',
      board: true,
    });
    const paths = (photo?.steps ?? []).filter(
      (step) => step.toolId === 'layer:path',
    );
    expect(paths.map((step) => step.values.fill)).toEqual([
      '#ffffff',
      '#dc1414',
      '#1428dc',
    ]);
    expect(made.data.paths).toEqual(
      paths.map((step) => ({ stepId: step.id, fill: step.values.fill })),
    );
    // The points stay in the document, not in what the agent reads.
    expect(made.text.length).toBeLessThan(1500);
  });

  test('traces one layer alone', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const shape = await call('add_layer', {
      photoId: null,
      toolId: 'layer:shape',
      values: {},
      layerId: null,
    });
    const stepId = shape.data.stepId as string;
    await call('trace', {
      photoId: null,
      preset: 'sketch',
      colors: null,
      from: stepId,
    });
    expect(window.traced[0].settings).toEqual({ preset: 'sketch' });
    expect(window.traced[0].job.jobs?.map((job) => job.id)).toEqual([stepId]);
  });

  test('says when the layer is not there', async () => {
    const { call } = await connectAgent(createMemoryWindow());
    await expect(
      call('trace', {
        photoId: null,
        preset: 'photo',
        colors: null,
        from: 'nope',
      }),
    ).rejects.toThrow('There is no layer nope.');
  });
});
