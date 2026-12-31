import { describe, expect, it } from 'vitest';

import { strokeDabs } from '../../src/brush/dabs';
import {
  brushTexture,
  layStroke,
  paintedStroke,
  sampledCover,
  textureAt,
  textured,
  tipCover,
} from '../../src/brush/paint';
import {
  decodeTip,
  encodeTip,
  giveTip,
  isTip,
  TIP_SIDE,
  type Tip,
  tipAsset,
  tipFor,
  tipFromPixels,
  tipOfAsset,
} from '../../src/core/brush/brush-tip';
import { normalizeStroke } from '../../src/core/path/stroke';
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

describe('a sampled tip', () => {
  /** An "L": a bar down the left and one along the bottom, 20 × 20. */
  const ell = () => {
    const data = new Uint8ClampedArray(20 * 20 * 4).fill(255);
    for (let y = 0; y < 20; y++) {
      for (let x = 0; x < 20; x++) {
        if (x < 5 || y >= 15) data.set([0, 0, 0, 255], (y * 20 + x) * 4);
      }
    }
    return { data, width: 20, height: 20 };
  };

  it('is made of a picture on white, darker more paint, cut to what it draws', () => {
    const data = new Uint8ClampedArray(40 * 30 * 4).fill(255);
    // A gray square, and clear around nothing: white and clear are no paint.
    for (let y = 10; y < 20; y++) {
      for (let x = 5; x < 25; x++)
        data.set([128, 128, 128, 255], (y * 40 + x) * 4);
    }
    data.set([0, 0, 0, 0], 0);
    const tip = tipFromPixels({ data, width: 40, height: 30 });
    expect(tip).toMatchObject({ width: 20, height: 10 });
    expect(tip?.data[0]).toBeGreaterThan(120);
    expect(tip?.data[0]).toBeLessThan(135);
    expect(
      tipFromPixels({
        data: new Uint8ClampedArray(16).fill(255),
        width: 2,
        height: 2,
      }),
    ).toBeNull();
    const big = tipFromPixels({
      data: new Uint8ClampedArray(400 * 200 * 4),
      width: 400,
      height: 200,
    });
    expect(big).toBeNull();
  });

  it('keeps as text and reads back, shrunk to TIP_SIDE', () => {
    const data = new Uint8ClampedArray(400 * 200 * 4);
    for (let p = 0; p < 400 * 200; p++) data.set([0, 0, 0, 255], p * 4);
    const tip = tipFromPixels({ data, width: 400, height: 200 });
    expect(tip).toMatchObject({ width: TIP_SIDE, height: TIP_SIDE / 2 });
    const text = encodeTip(tip as Tip);
    expect(decodeTip(text)).toEqual(tip);
    expect(decodeTip('3x3:AAAA')).toBeNull();
    expect(decodeTip('999x3:AAAA')).toBeNull();
  });

  it('paints its shape, turned and flipped as a dab says', () => {
    const tip = tipFromPixels(ell()) as Tip;
    const dab = { size: 20, angle: 0, roundness: 1 };
    // The bar on the left, nothing at the top right.
    expect(sampledCover(-7, 0, dab, tip, false)).toBeGreaterThan(0.9);
    expect(sampledCover(7, -7, dab, tip, false)).toBe(0);
    expect(
      sampledCover(7, -7, { ...dab, flipY: true }, tip, false),
    ).toBeGreaterThan(0.9);
    expect(
      sampledCover(7, 0, { ...dab, flipX: true }, tip, false),
    ).toBeGreaterThan(0.9);
    // A quarter turn puts the bar along the top.
    const turned = { ...dab, angle: Math.PI / 2 };
    expect(sampledCover(0, -7, turned, tip, false)).toBeGreaterThan(0.9);
    // Twice the size, twice as far.
    expect(
      sampledCover(-14, 0, { ...dab, size: 40 }, tip, false),
    ).toBeGreaterThan(0.9);
  });

  it('stamps the picture along a stroke: an L shows where a round tip would be solid', () => {
    const tip = encodeTip(tipFromPixels(ell()) as Tip);
    const one = (brush: Brush) =>
      paint(line(brush, { size: 30, points: [0.5, 0.5, 0.5, 0.5] }));
    const round = one({});
    const stamped = one({ tip });
    // The tip's top right is empty; a round tip paints there.
    expect(alphaAt(round, 55, 42)).toBe(255);
    expect(alphaAt(stamped, 55, 42)).toBe(0);
    expect(alphaAt(stamped, 38, 42)).toBe(255);
    expect(alphaAt(stamped, 55, 60)).toBe(255);
  });

  it('flips at random with a flip jitter, the same every time', () => {
    const tip = encodeTip(tipFromPixels(ell()) as Tip);
    const dabs = strokeDabs(
      line({ tip, flipXJitter: true, spacing: 50 }),
      S,
      S,
      2,
    );
    const flips = dabs.map((dab) => dab.flipX === true);
    expect(flips).toContain(true);
    expect(flips).toContain(false);
    expect(
      strokeDabs(line({ tip, flipXJitter: true, spacing: 50 }), S, S, 2),
    ).toEqual(dabs);
  });
});

