import { describe, expect, it } from 'vitest';

import { channelView, saveChannel, selectArea, stepZone } from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const RECT = { x: 0.1, y: 0.1, width: 0.3, height: 0.3 };

describe('channel views', () => {
  const photo = layered(
    layered(EMPTY, 'layer:levels').photo,
    'layer:encode',
  ).photo;

  it('shows a color channel in gray, over every layer and under the output', () => {
    const view = channelView(photo, 'green');
    if (!view) throw new Error('no view');
    const added = view.steps.find(
      (step) => step.toolId === 'layer:apply-image',
    );
    expect(added?.values).toMatchObject({
      channel: 'green',
      blend: 'source-over',
    });
    const zones = view.steps.map(stepZone);
    expect(zones.indexOf('export')).toBeGreaterThan(
      view.steps.indexOf(added as never),
    );
    // The photo is as it was.
    expect(
      photo.steps.some((step) => step.toolId === 'layer:apply-image'),
    ).toBe(false);
  });

  it('shows the selection as Quick Mask does, and a saved one white on black', () => {
    expect(channelView(photo, 'selection')).toBeNull();
    const selected = after(
      photo,
      selectArea(photo, { kind: 'rect', rect: RECT }),
    );
    const quick = channelView(selected, 'selection');
    expect(quick?.steps.at(-2)?.values).toMatchObject({
      color: '#ff0000',
      mask: 'area',
      maskInvert: true,
    });
    const saved = after(selected, saveChannel(selected, { name: 'Sky' }));
    const shown = channelView(saved, 'sky');
    const fills = shown?.steps.filter((step) => step.toolId === 'layer:fill');
    expect(fills?.map((step) => step.values.color)).toEqual([
      '#000000',
      '#ffffff',
    ]);
    expect(fills?.[1].values.maskSelection).toEqual(saved.channels?.[0].area);
    expect(channelView(saved, 'nothing')).toBeNull();
  });

  it('shows the edge as it is, with no mask softness of its own', () => {
    const selected = after(
      photo,
      selectArea(photo, { kind: 'rect', rect: RECT }),
    );
    const saved = after(selected, saveChannel(selected, { name: 'Sky' }));
    const masked = [
      ...(channelView(saved, 'selection')?.steps ?? []),
      ...(channelView(saved, 'sky')?.steps ?? []),
    ].filter((step) => step.values.mask === 'area');
    expect(masked).toHaveLength(2);
    for (const step of masked) expect(step.values.maskFeather).toBe(0);
  });
});
