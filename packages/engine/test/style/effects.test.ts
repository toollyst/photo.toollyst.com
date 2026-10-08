import { describe, expect, it } from 'vitest';

import { boxBlur } from '../../src/core/box-blur';
import {
  isStyled,
  type LayerStyle,
  layerStyle,
  STYLE_PROPS,
  styleValues,
} from '../../src/layers/style';
import { normalizeProps } from '../../src/schema';
import { type Alpha, grow, invert, shift, shrink } from '../../src/style/alpha';
import {
  dropShadowMask,
  innerShadowMask,
  lightOffset,
  outerGlowMask,
  strokeMasks,
  styleReach,
} from '../../src/style/effects';

const W = 40;

/** A square from `from` to `to` (inclusive) on a clear 40 × 40 picture. */
function square(from = 10, to = 19): Alpha {
  const data = new Uint8ClampedArray(W * W);
  for (let y = from; y <= to; y++) {
    for (let x = from; x <= to; x++) data[y * W + x] = 255;
  }
  return { data, width: W, height: W };
}

const at = (alpha: Alpha, x: number, y: number) => alpha.data[y * W + x];

/** The middle of what is drawn, weighted by alpha. */
function centroid(alpha: Alpha) {
  let sum = 0;
  let sx = 0;
  let sy = 0;
  for (let y = 0; y < alpha.height; y++) {
    for (let x = 0; x < alpha.width; x++) {
      const a = alpha.data[y * alpha.width + x];
      sum += a;
      sx += a * x;
      sy += a * y;
    }
  }
  return { x: sx / sum, y: sy / sum };
}

describe('alpha', () => {
  it('grows a shape by a radius, its corners round', () => {
    const grown = grow(square(), 3);
    expect(at(grown, 7, 15)).toBe(255);
    expect(at(grown, 22, 15)).toBe(255);
    expect(at(grown, 5, 15)).toBe(0);
    expect(at(grown, 15, 24)).toBe(0);
    // Diagonally the corner is more than 3 away: round, not square.
    expect(at(grown, 7, 7)).toBe(0);
    expect(at(grown, 8, 8)).toBe(255);
    // The input is left alone.
    expect(at(square(), 7, 15)).toBe(0);
  });

  it('shrinks a shape by a radius', () => {
    const shrunk = shrink(square(), 3);
    expect(at(shrunk, 13, 15)).toBe(255);
    expect(at(shrunk, 16, 15)).toBe(255);
    expect(at(shrunk, 12, 15)).toBe(0);
    expect(at(shrunk, 17, 15)).toBe(0);
  });

  it('shifts by whole pixels, filling what comes in', () => {
    const moved = shift(square(), 5, -2, 7);
    expect(at(moved, 15, 8)).toBe(255);
    expect(at(moved, 10, 15)).toBe(0);
    expect(at(moved, 0, 15)).toBe(7);
    expect(at(moved, 15, 39)).toBe(7);
  });

  it('inverts', () => {
    expect(at(invert(square()), 15, 15)).toBe(0);
    expect(at(invert(square()), 0, 0)).toBe(255);
  });

  it('blurs one channel as it blurs the alpha of RGBA pixels', () => {
    const one = new Uint8ClampedArray(square().data);
    const rgba = new Uint8ClampedArray(W * W * 4);
    for (let i = 0; i < one.length; i++) rgba[i * 4 + 3] = one[i];
    boxBlur(one, W, W, 2.5, 1);
    boxBlur(rgba, W, W, 2.5, 4);
    expect([...one]).toEqual(
      Array.from({ length: one.length }, (_, i) => rgba[i * 4 + 3]),
    );
    expect(one[15 * W + 9]).toBeGreaterThan(0);
    expect(one[15 * W + 9]).toBeLessThan(255);
  });
});

