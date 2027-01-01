import { describe, expect, it } from 'vitest';

import {
  type FlatField,
  flatStopsAt,
  flatten,
  measureFlatField,
  normalizeFlatField,
  turnedField,
} from '../../src/core/flat-field';

const encode = (v: number) =>
  v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;

/** What a wide lens does: corners darker by cos⁴, off its middle, redder to the left. */
const light = (x: number, y: number): [number, number, number] => {
  const [dx, dy] = [(x - 0.47) * 1.5, y - 0.52];
  const dark = 1 / (1 + 1.1 * (dx * dx + dy * dy)) ** 2;
  return [
    0.5 * dark * (1 + 0.12 * (0.5 - x)),
    0.5 * dark,
    0.5 * dark * (1 - 0.1 * (0.5 - x)),
  ];
};

/** A seeded noise, −1–1. */
const noise = (seed: number) => {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return (s >>> 0) / 2 ** 31 - 1;
  };
};

const paper = (
  width: number,
  height: number,
  of: (x: number, y: number) => [number, number, number] = light,
  by = 1,
) => {
  const data = new Uint8ClampedArray(width * height * 4);
  const any = noise(7);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      const c = of((x + 0.5) / width, (y + 0.5) / height);
      for (let i = 0; i < 3; i++) {
        data[at + i] = 255 * encode(c[i] * by * (1 + 0.04 * any()));
      }
      data[at + 3] = 255;
    }
  }
  return { width, height, data };
};

const measured = (picture: ReturnType<typeof paper>, lies = 1): FlatField => {
  const field = measureFlatField(picture, 'paper.jpg', lies);
  if (typeof field === 'string') throw new Error(field);
  return field;
};

/** How far from even the light is once evened: the most any channel is off its mean. */
const unevenness = (field: FlatField, of = light) => {
  const values: number[][] = [[], [], []];
  for (let y = 0; y <= 20; y++) {
    for (let x = 0; x <= 30; x++) {
      const c = of(x / 30, y / 20);
      const up = flatStopsAt(field, x / 30, y / 20);
      for (let i = 0; i < 3; i++) values[i].push(c[i] * 2 ** up[i]);
    }
  }
  return Math.max(
    ...values.map((each) => Math.max(...each) / Math.min(...each) - 1),
  );
};

describe('a photo of white paper', () => {
  it('evens light and color to the corners within 2 %', () => {
    expect(unevenness(measured(paper(600, 400)))).toBeLessThan(0.02);
  });

  it('is not moved by dust on the sensor and a crease', () => {
    const spotted = paper(600, 400, (x, y) => {
      const c = light(x, y);
      let k = 1;
      for (const [sx, sy] of [
        [0.2, 0.3],
        [0.7, 0.15],
        [0.55, 0.8],
      ]) {
        const d = Math.hypot((x - sx) * 1.5, y - sy);
        if (d < 0.03) k *= 0.55;
      }
      if (Math.abs(x - 0.85) < 0.003) k *= 0.8;
      return c.map((v) => v * k) as [number, number, number];
    });
    expect(unevenness(measured(spotted))).toBeLessThan(0.025);
  });

  it('works on one taken two stops darker', () => {
    expect(unevenness(measured(paper(600, 400, light, 0.25)))).toBeLessThan(
      0.02,
    );
  });

  it('says why another photo can’t be one', () => {
    expect(measureFlatField(paper(300, 200, light, 3), 'x')).toBe('too-bright');
    expect(measureFlatField(paper(300, 200, light, 0.002), 'x')).toBe(
      'too-dark',
    );
    const scene = (x: number, y: number): [number, number, number] => {
      const v = (Math.floor(x * 9) + Math.floor(y * 6)) % 2 ? 0.4 : 0.1;
      return [v, v, v];
    };
    expect(measureFlatField(paper(300, 200, scene), 'x')).toBe('not-plain');
  });

  it('evens linear planes, the light or the color alone', () => {
    const field = measured(paper(600, 400));
    const at = (x: number, y: number, l: number, c: number) => {
      const planes = new Float32Array(4 * 30 * 20);
      for (let i = 0; i < 600; i++) {
        const v = light(((i % 30) + 0.5) / 30, (Math.floor(i / 30) + 0.5) / 20);
        planes.set([...v, 1], i * 4);
      }
      flatten(planes, 30, 20, field, l, c);
      return planes.subarray((y * 30 + x) * 4, (y * 30 + x) * 4 + 3);
    };
    const [left, right] = [at(0, 10, 0, 1), at(29, 10, 0, 1)];
    // Of one color, and still darker than the middle.
    expect(left[0] / left[2]).toBeCloseTo(right[0] / right[2], 1);
    expect(left[1]).toBeLessThan(0.4);
    const even = at(0, 0, 1, 0);
    expect(even[1]).toBeGreaterThan(0.48);
    expect(even[0] / even[2]).toBeGreaterThan(1.08);
    expect(Array.from(at(3, 4, 0, 0))).toEqual(
      Array.from(Float32Array.from(light(3.5 / 30, 4.5 / 20))),
    );
  });

  it('turns with the camera, each corner of the sensor its own', () => {
    const field = measured(paper(600, 400));
    for (const [lies, place] of [
      [6, (x: number, y: number) => [1 - y, x]],
      [8, (x: number, y: number) => [y, 1 - x]],
      [3, (x: number, y: number) => [1 - x, 1 - y]],
    ] as const) {
      const turned = turnedField(field, lies);
      for (const [x, y] of [
        [0.1, 0.2],
        [0.9, 0.4],
      ]) {
        const [px, py] = place(x, y);
        const [is, was] = [
          flatStopsAt(turned, px, py),
          flatStopsAt(field, x, y),
        ];
        for (let c = 0; c < 3; c++) expect(is[c]).toBeCloseTo(was[c], 6);
      }
      expect(turnedField(turned, 1)).toEqual(field);
    }
  });

  it('is kept as it is, and nothing else is one', () => {
    const field = measured(paper(300, 200));
    expect(normalizeFlatField(JSON.parse(JSON.stringify(field)))).toEqual(
      field,
    );
    expect(JSON.stringify(field).length).toBeLessThan(4000);
    for (const bad of [
      null,
      {},
      { ...field, stops: [1] },
      { ...field, across: 0 },
    ]) {
      expect(normalizeFlatField(bad)).toBeNull();
    }
  });
});
