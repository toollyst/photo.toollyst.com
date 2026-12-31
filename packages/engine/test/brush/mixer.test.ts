import { describe, expect, it } from 'vitest';

import { strokeDabs } from '../../src/brush/dabs';
import { mixDabs, type Pickup } from '../../src/brush/mixer';
import { normalizeBrush } from '../../src/core/path/stroke';
import type { Brush, Stroke } from '../../src/core/types';

const S = 100;

const line = (brush: Brush, color = '#0000ff'): Stroke => ({
  erase: false,
  size: 10,
  points: [0.1, 0.5, 0.9, 0.5],
  color,
  brush: { mixer: true, ...brush },
});

/** An S × S picture, red on its left half and blue on its right, or clear. */
function picture(fill: 'halves' | 'red' | 'clear') {
  const data = new Uint8ClampedArray(S * S * 4);
  if (fill === 'clear') return data;
  for (let p = 0; p < S * S; p++) {
    const right = fill === 'halves' && p % S >= S / 2;
    data.set(right ? [0, 0, 255, 255] : [255, 0, 0, 255], p * 4);
  }
  return data;
}

function mixed(
  stroke: Stroke,
  layer: Uint8ClampedArray,
  under: Uint8ClampedArray | null = null,
  carried: Pickup | null = null,
) {
  const picked = mixDabs(
    { x: 0, y: 0, width: S, height: S, side: S, layer, under },
    strokeDabs(stroke, S, S),
    stroke,
    carried,
  );
  return { layer, picked };
}

const at = (pixels: Uint8ClampedArray, x: number, y = 50) =>
  Array.from(pixels.slice((y * S + x) * 4, (y * S + x) * 4 + 4));

describe('the mixer brush', () => {
  it('runs dry along the stroke as its load runs out, never at load 100', () => {
    const dry = mixed(line({ wet: 0, load: 10 }), picture('clear')).layer;
    expect(at(dry, 12)[3]).toBeGreaterThan(200);
    expect(at(dry, 88)[3]).toBeLessThan(at(dry, 30)[3]);
    expect(at(dry, 88)[3]).toBeLessThan(20);
    const full = mixed(line({ wet: 0, load: 100 }), picture('clear')).layer;
    expect(at(full, 88)).toEqual([0, 0, 255, 255]);
  });

  it('picks up the wet paint under it and drags it along', () => {
    // A brush loaded with nothing to give, all canvas: a smear.
    const smear = line({ wet: 100, load: 0, mix: 100 }, '#00ff00');
    const { layer } = mixed(smear, picture('halves'));
    // Past the edge, red dragged into the blue; no green anywhere.
    const past = at(layer, 54);
    expect(past[0]).toBeGreaterThan(100);
    expect(past[2]).toBeLessThan(200);
    expect(at(layer, 30)[1]).toBe(0);
    // Far into the blue it has picked up mostly blue again.
    expect(at(layer, 85)[2]).toBeGreaterThan(at(layer, 85)[0]);
    expect(at(layer, 85)[2]).toBeGreaterThan(at(layer, 54)[2]);
  });

  it('mixes loaded paint with the canvas', () => {
    const { layer } = mixed(
      line({ wet: 50, mix: 50, load: 100 }),
      picture('red'),
    );
    const [r, , b] = at(layer, 50);
    expect(r).toBeGreaterThan(40);
    expect(b).toBeGreaterThan(40);
  });

  it('reads what is under the layer only when it samples all layers', () => {
    const smear = line({ wet: 100, load: 0, mix: 100 }, '#00ff00');
    const alone = mixed(smear, picture('clear'), picture('red')).layer;
    expect(at(alone, 50)[0]).toBeGreaterThan(200);
    const own = mixed(
      { ...smear, brush: { ...smear.brush, sampleAll: false } },
      picture('clear'),
      null,
    ).layer;
    expect(at(own, 50)[3]).toBe(0);
  });

  it('keeps what it picked up for the next stroke when dirty', () => {
    const smear = line({ wet: 100, load: 0, mix: 100 });
    const { picked } = mixed(smear, picture('red'));
    expect(picked?.color[0]).toBeGreaterThan(0.9);
    const clean = mixed(smear, picture('clear')).layer;
    const dirty = mixed(smear, picture('clear'), null, picked).layer;
    expect(at(clean, 15)[3]).toBe(0);
    expect(at(dirty, 15)[0]).toBeGreaterThan(200);
  });

  it('keeps its settings when a stroke is made valid', () => {
    expect(
      normalizeBrush({
        mixer: true,
        wet: 140,
        load: 30,
        mix: -5,
        sampleAll: true,
        dirty: true,
      }),
    ).toEqual({
      mixer: true,
      wet: 100,
      load: 30,
      mix: 0,
      sampleAll: true,
      dirty: true,
    });
  });
});
