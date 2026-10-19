import { FEATURES } from '@photo/doc';
import { describe, expect, test } from 'vitest';

import { FEATURE_TOOLS } from '../src/document/read';
import { createMemoryWindow } from '../testing';
import { connectAgent } from './connect';

describe('what a photo offers, for an agent', () => {
  test('every feature has a tool that does it, and every such tool is there', async () => {
    const { server } = await connectAgent(createMemoryWindow(), 'auto');
    const names = new Set(server.tools().map((tool) => tool.name));
    const missing = FEATURES.filter(
      (feature) => feature.use !== 'layer' && !FEATURE_TOOLS[feature.id],
    ).map((feature) => feature.id);
    expect(missing).toEqual([]);
    expect(
      Object.values(FEATURE_TOOLS).filter((name) => !names.has(name)),
    ).toEqual([]);
  });

  test('lists them by what they work on, as the selection changes', async () => {
    const { call } = await connectAgent(createMemoryWindow(), 'auto');
    const one = await call('add_layer', {
      photoId: null,
      toolId: 'layer:shape',
      values: { shape: 'rect' },
      layerId: null,
    });
    const two = await call('add_layer', {
      photoId: null,
      toolId: 'layer:shape',
      values: { shape: 'ellipse' },
      layerId: null,
    });
    const selected = await call('get_features', {
      photoId: null,
      select: one.data.stepId,
      picked: null,
    });
    expect(selected.data.on.shape).toContain('to-path (layer)');
    const picked = await call('get_features', {
      photoId: null,
      select: null,
      picked: [one.data.stepId, two.data.stepId],
    });
    expect(picked.data.on.several).toContain('combine (combine_shapes)');
  });
});
