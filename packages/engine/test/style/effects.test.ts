import { describe, expect, it } from 'vitest';

import { boxBlur } from '../../src/core/pixels/box-blur';
import {
  isStyled,
  type LayerStyle,
  layerStyle,
  STYLE_PROPS,
  styleValues,
} from '../../src/layers/style';
import { normalizeProps } from '../../src/schema';
import { type Alpha, grow, invert, shift, shrink } from '../../src/style/alpha';
import { satinMask } from '../../src/style/bevel';
import { CONTOURS, contourCurve, contoured } from '../../src/style/contour';
import {
  dropShadowMask,
  glowPixels,
  innerGlowMask,
  innerShadowMask,
  lightOffset,
  outerGlowMask,
  ranged,
  speckled,
  strokeBox,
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

  it('grows from where a soft edge ends, all of it solid, and by what an edge pixel has', () => {
    // Fading from solid at 10 to nothing at 20, down the whole picture.
    const soft: Alpha = {
      data: new Uint8ClampedArray(W * W),
      width: W,
      height: W,
    };
    for (let i = 0; i < W * W; i++) {
      soft.data[i] = Math.max(0, Math.min(1, (20 - (i % W)) / 10)) * 255;
    }
    const grown = grow(soft, 3);
    expect(at(grown, 15, 20)).toBe(255);
    expect(at(grown, 19, 20)).toBe(255);
    // Its last pixel, a tenth of it covered, reaches 3 and a tenth.
    expect(at(grown, 21, 20)).toBe(255);
    expect(at(grown, 22, 20)).toBeCloseTo(255 * 0.1, -1);
    expect(at(grown, 23, 20)).toBe(0);
    // Nothing of it, nothing grown.
    const none = { ...soft, data: new Uint8ClampedArray(W * W) };
    expect(Math.max(...grow(none, 3).data)).toBe(0);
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
    blend: 'source-over',
    contour: 'linear',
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

  it('chokes an inner shadow, and glows in from the edges or out from the middle', () => {
    const big = square(4, 35);
    const soft = innerShadowMask(big, { ...shadow, distance: 0, size: 8 }, 1);
    const choked = innerShadowMask(
      big,
      { ...shadow, distance: 0, size: 8, spread: 100 },
      1,
    );
    // Choked: solid all the way in by its size.
    expect(at(choked, 9, 20)).toBe(255);
    expect(at(soft, 9, 20)).toBeLessThan(255);
    const glow = { ...shadow, size: 8 };
    const edge = innerGlowMask(big, glow, 1);
    const center = innerGlowMask(big, { ...glow, source: 'center' }, 1);
    expect(at(edge, 5, 20)).toBeGreaterThan(at(edge, 20, 20));
    expect(at(center, 20, 20)).toBe(255);
    expect(at(center, 5, 20)).toBeLessThan(at(center, 20, 20));
  });

  it('puts a fade through a contour', () => {
    const soft = outerGlowMask(square(4, 35), { ...shadow, size: 6 }, 1);
    const ringed = outerGlowMask(
      square(4, 35),
      { ...shadow, size: 6, contour: 'cone' },
      1,
    );
    // Cone: full half way out, none where the glow was full.
    const half = [...soft.data].findIndex((v) => v > 110 && v < 145);
    expect(ringed.data[half]).toBeGreaterThan(220);
    expect(at(soft, 20, 20)).toBe(255);
    expect(at(ringed, 20, 20)).toBe(0);
    expect(contoured(soft, 'linear')).toBe(soft);
    for (const name of CONTOURS) {
      const curve = contourCurve(name);
      for (let t = 0; t <= 1; t += 0.125) {
        expect(curve(t)).toBeGreaterThanOrEqual(-1e-9);
        expect(curve(t)).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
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
      blend: 'source-over',
    };
    const style: LayerStyle = {
      dropShadow: [
        { ...shadow, distance: 0 },
        { ...shadow, distance: 2, size: 4 },
      ],
      stroke: [stroke],
    };
    expect(styleReach(style, 10)).toBe(80 + 3);
    expect(
      styleReach({ stroke: [{ ...stroke, position: 'inside' }] }, 10),
    ).toBe(3);
  });
});

describe('what a stroke’s gradient runs across', () => {
  const box = { x: 10, y: 20, width: 30, height: 40 };

  it('is the shape with the part of the stroke that is outside it', () => {
    expect(strokeBox(box, { width: 4, position: 'outside' }, 2)).toEqual({
      x: 2,
      y: 12,
      width: 46,
      height: 56,
    });
    expect(strokeBox(box, { width: 4, position: 'center' }, 2)).toEqual({
      x: 6,
      y: 16,
      width: 38,
      height: 48,
    });
    expect(strokeBox(box, { width: 4, position: 'inside' }, 2)).toEqual(box);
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
      dropShadow: [
        {
          color: '#000000',
          opacity: 60,
          angle: 120,
          distance: 3,
          size: 1.5,
          spread: 0,
          blend: 'multiply',
          contour: 'linear',
          knockout: true,
        },
      ],
      stroke: [
        {
          color: '#000000',
          opacity: 100,
          width: 0.6,
          position: 'inside',
          blend: 'source-over',
        },
      ],
    });
    // A Fill under 100 is a style of its own: the content fades.
    expect(layerStyle({ styleFill: 0 })).toEqual({ fill: 0 });
  });

  it('turns back into the values that make it', () => {
    const style = layerStyle({
      styleGlow: true,
      styleGlowColor: '#00ff00',
      styleInnerShadow: true,
      styleOverlay: true,
      styleOverlayBlend: 'multiply',
      styleFill: 40,
      styleInnerGlow: true,
      styleInnerGlowSource: 'center',
      styleInnerGlowChoke: 30,
      styleInnerGlowContour: 'ring',
      styleBevel: true,
      styleBevelGloss: 'cone',
      styleStroke: true,
      styleStrokeFill: 'pattern',
      styleStrokePattern: 'stripes',
    });
    expect(style?.stroke?.[0].pattern).toEqual({
      pattern: 'stripes',
      background: '#ffffff',
      size: 2,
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

describe('noise, Precise glows and the satin contour', () => {
  const glow = {
    color: '#ffffff',
    opacity: 100,
    size: 6,
    spread: 0,
    blend: 'screen',
    contour: 'linear',
  };

  it('keeps a Precise glow straight out to its size, corners and all', () => {
    const precise = outerGlowMask(square(), { ...glow, precise: true }, 1);
    // Fading by distance from the edge: 2.5 px out of 6 left of the
    // square (its edge pixel half covered).
    expect(at(precise, 7, 15)).toBeGreaterThan(140);
    expect(at(precise, 7, 15)).toBeLessThan(155);
    expect(at(precise, 3, 15)).toBe(0);
    // Off the corner by its distance (√8 ≈ 2.8 px), not rounded away as a blur does.
    const soft = outerGlowMask(square(), glow, 1);
    expect(at(precise, 8, 8)).toBeGreaterThan(at(soft, 8, 8));
  });

  it('glows a Precise inner glow in by distance from the edge', () => {
    const inner = innerGlowMask(
      square(4, 35),
      { ...glow, precise: true, source: 'edge' },
      1,
    );
    expect(at(inner, 4, 20)).toBeGreaterThan(230);
    expect(at(inner, 6, 20)).toBeGreaterThan(140);
    expect(at(inner, 6, 20)).toBeLessThan(155);
    expect(at(inner, 20, 20)).toBe(0);
  });

  it('specks an effect by where it is, the same each time', () => {
    const solid = square(0, 39);
    const once = speckled(solid, 50, 0, 0);
    expect(speckled(solid, 50, 0, 0).data).toEqual(once.data);
    expect(speckled(solid, 0, 0, 0)).toBe(solid);
    // Half the noise takes off a quarter on average, never more than half.
    const mean = once.data.reduce((sum, v) => sum + v, 0) / once.data.length;
    expect(mean).toBeGreaterThan(180);
    expect(mean).toBeLessThan(200);
    expect(Math.min(...once.data)).toBeGreaterThanOrEqual(127);
    // Moved along the picture, the specks move with it.
    const moved = speckled(solid, 50, 1, 0);
    expect(moved.data[0]).toBe(once.data[1]);
  });

  it('sends the satin’s sheen through its contour', () => {
    const satin = {
      color: '#000000',
      opacity: 100,
      blend: 'multiply',
      angle: 0,
      distance: 3,
      size: 2,
      invert: false,
    };
    const plain = satinMask(square(4, 35), satin, 1);
    const ringed = satinMask(square(4, 35), { ...satin, contour: 'cone' }, 1);
    expect(ringed.data).not.toEqual(plain.data);
    // Linear is the sheen as it was.
    expect(
      satinMask(square(4, 35), { ...satin, contour: 'linear' }, 1).data,
    ).toEqual(plain.data);
  });

  it('keeps the new settings through the values and back', () => {
    const style = layerStyle({
      styleGlow: true,
      styleGlowTechnique: 'precise',
      styleGlowNoise: 30,
      styleShadow: true,
      styleShadowNoise: 10,
      styleSatin: true,
      styleSatinContour: 'ring',
    });
    expect(style?.outerGlow).toMatchObject({ precise: true, noise: 30 });
    expect(style?.dropShadow?.[0].noise).toBe(10);
    expect(style?.satin?.contour).toBe('ring');
    expect(layerStyle(styleValues(style as LayerStyle))).toEqual(style);
    // Left at their defaults, they say nothing.
    expect(layerStyle({ styleGlow: true })?.outerGlow).not.toHaveProperty(
      'noise',
    );
  });
});

describe('glow range, gradient and jitter', () => {
  const glow = {
    color: '#ffffff',
    opacity: 100,
    size: 10,
    spread: 0,
    blend: 'screen',
    contour: 'linear',
  };

  it('a low range keeps the glow strong further out, a high one fainter', () => {
    const fade: Alpha = {
      data: Uint8ClampedArray.from([0, 50, 100, 200, 255]),
      width: 5,
      height: 1,
    };
    expect(ranged(fade)).toBe(fade);
    expect([...ranged(fade, 50).data]).toEqual([0, 50, 100, 200, 255]);
    expect([...ranged(fade, 25).data]).toEqual([0, 100, 200, 255, 255]);
    expect([...ranged(fade, 100).data]).toEqual([0, 25, 50, 100, 128]);
    const near = at(outerGlowMask(square(), glow, 1), 23, 15);
    const strong = at(
      outerGlowMask(square(), { ...glow, range: 20 }, 1),
      23,
      15,
    );
    const faint = at(
      outerGlowMask(square(), { ...glow, range: 100 }, 1),
      23,
      15,
    );
    expect(strong).toBeGreaterThan(near);
    expect(faint).toBeLessThan(near);
  });

  it('a gradient glow takes its colors out from the edge, faded by the ramp', () => {
    // Red at the edge to blue at the far end, all shown.
    const ramp = new Uint8ClampedArray(256 * 4);
    for (let i = 0; i < 256; i++) {
      ramp.set([255 - i, 0, i, 255], i * 4);
    }
    const mask: Alpha = {
      data: Uint8ClampedArray.from([255, 128, 1, 0]),
      width: 4,
      height: 1,
    };
    const pixels = glowPixels(mask, ramp, 0, 0, 0);
    expect([...pixels.slice(0, 4)]).toEqual([255, 0, 0, 255]);
    expect(pixels[4]).toBeGreaterThan(120);
    expect(pixels[6]).toBeGreaterThan(120);
    // Where the glow ends it ends, softly; past it, nothing.
    expect(pixels[11]).toBeLessThan(40);
    expect([...pixels.slice(12)]).toEqual([0, 0, 0, 0]);
  });

  it('jitter scatters the colors, the same each time', () => {
    const ramp = new Uint8ClampedArray(256 * 4);
    for (let i = 0; i < 256; i++) ramp.set([i, i, i, 255], i * 4);
    const mask: Alpha = {
      data: new Uint8ClampedArray(64).fill(128),
      width: 8,
      height: 8,
    };
    const still = glowPixels(mask, ramp, 0, 0, 0);
    const scattered = glowPixels(mask, ramp, 80, 0, 0);
    const reds = (pixels: Uint8ClampedArray) =>
      new Set(pixels.filter((_, i) => i % 4 === 0));
    expect(reds(still).size).toBe(1);
    expect(reds(scattered).size).toBeGreaterThan(10);
    expect([...glowPixels(mask, ramp, 80, 0, 0)]).toEqual([...scattered]);
  });

  it('keeps its gradient, range and jitter as values, and back', () => {
    const style = layerStyle({
      styleGlow: true,
      styleGlowFill: 'gradient',
      styleGlowColor: '#ff0000',
      styleGlowColorEnd: 'transparent',
      styleGlowStops: [{ at: 50, color: '#00ff00' }],
      styleGlowRange: 30,
      styleGlowJitter: 20,
      styleInnerGlow: true,
      styleInnerGlowRange: 70,
    });
    expect(style?.outerGlow).toMatchObject({
      range: 30,
      jitter: 20,
      gradient: [
        { at: 0, color: '#ff0000' },
        { at: 0.5, color: '#00ff00' },
        { at: 1, color: 'transparent' },
      ],
    });
    expect(style?.innerGlow?.range).toBe(70);
    expect(style?.innerGlow?.gradient).toBeUndefined();
    expect(layerStyle(styleValues(style as LayerStyle))).toEqual(style);
  });
});