describe('a dual brush', () => {
  it('cuts the second tip’s scattered marks into the stroke', () => {
    const plain = paint(line({}));
    const dual = paint(
      line({ dual: true, dualSize: 20, dualScatter: 200, dualSpacing: 150 }),
    );
    let plainPainted = 0;
    let dualPainted = 0;
    for (let p = 3; p < plain.length; p += 4) {
      if (plain[p] > 0) plainPainted++;
      if (dual[p] > 0) dualPainted++;
      // Nowhere more paint than the brush alone lays.
      expect(dual[p]).toBeLessThanOrEqual(plain[p]);
    }
    expect(dualPainted).toBeGreaterThan(0);
    expect(dualPainted).toBeLessThan(plainPainted * 0.8);
  });

  it('meets the first tip by its mode: hard mix is all or nothing', () => {
    const mixed = paint(
      line({ hardness: 0, dual: true, dualBlend: 'hard-mix', dualSize: 30 }),
    );
    for (let p = 3; p < mixed.length; p += 4) {
      expect([0, 255]).toContain(mixed[p]);
    }
  });

  it('keeps its settings as stored, each in range', () => {
    const tip = encodeTip({ width: 1, height: 1, data: new Uint8Array([255]) });
    const stored = normalizeStroke({
      ...line({}),
      brush: {
        tip,
        dualTip: 'not a tip',
        dual: true,
        dualSize: 9000,
        dualCount: 2.6,
        dualBlend: 'color-burn',
        flipYJitter: true,
      },
    });
    expect(stored?.brush).toEqual({
      tip,
      dual: true,
      dualSize: 500,
      dualCount: 3,
      dualBlend: 'color-burn',
      flipYJitter: true,
    });
  });
});

