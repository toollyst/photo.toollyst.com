import type { JsonObject } from '@photo/director-mcp';
import { countLevels } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import { averageColor, histogramOf } from '../src/check/sample';
import { createMemoryWindow } from '../testing';
import { connectAgent } from './connect';

const pixels = (...colors: number[][]) => ({
  width: colors.length,
  height: 1,
  data: new Uint8ClampedArray(colors.flat()),
});

describe('the color sampler', () => {
  test('averages what shows, and says the color as the Info panel does', () => {
    expect(averageColor(pixels([255, 0, 0, 255]))).toEqual({
      hex: '#ff0000',
      rgb: [255, 0, 0],
      hsb: [0, 100, 100],
      lab: [54, 81, 70],
      // As far from skin as a pure red is.
      skin: -20,
    });
    // A see-through pixel adds nothing to the color, only to the alpha.
    expect(
      averageColor(pixels([0, 0, 255, 255], [255, 255, 255, 0])),
    ).toMatchObject({ hex: '#0000ff', alpha: 0.5 });
    expect(averageColor(pixels([9, 9, 9, 0]))).toBeNull();
  });
});

describe('the histogram', () => {
  test('gives each channel’s mean, median and spread, and what is clipped', () => {
    const counted = (...colors: number[][]) =>
      histogramOf(countLevels(pixels(...colors).data));
    const histogram = counted(
      [0, 0, 0, 255],
      [255, 255, 255, 255],
      [128, 128, 128, 255],
      [255, 0, 0, 255],
      [1, 2, 3, 0],
    );
    expect(histogram).toMatchObject({
      pixels: 4,
      // Luminosity: 0, 255, 128 and 77 (0.3 of red).
      luminosity: { mean: 115, median: 77 },
      red: { mean: 159.5, median: 128 },
      clipped: { shadows: 50, highlights: 50 },
      clear: 20,
    });
    expect(histogram?.bins).toHaveLength(16);
    expect(histogram?.bins[0]).toBe(25);
    expect(histogram?.bins[15]).toBe(25);
    expect(counted([0, 0, 0, 0])).toBeNull();
  });
});

