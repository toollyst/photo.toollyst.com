import { describe, expect, test } from 'vitest';

import { propInput } from '../../src';
import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const steps = (window: MemoryWindow, photoId = 'beach.jpg') =>
  (window.drafts.get(photoId) ?? window.committed.get(photoId))?.steps ?? [];

const appearanceOf = (window: MemoryWindow, id: unknown) =>
  steps(window).find((step) => step.id === id)?.values.appearance;

describe('appearance', () => {
  test('set_values sets a shape’s more fills and strokes', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const added = await call('add_layer', {
      photoId: null,
      toolId: 'layer:shape',
      values: {
        shape: 'rect',
        fill: '#ffffff',
        appearance: [{ type: 'stroke', color: '#ff0000', width: 3 }],
      },
      layerId: null,
    });
    const { stepId } = added.data;
    expect(appearanceOf(window, stepId)).toEqual([
      { type: 'stroke', color: '#ff0000', width: 3 },
    ]);
    const set = await call('set_values', {
      photoId: null,
      stepId,
      values: {
        appearance: [
          {
            type: 'stroke',
            color: '#ff0000',
            width: 3,
            blend: 'multiply',
            opacity: 50,
          },
          { type: 'fill', paint: 'radial', behind: true, x: 2, y: 2 },
        ],
      },
    });
    expect(set.data).toMatchObject({ changed: true });
    expect(appearanceOf(window, stepId)).toEqual([
      {
        type: 'stroke',
        color: '#ff0000',
        width: 3,
        blend: 'multiply',
        opacity: 50,
      },
      { type: 'fill', paint: 'radial', behind: true, x: 2, y: 2 },
    ]);
  });

  test('is offered on a selected shape, through set_values', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const added = await call('add_layer', {
      photoId: null,
      toolId: 'layer:text',
      values: { text: 'Sale' },
      layerId: null,
    });
    const features = await call('get_features', {
      photoId: null,
      select: added.data.stepId,
      picked: null,
    });
    expect(JSON.stringify(features.data)).toContain('appearance (set_values)');
  });

  test('takes the whole list, each entry checked', () => {
    const input = propInput({
      type: 'appearance',
      label: 'Appearance',
      default: [],
      of: 'short',
    });
    expect(
      input?.safeParse([{ type: 'stroke', width: 2, dash: 'dotted' }]).success,
    ).toBe(true);
    expect(input?.safeParse([{ type: 'glow' }]).success).toBe(false);
    expect(input?.safeParse([{ type: 'fill', opacity: 120 }]).success).toBe(
      false,
    );
  });
});
