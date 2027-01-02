import { describe, expect, it } from 'vitest';

import { blendColors } from '../../src/core/color/blend-modes';
import { paintAt, paintStopValues } from '../../src/core/paint/paint-geometry';
import { layerStyle } from '../../src/layers/style';
import { exactStyled, over, type Surface } from '../../src/render/style-exact';
import { patternPlace, styleGradientField } from '../../src/style/paint';

/*
 * The pure pieces the GPU's layer styles are built and measured on: the
 * blend formulas, a gradient's colors and field, a pattern's place, and
 * the exact styled result.
 */

describe('blend formulas', () => {
  it('mixes separable modes channel by channel', () => {
    expect(blendColors('multiply', [0.5, 1, 0], [0.5, 0.2, 1])).toEqual([
      0.25, 0.2, 0,
    ]);
    expect(blendColors('screen', [0.5, 0, 1], [0.5, 0.5, 0.5])).toEqual([
      0.75, 0.5, 1,
    ]);
    expect(blendColors('source-over', [0.1, 0.2, 0.3], [1, 0, 0])).toEqual([
      1, 0, 0,
    ]);
    expect(blendColors('difference', [0.75, 0, 1], [0.25, 0.5, 1])).toEqual([
      0.5, 0.5, 0,
    ]);
  });

  it('keeps the backdrop’s brightness for color and its color for luminosity', () => {
    const gray: [number, number, number] = [0.5, 0.5, 0.5];
    const red: [number, number, number] = [1, 0, 0];
    const lum = ([r, g, b]: readonly number[]) => 0.3 * r + 0.59 * g + 0.11 * b;
    expect(lum(blendColors('color', gray, red))).toBeCloseTo(0.5, 6);
    expect(lum(blendColors('luminosity', red, gray))).toBeCloseTo(0.5, 6);
    // A gray source gives a gray: no hue, no saturation.
    const [r, g, b] = blendColors('saturation', red, gray);
    expect(r).toBeCloseTo(g, 6);
    expect(g).toBeCloseTo(b, 6);
  });
});

describe('style paints', () => {
  it('mixes a gradient’s stops straight; a clear stop takes its neighbor’s color', () => {
    const values = paintStopValues([
      { at: 0, color: '#ff0000' },
      { at: 0.5, color: 'transparent' },
      { at: 1, color: '#0000ff' },
    ]);
    expect(paintAt(values, 0)).toEqual([1, 0, 0, 1]);
    expect(paintAt(values, 0.25)).toEqual([1, 0, 0, 0.5]);
    expect(paintAt(values, 0.75)).toEqual([0, 0, 1, 0.5]);
    expect(paintAt(values, -1)).toEqual([1, 0, 0, 1]);
    expect(paintAt(values, 2)).toEqual([0, 0, 1, 1]);
  });

  it('runs a linear gradient across the box along its angle', () => {
    const box = { x: 10, y: 20, width: 100, height: 40 };
    const across = styleGradientField(box, {
      style: 'linear',
      angle: 0,
      scale: 100,
    });
    expect(across).toMatchObject({ cx: 60, cy: 40, length: 50 });
    const up = styleGradientField(box, {
      style: 'linear',
      angle: 90,
      scale: 50,
    });
    expect(up.length).toBeCloseTo(10);
    // Up the picture, its y running down.
    expect(Math.sin(up.direction)).toBeCloseTo(-1);
    const radial = styleGradientField(box, {
      style: 'radial',
      angle: 0,
      scale: 100,
    });
    // To where the box ends along its angle, as Photoshop's own pictures have it.
    expect(radial.length).toBeCloseTo(50);
    const turned = styleGradientField(box, {
      style: 'diamond',
      angle: 45,
      scale: 100,
      x: 10,
      y: -50,
    });
    expect(turned.length).toBeCloseTo(20 * Math.SQRT2);
    expect(turned).toMatchObject({ cx: 70, cy: 20 });
  });

  it('places a pattern’s tile from its origin, scaled and turned', () => {
    const plain = patternPlace(20, 0, { x: -5, y: 3 }, 20);
    expect(plain.a * 7 + plain.c * 9 + plain.e).toBeCloseTo(12);
    expect(plain.b * 7 + plain.d * 9 + plain.f).toBeCloseTo(6);
    // Twice the tile's size: half as far into it.
    const big = patternPlace(40, 0, { x: 0, y: 0 }, 20);
    expect(big.a * 10 + big.e).toBeCloseTo(5);
    // Turned 90° clockwise: down the picture is back along the tile's u.
    const turned = patternPlace(10, 90, { x: 0, y: 0 }, 10);
    expect(turned.c * 4).toBeCloseTo(4);
    expect(turned.b * 4).toBeCloseTo(-4);
  });
});