describe('Photoshop’s other brush settings', () => {
  it('cuts a texture by its mode, inverted, lighter or each tip', () => {
    // Multiply is as before; the others are the coverage met with the texture.
    expect(textured(1, 0.25, 1)).toBeCloseTo(0.25);
    expect(textured(0.8, 0.5, 1, 'subtract')).toBeCloseTo(0.3);
    expect(textured(0.8, 0.5, 1, 'darken')).toBeCloseTo(0.5);
    expect(textured(0.4, 1, 1, 'linear-burn')).toBeCloseTo(0.4);
    expect(textured(0.4, 0.3, 1, 'hard-mix')).toBe(0);
    expect(textured(0.8, 0.3, 1, 'hard-mix')).toBe(1);
    expect(textured(0.9, 0.05, 1, 'height')).toBe(0);
    expect(textured(1, 0.9, 1, 'height')).toBe(1);
    // No depth leaves the paint alone, whatever the mode.
    for (const mode of ['overlay', 'color-burn', 'height'] as const)
      expect(textured(0.6, 0.2, 0, mode)).toBeCloseTo(0.6);

    const at = brushTexture({ texture: 'stripes', textureScale: 10 }, 100);
    const flipped = brushTexture(
      { texture: 'stripes', textureScale: 10, textureInvert: true },
      100,
    );
    expect(at && flipped).toBeTruthy();
    for (const [x, y] of [
      [1, 1],
      [6, 3],
    ])
      expect((at as Tex)(x, y) + (flipped as Tex)(x, y)).toBeCloseTo(1);
    const lighter = brushTexture(
      { texture: 'paper', textureBrightness: 150 },
      100,
    ) as Tex;
    expect(lighter(13, 7)).toBeGreaterThan(
      (brushTexture({ texture: 'paper' }, 100) as Tex)(13, 7),
    );

    const whole = paint(line({ texture: 'checker', textureDepth: 100 }));
    const tips = paint(
      line({
        texture: 'checker',
        textureDepth: 100,
        textureEachTip: true,
        spacing: 10,
      }),
    );
    // A pattern's dark squares take the paint away, a stroke or each tip.
    const values = (pixels: Uint8ClampedArray) =>
      new Set(
        Array.from({ length: 60 }, (_, i) => alphaAt(pixels, 20 + i, 50)),
      );
    expect(values(whole).has(0)).toBe(true);
    expect(values(tips).has(0)).toBe(true);
    // Depth jitter varies each tip: paint builds up unevenly.
    const jittered = paint(
      line({
        texture: 'paper',
        textureDepth: 100,
        textureEachTip: true,
        textureDepthJitter: 100,
        flow: 30,
      }),
    );
    expect(jittered).not.toEqual(
      paint(
        line({
          texture: 'paper',
          textureDepth: 100,
          textureEachTip: true,
          flow: 30,
        }),
      ),
    );
  });

  it('makes a soft edge speckled with noise, the middle solid', () => {
    // One dab, 30 across.
    const dab = { size: 30, points: [0.5, 0.5] };
    const speckled = paint(line({ hardness: 0, noise: true }, dab));
    expect(alphaAt(speckled, 50, 50)).toBe(255);
    const edge = Array.from({ length: 20 }, (_, i) =>
      alphaAt(speckled, 36 + (i % 10), 46 + Math.floor(i / 10) * 8),
    );
    // Each pixel of the edge is all paint or none.
    expect(edge.every((a) => a === 0 || a === 255)).toBe(true);
    expect(new Set(edge).size).toBe(2);
  });

  it('scatters along the line too, and makes the color purer or greyer', () => {
    const across = strokeDabs(line({ scatter: 300 }), S, S, 3);
    const both = strokeDabs(line({ scatter: 300, scatterBoth: true }), S, S, 3);
    // Across only, every dab keeps its place along the line.
    const steps = (dabs: { x: number }[]) =>
      dabs.slice(1).some((dab, i) => dab.x < dabs[i].x);
    expect(steps(across)).toBe(false);
    expect(steps(both)).toBe(true);
    const [grey] = strokeDabs(
      line({ purity: -100 }, { color: '#cc3344' }),
      S,
      S,
    );
    expect(new Set(grey.color.map(Math.round)).size).toBe(1);
    const [pure] = strokeDabs(
      line({ purity: 100 }, { color: '#cc8888' }),
      S,
      S,
    );
    expect(Math.min(...pure.color)).toBeLessThan(1);
  });

  it('grows out of nothing and thins into it', () => {
    const dabs = strokeDabs(line({ taperIn: 200, taperOut: 200 }), S, S);
    const sizes = dabs.map(({ size }) => size);
    const middle = sizes[Math.floor(sizes.length / 2)];
    expect(middle).toBeCloseTo(10);
    expect(sizes[0]).toBeLessThan(0.01);
    expect(sizes.at(-1)).toBeLessThan(0.01);
    const first = sizes.findIndex((size) => size > 9.9);
    expect(sizes.slice(0, first)).toEqual(
      [...sizes.slice(0, first)].sort((a, b) => a - b),
    );
    const painted = paintedStroke(line({ taperIn: 200 }), S, S);
    expect(painted?.data.every((v) => v >= 0 && v <= 1)).toBe(true);
  });

  it('is drawn out the way a pen leans', () => {
    const tilt = [0, 1, 0, 1];
    const [flat] = strokeDabs(line({ tilt: 100 }, { tilt }), S, S);
    expect(flat.size).toBeCloseTo(40);
    expect(flat.size * flat.roundness).toBeCloseTo(10);
    expect(flat.angle).toBeCloseTo(Math.PI / 2);
    const [upright] = strokeDabs(
      line({ tilt: 100 }, { tilt: [0, 0, 0, 0] }),
      S,
      S,
    );
    expect(upright).toMatchObject({ size: 10, roundness: 1, angle: 0 });
    const [without] = strokeDabs(line({}, { tilt }), S, S);
    expect(without).toMatchObject({ size: 10, roundness: 1, angle: 0 });
  });

  it('keeps only settings it knows', () => {
    const stroke = normalizeStroke(
      line({
        texture: 'bricks',
        textureMode: 'height',
        textureInvert: true,
        textureBrightness: 400,
        noise: true,
        scatterBoth: true,
        purity: -50,
      }),
    );
    expect(stroke?.brush).toEqual({
      texture: 'bricks',
      textureMode: 'height',
      textureInvert: true,
      textureBrightness: 150,
      noise: true,
      scatterBoth: true,
      purity: -50,
    });
    expect(
      normalizeStroke(line({ textureMode: 'nope' as never }))?.brush,
    ).toEqual({});
  });
});

