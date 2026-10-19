import { describe, expect, it } from 'vitest';

import { strokeDabs } from '../../src/brush/dabs';
import {
  layStroke,
  paintedStroke,
  textureAt,
  tipCover,
} from '../../src/brush/paint';
import { normalizeStroke } from '../../src/core/stroke';
import type { Brush, Stroke } from '../../src/core/types';

const S = 100;

const line = (brush: Brush, extra: Partial<Stroke> = {}): Stroke => ({
  erase: false,
  size: 10,
  points: [0.1, 0.5, 0.9, 0.5],
  color: '#ff0000',
  brush,
  ...extra,
});

/** A clear S × S layer with `strokes` painted on it. */
function paint(...strokes: Stroke[]) {
  const pixels = new Uint8ClampedArray(S * S * 4);
  strokes.forEach((stroke, k) => {
    const painted = paintedStroke(stroke, S, S, k + 1);
    if (painted)
      layStroke(pixels, S, painted, stroke.brush?.blend, stroke.erase);
  });
  return pixels;
}

const alphaAt = (pixels: Uint8ClampedArray, x: number, y: number) =>
  pixels[(y * S + x) * 4 + 3];

describe('the tip', () => {
  it('is solid inside, fades past its hardness, and is all or nothing as a pencil', () => {
    const dab = { size: 20, angle: 0, roundness: 1 };
    expect(tipCover(0, 0, dab, 0.5, false)).toBe(1);
    expect(tipCover(8, 0, dab, 0.5, false)).toBeLessThan(0.5);
    expect(tipCover(8, 0, dab, 0.5, false)).toBeGreaterThan(0);
    expect(tipCover(9.8, 0, dab, 1, true)).toBe(1);
    expect(tipCover(10.2, 0, dab, 1, true)).toBe(0);
  });

  it('is flattened and turned by roundness and angle', () => {
    const flat = { size: 20, angle: 0, roundness: 0.3 };
    expect(tipCover(0, 5, flat, 1, true)).toBe(0);
    expect(tipCover(8, 0, flat, 1, true)).toBe(1);
    const turned = { ...flat, angle: Math.PI / 2 };
    expect(tipCover(0, 8, turned, 1, true)).toBe(1);
    expect(tipCover(8, 0, turned, 1, true)).toBe(0);
  });
});

describe('dabs', () => {
  it('lay one every spacing of the tip along the line, the last at its end', () => {
    const dabs = strokeDabs(line({ spacing: 50 }), S, S);
    // 80 px at 5 px apart, and both ends.
    expect(dabs.length).toBe(17);
    expect(dabs[0].x).toBeCloseTo(10, 5);
    expect(dabs.at(-1)?.x).toBeCloseTo(90, 5);
    expect(dabs[1].x - dabs[0].x).toBeCloseTo(5, 5);
  });

  it('follow pressure, fade to a taper, and jitter the same way every time', () => {
    const pressed = strokeDabs(
      line({ pressureSize: true }, { pressure: [0, 1] }),
      S,
      S,
    );
    expect(pressed[0].size).toBeLessThan(1);
    expect(pressed.at(-1)?.size).toBeCloseTo(10, 5);
    const faded = strokeDabs(line({ fade: 10, minSize: 20 }), S, S);
    expect(faded.at(-1)?.size).toBeCloseTo(2, 5);
    const a = strokeDabs(line({ sizeJitter: 80, scatter: 100 }), S, S, 3);
    const b = strokeDabs(line({ sizeJitter: 80, scatter: 100 }), S, S, 3);
    expect(a).toEqual(b);
    expect(new Set(a.map((dab) => dab.size.toFixed(3))).size).toBeGreaterThan(
      5,
    );
    expect(Math.max(...a.map((dab) => Math.abs(dab.y - 50)))).toBeGreaterThan(
      2,
    );
  });

  it('vary their color toward the second color and by hue', () => {
    const dabs = strokeDabs(
      line({ colorJitter: 100, secondColor: '#0000ff', hueJitter: 20 }),
      S,
      S,
    );
    expect(dabs.some((dab) => dab.color[2] > 100)).toBe(true);
    expect(dabs.some((dab) => dab.color[0] > 150)).toBe(true);
  });
});