/** A `size` × `size` surface with a square of `rgba` from 4 to 11. */
function square(size: number, rgba: number[]): Surface {
  const data = new Float32Array(size * size * 4);
  for (let y = 4; y < 12; y++) {
    for (let x = 4; x < 12; x++) data.set(rgba, (y * size + x) * 4);
  }
  return { data, width: size, height: size };
}

const pixel = (surface: Surface, x: number, y: number) => [
  ...surface.data.slice(
    (y * surface.width + x) * 4,
    (y * surface.width + x) * 4 + 4,
  ),
];

describe('the exact styled result', () => {
  it('is what is drawn when nothing is', () => {
    const empty: Surface = {
      data: new Float32Array(16 * 16 * 4),
      width: 16,
      height: 16,
    };
    const style = layerStyle({ styleOverlay: true });
    if (!style) throw new Error('no style');
    expect(exactStyled(empty, style)).toBe(empty);
  });

  it('paints a color overlay on what is drawn, its alpha kept', () => {
    const style = layerStyle({ styleOverlay: true, styleOverlayOpacity: 50 });
    if (!style) throw new Error('no style');
    const out = exactStyled(square(16, [0, 0, 1, 0.5]), style);
    const [r, g, b, a] = pixel(out, 8, 8);
    expect(r).toBeCloseTo(0.5);
    expect(g).toBeCloseTo(0);
    expect(b).toBeCloseTo(0.5);
    expect(a).toBeCloseTo(0.5);
    expect(pixel(out, 1, 1)[3]).toBe(0);
  });

  it('puts an outside stroke under what is drawn, and a faded fill keeps it', () => {
    const style = layerStyle({
      styleStroke: true,
      styleStrokeColor: '#ffffff',
      styleStrokeWidth: 12.5,
      styleFill: 0,
    });
    if (!style) throw new Error('no style');
    // 12.5 % of 16 pixels: a 2-pixel stroke.
    const out = exactStyled(square(16, [1, 0, 0, 1]), style);
    expect(pixel(out, 3, 8)).toEqual([1, 1, 1, 1]);
    // Fill 0: the content is gone, and the stroke never under it.
    expect(pixel(out, 8, 8)[3]).toBe(0);
  });

  it('strokes round an outline of its own where the fill is seen through', () => {
    for (const [position, x] of [
      ['outside', 3],
      ['inside', 4],
    ] as const) {
      const style = layerStyle({
        styleStroke: true,
        styleStrokeColor: '#ffffff',
        styleStrokeWidth: 12.5,
        styleStrokePosition: position,
      });
      if (!style) throw new Error('no style');
      // Its right half is clear, the shape it fills is not.
      const fill = square(16, [1, 0, 0, 1]);
      for (let y = 4; y < 12; y++) {
        fill.data.fill(0, (y * 16 + 8) * 4, (y * 16 + 12) * 4);
      }
      const out = exactStyled(fill, style, null, square(16, [0, 0, 0, 1]));
      expect(pixel(out, x, 8)).toEqual([1, 1, 1, 1]);
      expect(pixel(out, 15 - x, 8)).toEqual([1, 1, 1, 1]);
      expect(pixel(out, 7, 8)).toEqual([1, 0, 0, 1]);
      // What is seen through shows no stroke behind it.
      expect(pixel(out, 9, 8)[3]).toBe(0);
    }
  });

  it('mixes a blend with what is under the layer, kept where the effects are', () => {
    const style = layerStyle({
      styleStroke: true,
      styleStrokeColor: '#808080',
      styleStrokeWidth: 12.5,
      styleStrokeBlend: 'multiply',
    });
    if (!style) throw new Error('no style');
    const under: Surface = {
      data: new Float32Array(16 * 16 * 4).fill(1),
      width: 16,
      height: 16,
    };
    const out = exactStyled(square(16, [1, 0, 0, 1]), style, under);
    // White × gray, where the stroke is; nothing past it.
    const [r, , , a] = pixel(out, 3, 8);
    expect(r).toBeCloseTo(128 / 255, 5);
    expect(a).toBe(1);
    expect(pixel(out, 0, 0)[3]).toBe(0);
    // On the photo, the layer is the stroke and the content.
    const shown = over(under, out, 100, 'source-over');
    expect(pixel(shown, 0, 0)).toEqual([1, 1, 1, 1]);
  });
});
