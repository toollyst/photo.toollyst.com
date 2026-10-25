import { describe, expect, test } from 'vitest';

import { tone } from '../src/check/pixels';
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
    });
    // A see-through pixel adds nothing to the color, only to the alpha.
    expect(
      averageColor(pixels([0, 0, 255, 255], [255, 255, 255, 0])),
    ).toMatchObject({ hex: '#0000ff', alpha: 0.5 });
    expect(averageColor(pixels([9, 9, 9, 0]))).toBeNull();
  });

  test('says a color past white or outside sRGB as the engine holds it', () => {
    // Twice as bright as white in red; green below sRGB's edge.
    const levels = Float32Array.of(510, -25.5, 127.5, 255);
    const read = averageColor({
      ...pixels([255, 0, 128, 255]),
      levels,
    });
    expect(read).toMatchObject({
      hex: '#ff0080',
      rgb: [255, 0, 128],
      float: [2, -0.1, 0.5],
    });
    // Within 0–1 it says nothing more.
    expect(
      averageColor({
        ...pixels([255, 0, 128, 255]),
        levels: Float32Array.of(255, 0, 127.5, 255),
      }),
    ).not.toHaveProperty('float');
  });
});

describe('the histogram', () => {
  test('gives each channel’s mean, median and spread, and what is clipped', () => {
    const histogram = histogramOf(
      pixels(
        [0, 0, 0, 255],
        [255, 255, 255, 255],
        [128, 128, 128, 255],
        [255, 0, 0, 255],
        [1, 2, 3, 0],
      ),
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
    expect(histogramOf(pixels([0, 0, 0, 0]))).toBeNull();
    expect(histogram).not.toHaveProperty('pastWhite');
  });

  test('says how much is brighter than white, which the bytes cut', () => {
    const bright = {
      ...pixels([255, 255, 255, 255], [255, 128, 0, 255], [9, 9, 9, 0]),
      // A highlight at four times white, a white just white, and one clear.
      levels: Float32Array.of(
        1020,
        1020,
        900,
        255,
        255,
        128,
        0,
        255,
        9,
        9,
        9,
        0,
      ),
    };
    expect(histogramOf(bright)).toMatchObject({ pixels: 2, pastWhite: 50 });
    expect(tone(bright)).toMatchObject({ pastWhite: 50 });
    expect(tone(pixels([255, 255, 255, 255]))).not.toHaveProperty('pastWhite');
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