describe('effects', () => {
  const shadow = {
    color: '#000000',
    opacity: 100,
    angle: 120,
    distance: 10,
    size: 0,
    spread: 0,
  };

  it('casts a shadow away from the light', () => {
    // Light from the top left (120°): the shadow falls down and to the right.
    const { dx, dy } = lightOffset(120, 10);
    expect(dx).toBeCloseTo(5);
    expect(dy).toBeCloseTo(8.66);
    const from = centroid(square());
    const cast = centroid(dropShadowMask(square(), shadow, 1));
    expect(cast.x - from.x).toBeCloseTo(5, 0);
    expect(cast.y - from.y).toBeCloseTo(9, 0);
    // Light from the right (0°): the shadow falls to the left.
    const left = centroid(dropShadowMask(square(), { ...shadow, angle: 0 }, 1));
    expect(left.x - from.x).toBeCloseTo(-10, 0);
    expect(left.y - from.y).toBeCloseTo(0, 0);
  });

  it('measures in % of the picture: unit is its pixels per %', () => {
    const half = centroid(
      dropShadowMask(square(), { ...shadow, angle: 0, distance: 5 }, 2),
    );
    expect(half.x - centroid(square()).x).toBeCloseTo(-10, 0);
  });

  it('softens a shadow by its size, and spread makes more of it solid', () => {
    const soft = outerGlowMask(square(), { ...shadow, size: 6, spread: 0 }, 1);
    const solid = outerGlowMask(
      square(),
      { ...shadow, size: 6, spread: 100 },
      1,
    );
    // Soft: the edge is half way, outside it fades to nothing.
    expect(at(soft, 9, 15)).toBeGreaterThan(80);
    expect(at(soft, 9, 15)).toBeLessThan(200);
    expect(at(soft, 3, 15)).toBeLessThan(at(soft, 7, 15));
    // All spread: the shape grown by the size, hard.
    expect(at(solid, 5, 15)).toBe(255);
    expect(at(solid, 2, 15)).toBe(0);
  });

  it('puts an inner shadow on the edges that face the light', () => {
    const inner = innerShadowMask(
      square(4, 35),
      { ...shadow, distance: 4, size: 0 },
      1,
    );
    // Shadow falls down and to the right: in along the top and left edges.
    expect(at(inner, 5, 20)).toBe(255);
    expect(at(inner, 20, 5)).toBe(255);
    expect(at(inner, 34, 20)).toBe(0);
    expect(at(inner, 20, 34)).toBe(0);
    expect(at(inner, 20, 20)).toBe(0);
  });

  it('strokes outside, inside or on the edge', () => {
    const outside = strokeMasks(square(), 3, 'outside', 1);
    expect(outside.inside).toBeNull();
    expect(at(outside.outside as Alpha, 8, 15)).toBe(255);
    expect(at(outside.outside as Alpha, 5, 15)).toBe(0);

    const inside = strokeMasks(square(), 3, 'inside', 1);
    expect(inside.outside).toBeNull();
    const ring = inside.inside as Alpha;
    expect(at(ring, 10, 15)).toBe(255);
    expect(at(ring, 12, 15)).toBe(255);
    expect(at(ring, 15, 15)).toBe(0);

    const center = strokeMasks(square(), 4, 'center', 1);
    expect(at(center.outside as Alpha, 8, 15)).toBe(255);
    expect(at(center.outside as Alpha, 6, 15)).toBe(0);
    expect(at(center.inside as Alpha, 11, 15)).toBe(255);
    expect(at(center.inside as Alpha, 13, 15)).toBe(0);
  });

  it('reaches as far as its outer effects', () => {
    const stroke = {
      color: '#000000',
      opacity: 100,
      width: 3,
      position: 'outside' as const,
    };
    const style: LayerStyle = {
      dropShadow: { ...shadow, distance: 2, size: 4 },
      stroke,
    };
    expect(styleReach(style, 10)).toBe(80 + 3);
    expect(styleReach({ stroke: { ...stroke, position: 'inside' } }, 10)).toBe(
      3,
    );
  });
});

describe('layer style values', () => {
  it('is off by default and costs nothing', () => {
    expect(layerStyle({})).toBeNull();
    expect(isStyled(normalizeProps(STYLE_PROPS, {}))).toBe(false);
    // A shadow nobody can see is off too.
    expect(layerStyle({ styleShadow: true, styleShadowOpacity: 0 })).toBeNull();
  });

  it('reads the effects that are on, with their settings', () => {
    expect(
      layerStyle({
        styleShadow: true,
        styleShadowDistance: 3,
        styleStroke: true,
        styleStrokePosition: 'inside',
      }),
    ).toEqual({
      dropShadow: {
        color: '#000000',
        opacity: 60,
        angle: 120,
        distance: 3,
        size: 1.5,
        spread: 0,
      },
      stroke: {
        color: '#000000',
        opacity: 100,
        width: 0.6,
        position: 'inside',
      },
    });
  });

  it('turns back into the values that make it', () => {
    const style = layerStyle({
      styleGlow: true,
      styleGlowColor: '#00ff00',
      styleInnerShadow: true,
      styleOverlay: true,
      styleOverlayBlend: 'multiply',
    });
    expect(style).not.toBeNull();
    expect(layerStyle(styleValues(style as LayerStyle))).toEqual(style);
  });

  it('names every prop apart from what a layer has of its own', () => {
    for (const key of Object.keys(STYLE_PROPS)) {
      expect(key.startsWith('style')).toBe(true);
    }
  });
});
