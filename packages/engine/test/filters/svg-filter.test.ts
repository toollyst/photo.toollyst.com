import { describe, expect, it } from 'vitest';

import { applySvgFilter, readSvgFilter } from '../../src';
import { svgFilterFloats } from '../../src/filters/svg-filter';

const W = 20;
const H = 10;

/** A picture `W` × `H` of `rgba`, or see-through with `rgba` in the box. */
function picture(
  rgba: [number, number, number, number],
  box?: { x: number; y: number; width: number; height: number },
) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const inside =
        !box ||
        (x >= box.x &&
          x < box.x + box.width &&
          y >= box.y &&
          y < box.y + box.height);
      if (inside) data.set(rgba, (y * W + x) * 4);
    }
  }
  return data;
}

const at = (data: Uint8ClampedArray, x: number, y: number) => [
  ...data.slice((y * W + x) * 4, (y * W + x) * 4 + 4),
];

const run = (data: Uint8ClampedArray, markup: string, scale = 1) =>
  applySvgFilter(data, W, H, markup, { scale });

describe('SVG filters', () => {
  it('reads a filter alone, in an SVG, or bare primitives', () => {
    expect(
      readSvgFilter('<filter id="a"><feOffset dx="1"/></filter>')?.name,
    ).toBe('filter');
    expect(
      readSvgFilter(
        '<svg xmlns="http://www.w3.org/2000/svg"><defs><filter><feFlood/></filter></defs></svg>',
      )?.children,
    ).toHaveLength(1);
    expect(readSvgFilter('<feGaussianBlur stdDeviation="2"/>')?.name).toBe(
      'filter',
    );
    expect(readSvgFilter('not a filter')).toBeNull();
  });

  it('floods a color into what is drawn', () => {
    const square = picture([0, 0, 255, 255], {
      x: 5,
      y: 2,
      width: 5,
      height: 5,
    });
    const done = run(
      square,
      '<feFlood flood-color="#ff0000"/><feComposite in2="SourceAlpha" operator="in"/>',
    );
    expect(at(done, 6, 3)).toEqual([255, 0, 0, 255]);
    expect(at(done, 1, 1)[3]).toBe(0);
  });

  it('offsets by user units, scaled to pixels', () => {
    const dot = picture([0, 255, 0, 255], { x: 2, y: 2, width: 1, height: 1 });
    const done = run(dot, '<feOffset dx="3" dy="1"/>', 2);
    expect(at(done, 8, 4)).toEqual([0, 255, 0, 255]);
    expect(at(done, 2, 2)[3]).toBe(0);
  });

  it('blurs past the edge of what is drawn, its light kept', () => {
    const dot = picture([255, 255, 255, 255], {
      x: 10,
      y: 5,
      width: 1,
      height: 1,
    });
    const done = run(dot, '<feGaussianBlur stdDeviation="1.5"/>');
    expect(at(done, 10, 5)[3]).toBeLessThan(255);
    expect(at(done, 11, 5)[3]).toBeGreaterThan(0);
    expect(at(done, 9, 5)[3]).toBe(at(done, 11, 5)[3]);
    const total = Array.from(
      { length: W * H },
      (_, i) => done[i * 4 + 3],
    ).reduce((a, b) => a + b, 0);
    expect(Math.abs(total - 255)).toBeLessThan(20);
  });

  it('dilates and erodes', () => {
    const dot = picture([255, 0, 0, 255], { x: 10, y: 5, width: 1, height: 1 });
    const grown = run(dot, '<feMorphology operator="dilate" radius="1"/>');
    expect(at(grown, 9, 4)).toEqual([255, 0, 0, 255]);
    expect(at(grown, 8, 5)[3]).toBe(0);
    const gone = run(grown, '<feMorphology operator="erode" radius="1"/>');
    expect(at(gone, 10, 5)[3]).toBe(255);
    expect(at(gone, 9, 4)[3]).toBe(0);
  });

  it('changes colors by matrix and transfer, in sRGB when asked', () => {
    const gray = picture([100, 150, 200, 255]);
    const inverted = run(
      gray,
      '<filter color-interpolation-filters="sRGB"><feComponentTransfer><feFuncR type="table" tableValues="1 0"/><feFuncG type="table" tableValues="1 0"/><feFuncB type="table" tableValues="1 0"/></feComponentTransfer></filter>',
    );
    expect(at(inverted, 0, 0)).toEqual([155, 105, 55, 255]);
    const alpha = run(
      picture([255, 255, 255, 255]),
      '<feColorMatrix type="luminanceToAlpha"/>',
    );
    expect(at(alpha, 0, 0)[3]).toBe(255);
    const gone = run(gray, '<feColorMatrix type="saturate" values="0"/>');
    const [r, g, b] = at(gone, 0, 0);
    expect(r).toBe(g);
    expect(g).toBe(b);
  });

  it('multiplies two inputs as feBlend', () => {
    const half = picture([128, 128, 128, 255]);
    const done = run(
      half,
      '<filter color-interpolation-filters="sRGB"><feFlood flood-color="#ff0000" result="red"/><feBlend in="SourceGraphic" in2="red" mode="multiply"/></filter>',
    );
    expect(at(done, 0, 0)).toEqual([128, 0, 0, 255]);
  });

  it('makes the same turbulence for a seed, another for another', () => {
    const empty = picture([0, 0, 0, 0]);
    const noise =
      '<feTurbulence type="fractalNoise" baseFrequency="0.2" numOctaves="2" seed="3"/>';
    const one = run(empty, noise);
    expect(run(empty, noise)).toEqual(one);
    expect(run(empty, noise.replace('seed="3"', 'seed="4"'))).not.toEqual(one);
    // Fractal noise round the middle, and see-through in parts.
    const alphas = Array.from({ length: W * H }, (_, i) => one[i * 4 + 3]);
    const mean = alphas.reduce((a, b) => a + b, 0) / alphas.length;
    expect(mean).toBeGreaterThan(80);
    expect(mean).toBeLessThan(180);
    expect(new Set(alphas).size).toBeGreaterThan(20);
  });

  it('moves pixels by a map, as far as its channel says', () => {
    const line = picture([0, 0, 255, 255], {
      x: 10,
      y: 0,
      width: 1,
      height: H,
    });
    const still = run(
      line,
      // In sRGB, as gray is half way there only.
      '<filter color-interpolation-filters="sRGB"><feFlood flood-color="#808080" result="map"/><feDisplacementMap in="SourceGraphic" in2="map" scale="10" xChannelSelector="R" yChannelSelector="G"/></filter>',
    );
    expect(at(still, 10, 5)[3]).toBeGreaterThan(200);
    // Red all the way: each pixel reads 5 to its right.
    const moved = run(
      line,
      '<filter color-interpolation-filters="sRGB"><feFlood flood-color="#ff8080" result="map"/><feDisplacementMap in="SourceGraphic" in2="map" scale="10" xChannelSelector="R" yChannelSelector="G"/></filter>',
    );
    expect(at(moved, 5, 5)[3]).toBeGreaterThan(200);
    expect(at(moved, 10, 5)[3]).toBe(0);
  });

  it('lights a flat surface from straight above, fully', () => {
    const flat = picture([0, 0, 0, 255]);
    const diffuse = run(
      flat,
      '<feDiffuseLighting lighting-color="white" diffuseConstant="1"><feDistantLight azimuth="0" elevation="90"/></feDiffuseLighting>',
    );
    expect(at(diffuse, 10, 5)).toEqual([255, 255, 255, 255]);
    const specular = run(
      flat,
      '<feSpecularLighting specularExponent="20"><feDistantLight elevation="90"/></feSpecularLighting>',
    );
    expect(at(specular, 10, 5)).toEqual([255, 255, 255, 255]);
    // Lit from the side, a flat surface is dark.
    const side = run(
      flat,
      '<feDiffuseLighting><feDistantLight azimuth="0" elevation="0"/></feDiffuseLighting>',
    );
    expect(at(side, 10, 5)).toEqual([0, 0, 0, 255]);
  });

  it('casts a drop shadow under what is drawn', () => {
    const square = picture([255, 255, 255, 255], {
      x: 2,
      y: 2,
      width: 4,
      height: 4,
    });
    const done = run(
      square,
      '<feDropShadow dx="3" dy="0" stdDeviation="0" flood-color="#000000"/>',
    );
    expect(at(done, 3, 3)).toEqual([255, 255, 255, 255]);
    expect(at(done, 8, 3)).toEqual([0, 0, 0, 255]);
  });

  it('works on premultiplied floats too, unrounded, as the bytes round it', () => {
    const markup =
      '<feGaussianBlur stdDeviation="1.5"/><feColorMatrix type="saturate" values="0.4"/>';
    const bytes = picture([200, 60, 30, 255], {
      x: 4,
      y: 2,
      width: 8,
      height: 5,
    });
    const floats = new Float32Array(bytes.length);
    for (let i = 0; i < bytes.length; i += 4) {
      const a = bytes[i + 3] / 255;
      floats[i + 3] = a;
      for (let c = 0; c < 3; c++) floats[i + c] = (bytes[i + c] / 255) * a;
    }
    const exact = svgFilterFloats(floats, W, H, markup, { scale: 1 });
    expect(exact).not.toBeNull();
    const rounded = run(bytes, markup);
    for (let i = 0; i < rounded.length; i += 4) {
      const a = exact?.[i + 3] ?? 0;
      expect(rounded[i + 3]).toBe(Math.round(a * 255));
      if (a <= 0) continue;
      for (let c = 0; c < 3; c++) {
        expect(rounded[i + c]).toBe(
          Math.round(((exact?.[i + c] ?? 0) / a) * 255),
        );
      }
    }
    expect(svgFilterFloats(floats, W, H, '<g/>', { scale: 1 })).toBeNull();
  });

  /** A ramp of `n` opaque grays 0–1, as premultiplied floats one row high. */
  const ramp = (n: number) => {
    const data = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      data.fill(i / (n - 1), i * 4, i * 4 + 3);
      data[i * 4 + 3] = 1;
    }
    return data;
  };
  const linearOf = (v: number) =>
    v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const srgbOf = (v: number) =>
    v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
  const transfer = (fn: string) =>
    `<feComponentTransfer><feFuncR ${fn}/><feFuncG ${fn}/><feFuncB ${fn}/></feComponentTransfer>`;

  it('posterizes crisply: each pixel decided on its own, in linear light', () => {
    const n = 4001;
    const steps = [0, 0.25, 0.5, 0.75, 1];
    const done = svgFilterFloats(
      ramp(n),
      n,
      1,
      transfer(`type="discrete" tableValues="${steps.join(' ')}"`),
      { scale: 1 },
    );
    if (!done) throw new Error('no filter');
    const shown = steps.map(srgbOf);
    let most = 0;
    for (let i = 0; i < n; i++) {
      const lin = linearOf(i / (n - 1));
      // One of the steps, and the one the pixel's own value picks.
      const meant =
        shown[Math.min(steps.length - 1, Math.floor(lin * steps.length))];
      for (let c = 0; c < 3; c++) {
        most = Math.max(most, Math.abs(done[i * 4 + c] - meant));
      }
    }
    expect(most).toBeLessThan(1e-6);
  });

  it('works a gamma out exactly, in linear light and in sRGB', () => {
    const n = 4001;
    const gamma = 'type="gamma" amplitude="1.1" exponent="2.2" offset="0.01"';
    const curve = (v: number) => Math.min(1, 1.1 * v ** 2.2 + 0.01);
    for (const space of ['linearRGB', 'sRGB']) {
      const done = svgFilterFloats(
        ramp(n),
        n,
        1,
        `<filter color-interpolation-filters="${space}">${transfer(gamma)}</filter>`,
        { scale: 1 },
      );
      if (!done) throw new Error('no filter');
      let most = 0;
      for (let i = 0; i < n; i++) {
        const v = i / (n - 1);
        const meant = space === 'sRGB' ? curve(v) : srgbOf(curve(linearOf(v)));
        most = Math.max(most, Math.abs(done[i * 4] - meant));
      }
      // Float rounding only: far under a 4096th of a level.
      expect(most, space).toBeLessThan(1e-5);
    }
  });
});

describe('an SVG filter past 0–1 (RT-124)', () => {
  it('gives back values above 1 and below 0 through linear light and back', () => {
    // Straight colors past sRGB (a highlight after +3 stops, a P3 green),
    // premultiplied, at full and half alpha.
    const straight = [
      [2.4, 1.3, 0.5, 1],
      [-0.2, 1.1, -0.05, 1],
      [3, -0.4, 0.8, 0.5],
    ];
    const source = Float32Array.from(
      straight.flatMap(([r, g, b, a]) => [r * a, g * a, b * a, a]),
    );
    const out = svgFilterFloats(
      source,
      3,
      1,
      '<filter><feOffset dx="0" dy="0"/></filter>',
      { scale: 1 },
    );
    expect(out).not.toBeNull();
    for (let i = 0; i < source.length; i++) {
      expect(out?.[i], `value ${i}`).toBeCloseTo(source[i], 5);
    }
  });
});
