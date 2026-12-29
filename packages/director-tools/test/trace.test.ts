import { CanceledError } from '@photo/director-mcp';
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
      detail: 80,
      speck: 4,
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
        settings: { preset: 'logo', colors: 3, detail: 80, speck: 4 },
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

  test('counts the paths of a trace of many, and takes any number of colors', async () => {
    const window = createMemoryWindow();
    // Two hundred colors, a square each.
    window.tracedAs = {
      preset: 'photo',
      width: 200,
      height: 100,
      shapes: Array.from({ length: 200 }, (_, i) => {
        const x = (i % 20) * 10;
        const y = Math.floor(i / 20) * 10;
        return {
          color: `#${(i * 997).toString(16).padStart(6, '0').slice(-6)}`,
          path: [
            {
              closed: true,
              points: [
                { x, y },
                { x: x + 9, y },
                { x: x + 9, y: y + 9 },
              ],
            },
          ],
        };
      }),
    };
    const { call } = await connectAgent(window);
    const made = await call('trace', {
      photoId: null,
      preset: 'photo',
      colors: 200,
      detail: null,
      speck: null,
      from: null,
    });
    expect(window.traced[0].settings).toEqual({ preset: 'photo', colors: 200 });
    expect(made.data).toMatchObject({ pathCount: 200, colors: 200 });
    const paths = (documentOf(window)?.steps ?? []).filter(
      (step) => step.toolId === 'layer:path',
    );
    expect(paths).toHaveLength(200);
    // Counted, not listed: what the agent reads stays short.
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
      detail: null,
      speck: null,
      from: stepId,
    });
    expect(window.traced[0].settings).toEqual({ preset: 'sketch' });
    expect(window.traced[0].job.jobs?.map((job) => job.id)).toEqual([stepId]);
  });

  /** Waits until the window holds a trace, as a slow one is. */
  const held = async (window: ReturnType<typeof createMemoryWindow>) => {
    for (let n = 0; n < 100 && !window.stopTrace; n++) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    expect(window.stopTrace).not.toBeNull();
  };

  const TRACE = {
    photoId: null,
    preset: 'logo',
    colors: null,
    detail: null,
    speck: null,
    from: null,
  };

  test('the agent’s cancel stops the trace, and nothing comes of it', async () => {
    const window = createMemoryWindow();
    window.holdTrace = true;
    const { client, records } = await connectAgent(window, 'auto');
    const stop = new AbortController();
    const traced = client.callTool('trace', TRACE, { signal: stop.signal });
    await held(window);
    // notifications/cancelled for the call: the window's trace stops.
    stop.abort();
    await expect(traced).rejects.toBeInstanceOf(CanceledError);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(window.tracesStopped).toBe(1);
    expect(records.at(-1)).toMatchObject({
      tool: 'trace',
      outcome: 'canceled',
    });
    const photo = documentOf(window);
    expect(Object.values(photo?.groups ?? {})).not.toContainEqual(
      expect.objectContaining({ name: 'Image trace' }),
    );
    expect(window.commits.get('beach.jpg') ?? []).toEqual([]);

    // The next trace runs as ever.
    window.holdTrace = false;
    const again = await client.callTool('trace', TRACE);
    expect(again.isError).toBeFalsy();
  });

  test('a trace stopped in the window tells the agent plainly, and adds nothing', async () => {
    const window = createMemoryWindow();
    window.holdTrace = true;
    const { attempt } = await connectAgent(window, 'auto');
    const traced = attempt('trace', TRACE);
    await held(window);
    window.stopTrace?.();
    const { result, text } = await traced;
    expect(result.isError).toBe(true);
    expect(text).toContain('The trace was stopped');
    expect(text).toContain('nothing was added');
    expect(window.commits.get('beach.jpg') ?? []).toEqual([]);
  });

  test('says when the layer is not there', async () => {
    const { call } = await connectAgent(createMemoryWindow());
    await expect(
      call('trace', {
        photoId: null,
        preset: 'photo',
        colors: null,
        detail: null,
        speck: null,
        from: 'nope',
      }),
    ).rejects.toThrow('There is no layer nope.');
  });
});