type Tex = (x: number, y: number) => number;

describe('a tip kept as a picture of its own', () => {
  const wide = 300;
  const tip: Tip = {
    width: wide,
    height: 200,
    data: Uint8Array.from({ length: wide * 200 }, (_, i) =>
      (i % wide) % 2 ? 255 : 0,
    ),
  };
  const text = tipOfAsset('tip-stripes');

  it('is told by its asset, and painted with once it is given', () => {
    expect(tipAsset(text)).toBe('tip-stripes');
    expect(tipAsset('1x1:/w==')).toBeNull();
    expect(isTip(text)).toBe(true);
    expect(decodeTip(text)).toBeNull();
    giveTip('tip-stripes', tip);
    expect(decodeTip(text)).toBe(tip);
    expect(normalizeStroke(line({ tip: text }))?.brush?.tip).toBe(text);
  });

  it('is as dark small as it is large: none of it is left out', () => {
    expect(tipFor(tip, 300)).toBe(tip);
    expect(tipFor(tip, 151)).toBe(tip);
    expect(tipFor(tip, 30)).toMatchObject({ width: 38, height: 25 });
    const small = tipFor(tip, 30).data;
    expect(Math.min(...small)).toBeGreaterThan(126);
    expect(Math.max(...small)).toBeLessThan(130);
  });

  it('covers each pixel as the tip does, turned, flat and flipped', () => {
    giveTip('tip-stripes', tip);
    for (const brush of [
      {},
      { angle: 33, roundness: 40 },
      { flipX: true, flipY: true, angle: -10 },
      { aliased: true },
    ] as Brush[]) {
      const stroke = line(
        { ...brush, tip: text },
        {
          size: 60,
          points: [0.5, 0.5],
        },
      );
      const [dab] = strokeDabs(stroke, S, S);
      const painted = paintedStroke(stroke, S, S);
      if (!painted) throw new Error('nothing painted');
      for (let y = 0; y < painted.height; y += 3) {
        for (let x = 0; x < painted.width; x++) {
          const cover = sampledCover(
            painted.x + x + 0.5 - dab.x,
            painted.y + y + 0.5 - dab.y,
            dab,
            tipFor(tip, 60),
            brush.aliased === true,
          );
          const at = (y * painted.width + x) * 4 + 3;
          expect(painted.data[at]).toBeCloseTo(cover, 4);
        }
      }
    }
  });
});

describe('a round tip laid many pixels at a time', () => {
  it('covers each as the tip does', () => {
    for (const [brush, size] of [
      [{ hardness: 100 }, 40],
      [{ hardness: 30, roundness: 40, angle: 25 }, 40],
      [{ hardness: 0 }, 3],
      [{ aliased: true, roundness: 60 }, 21],
      [{ hardness: 70 }, 0.8],
    ] as [Brush, number][]) {
      const stroke = line(brush, { size, points: [0.503, 0.497] });
      const [dab] = strokeDabs(stroke, S, S);
      const painted = paintedStroke(stroke, S, S);
      if (!painted) throw new Error('nothing painted');
      const hardness = (brush.hardness ?? 100) / 100;
      for (let y = 0; y < painted.height; y++) {
        for (let x = 0; x < painted.width; x++) {
          const cover = tipCover(
            painted.x + x + 0.5 - dab.x,
            painted.y + y + 0.5 - dab.y,
            dab,
            hardness,
            brush.aliased === true,
          );
          const at = (y * painted.width + x) * 4 + 3;
          expect(painted.data[at]).toBeCloseTo(cover, 5);
        }
      }
    }
  });
});