describe('sample', () => {
  test('reads colors at points, the histogram, and what is below a layer', async () => {
    const window = createMemoryWindow([]);
    const { call, attempt } = await connectAgent(window, 'auto');
    await call('new_canvas', {
      width: 400,
      height: 200,
      background: '#ffffff',
      name: null,
      pages: null,
      gap: null,
    });
    const shape = (fill: string) =>
      call('add_layer', {
        photoId: null,
        toolId: 'layer:shape',
        values: {
          shape: 'rect',
          fill,
          placement: { x: 0, y: 0, width: 0.5, height: 1, rotation: 0 },
        },
        layerId: null,
      });
    const red = await shape('#ff0000');
    await shape('#0000ff');
    const args = {
      photoId: null,
      points: null,
      size: null,
      region: null,
      upTo: null,
    };

    const { data } = await call('sample', {
      ...args,
      points: [
        { x: 0.25, y: 0.5 },
        { x: 0.75, y: 0.5 },
      ],
      size: 5,
    });
    expect(data.size).toEqual({ width: 400, height: 200 });
    expect(data.samples).toEqual([
      expect.objectContaining({ px: [100, 100], hex: '#0000ff' }),
      expect.objectContaining({
        px: [300, 100],
        hex: '#ffffff',
        lab: [100, 0, 0],
      }),
    ]);
    // Points alone: no histogram.
    expect(data.histogram).toBeUndefined();

    // Nothing asked: the whole picture's histogram.
    const whole = (await call('sample', args)).data.histogram;
    expect(whole).toMatchObject({
      pixels: 400 * 200,
      clipped: { shadows: 50, highlights: 100 },
    });
    // Its right half only.
    expect(
      (
        await call('sample', {
          ...args,
          region: { x: 0.5, y: 0, width: 0.5, height: 1 },
        })
      ).data.histogram.luminosity,
    ).toEqual({ mean: 255, median: 255, stdDev: 0 });

    // The red rectangle and below it, without the blue on top.
    const below = await call('sample', {
      ...args,
      points: [{ x: 0.25, y: 0.5 }],
      upTo: red.data.stepId,
    });
    expect(below.data.samples[0].hex).toBe('#ff0000');
    expect((await attempt('sample', { ...args, upTo: 'nope' })).text).toContain(
      'no step or layer nope',
    );
  });

  test('counts the whole picture where the person’s histogram does, and draws only what isn’t there', async () => {
    const window = createMemoryWindow([]);
    const { call } = await connectAgent(window, 'auto');
    const args = {
      photoId: null,
      points: null,
      size: null,
      region: null,
      upTo: null,
    };
    await call('new_canvas', {
      width: 400,
      height: 200,
      background: '#808080',
      name: null,
      pages: null,
      gap: null,
    });
    const add = (toolId: string, values: JsonObject) =>
      call('add_layer', { photoId: null, toolId, values, layerId: null });
    const own = (await add('layer:adjust', { exposure: 10 })).data.stepId;
    const text = (
      await add('layer:shape', {
        shape: 'rect',
        fill: '#ffffff',
        placement: { x: 0, y: 0, width: 0.5, height: 1, rotation: 0 },
      })
    ).data.stepId;
    const highlights = async (upTo: string | null, more = {}) =>
      (await call('sample', { ...args, upTo, ...more })).data.histogram.clipped
        .highlights;
    const asked = () => window.counted.splice(0).map(({ after }) => after);

    expect(await highlights(null)).toBe(50);
    expect(await highlights(own)).toBe(0);
    expect(await highlights('source')).toBe(0);
    // All of it said as a part is all of it.
    const all = { x: 0, y: 0, width: 1, height: 1 };
    expect(await highlights(null, { region: all })).toBe(50);
    expect(asked()).toEqual([text, own, 'source', text]);

    // A layer's, and a part: drawn on their own.
    expect(await highlights(text)).toBe(50);
    const half = { x: 0, y: 0, width: 0.5, height: 1 };
    expect(await highlights(null, { region: half })).toBe(100);
    expect(asked()).toEqual([]);
  });

  test('of a proposal, is drawn on its own', async () => {
    const window = createMemoryWindow(['a.jpg']);
    const { call } = await connectAgent(window, 'propose');
    await call('add_layer', {
      photoId: null,
      toolId: 'layer:fill',
      values: { color: '#ffffff' },
      layerId: null,
    });
    const { data } = await call('sample', {
      photoId: null,
      points: null,
      size: null,
      region: null,
      upTo: null,
    });
    expect(data).toMatchObject({
      proposed: true,
      histogram: { luminosity: { mean: 255 } },
    });
    expect(window.counted).toEqual([]);
  });
});

describe('spots', () => {
  test('finds specks in even parts as points to heal, not a big shape', async () => {
    const window = createMemoryWindow([]);
    const { call } = await connectAgent(window, 'auto');
    await call('new_canvas', {
      width: 400,
      height: 200,
      background: '#c0c0c0',
      name: null,
      pages: null,
      gap: null,
    });
    const dot = (x: number, y: number, width: number, height: number) =>
      call('add_layer', {
        photoId: null,
        toolId: 'layer:shape',
        values: {
          shape: 'rect',
          fill: '#808080',
          placement: { x, y, width, height, rotation: 0 },
        },
        layerId: null,
      });
    await dot(0.25, 0.25, 0.01, 0.02);
    await dot(0.75, 0.5, 0.01, 0.02);
    await dot(0.4, 0.6, 0.3, 0.3);
    const { data } = await call('spots', {
      photoId: null,
      sensitivity: null,
      most: null,
    });
    const at = (data.spots as { at: { x: number; y: number } }[]).map(
      ({ at }) => [Math.round(at.x * 100), Math.round(at.y * 100)],
    );
    expect(at.sort((a, b) => a[0] - b[0])).toEqual([
      [26, 26],
      [76, 51],
    ]);
  });
});