describe('painting a stroke', () => {
  it('paints a line of the brush’s color and no more than its opacity', () => {
    const full = paint(line({}));
    expect(
      Array.from(full.slice((50 * S + 50) * 4, (50 * S + 50) * 4 + 4)),
    ).toEqual([255, 0, 0, 255]);
    expect(alphaAt(full, 50, 40)).toBe(0);
    const half = paint(line({ opacity: 50 }));
    expect(alphaAt(half, 50, 50)).toBeCloseTo(128, -1);
  });

  it('builds low flow up where dabs overlap, up to the opacity', () => {
    const thin = paint(line({ flow: 10, spacing: 100 }));
    const thick = paint(line({ flow: 10, spacing: 5 }));
    expect(alphaAt(thin, 50, 50)).toBeLessThan(60);
    expect(alphaAt(thick, 50, 50)).toBeGreaterThan(200);
  });

  it('pools wet edges and cuts a texture in', () => {
    const wet = paint(line({ wetEdges: true }, { size: 30 }));
    expect(alphaAt(wet, 50, 50)).toBeLessThan(alphaAt(wet, 50, 37));
    const rough = paint(line({ texture: 'paper', textureDepth: 100 }));
    const values = new Set<number>();
    for (let x = 20; x < 80; x++) values.add(alphaAt(rough, x, 50));
    expect(values.size).toBeGreaterThan(10);
    for (const kind of ['noise', 'canvas', 'paper'] as const) {
      const t = textureAt(kind, 13, 7, 4);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThanOrEqual(1);
    }
  });

  it('paints behind, multiplies, and erases', () => {
    const red = line({});
    const blue = line({}, { color: '#0000ff', points: [0.5, 0.1, 0.5, 0.9] });
    const behind = paint(red, { ...blue, brush: { blend: 'behind' } });
    expect(behind[(50 * S + 50) * 4]).toBe(255);
    expect(behind[(20 * S + 50) * 4 + 2]).toBe(255);
    const multiplied = paint(red, {
      ...blue,
      color: '#808080',
      brush: { blend: 'multiply' },
    });
    expect(multiplied[(50 * S + 50) * 4]).toBeCloseTo(128, -1);
    expect(multiplied[(20 * S + 50) * 4]).toBeCloseTo(128, -1);
    const erased = paint(red, { ...blue, erase: true });
    expect(alphaAt(erased, 50, 50)).toBe(0);
    expect(alphaAt(erased, 30, 50)).toBe(255);
  });
});

describe('stored strokes', () => {
  it('keep a valid brush and a pressure for each point', () => {
    const stroke = normalizeStroke({
      points: [0, 0, 1, 1],
      size: 5,
      pressure: [0.2, 7],
      brush: {
        hardness: 140,
        spacing: 0,
        blend: 'screen',
        texture: 'felt',
        count: 2.6,
        follow: true,
      },
    });
    expect(stroke?.pressure).toEqual([0.2, 1]);
    expect(stroke?.brush).toEqual({
      hardness: 100,
      spacing: 1,
      count: 3,
      follow: true,
      blend: 'screen',
    });
    expect(
      normalizeStroke({ points: [0, 0, 1, 1], size: 5, pressure: [1] })
        ?.pressure,
    ).toBeUndefined();
  });
});

describe('the pattern stamp', () => {
  it('paints the pattern fixed to the picture in the stroke’s shape', () => {
    // Stripes 20 px a repeat: the color in the top 10 px of each.
    const pixels = paint(
      line(
        { hardness: 100, pattern: 'stripes', patternSize: 20 },
        { size: 40, color: '#00ff00' },
      ),
    );
    const at = (x: number, y: number) =>
      Array.from(pixels.subarray((y * S + x) * 4, (y * S + x) * 4 + 4));
    expect(at(50, 45)).toEqual([0, 255, 0, 255]);
    expect(at(50, 55)[3]).toBe(0);
    // Its own colors, outside the stroke nothing.
    const two = paint(
      line(
        {
          hardness: 100,
          pattern: 'stripes',
          patternSize: 20,
          patternColor: '#0000ff',
          patternBackground: '#ffffff',
        },
        { size: 40 },
      ),
    );
    expect(
      Array.from(two.subarray((55 * S + 50) * 4, (55 * S + 50) * 4 + 4)),
    ).toEqual([255, 255, 255, 255]);
    expect(two[(5 * S + 50) * 4 + 3]).toBe(0);
  });

  it('keeps a known pattern and its colors, nothing else', () => {
    const stroke = normalizeStroke(
      line({
        pattern: 'dots',
        patternColor: 'red',
        patternBackground: 'transparent',
        patternSize: 500,
      }),
    );
    expect(stroke?.brush).toEqual({
      pattern: 'dots',
      patternBackground: 'transparent',
      patternSize: 100,
    });
    expect(
      normalizeStroke(line({ pattern: 'plaid' as never }))?.brush?.pattern,
    ).toBeUndefined();
  });
});
