import { describe, expect, it } from 'vitest';

import type { FloatPicture } from '../../src/codecs/float-picture';
import type { Curve, ProfileSpec } from '../../src/color/icc';
import { readIcc, writeIcc } from '../../src/color/icc-file';
import { RGB_SPACES, SRGB_CURVE, screen } from '../../src/color/profiles';
import {
  extendedCurve,
  fromWorkingSpace,
  toWorkingSpace,
} from '../../src/color/working-space';
import { toLinear } from '../../src/core/color-space';

const picture = (
  pixels: number[][],
  more: Partial<FloatPicture> = {},
): FloatPicture => ({
  width: pixels.length,
  height: 1,
  data: Float32Array.from(pixels.flatMap((p) => [...p, 1])),
  bits: 16,
  ...more,
});

const pixel = (p: FloatPicture, i: number) =>
  Array.from(p.data.subarray(i * 4, i * 4 + 3));

const close = (a: number[], b: number[], within: number) => {
  for (const [i, v] of a.entries()) {
    expect(Math.abs(v - b[i])).toBeLessThan(within);
  }
};

const P3 = RGB_SPACES['display-p3'];

describe('the working space, extended sRGB', () => {
  it('takes Display P3’s red outside sRGB unclamped, and back within 1e-4', () => {
    // As a file embeds it (the curve a table) and as the spec (the formula).
    for (const more of [
      { profile: writeIcc(P3) },
      { space: P3 },
    ] as Partial<FloatPicture>[]) {
      const red = picture([[1, 0, 0]], more);
      const working = toWorkingSpace(red);
      const [r, g, b] = pixel(working, 0);
      expect(r).toBeGreaterThan(1);
      expect(g).toBeLessThan(0);
      expect(b).toBeLessThan(0);
      // The published P3 red in extended sRGB: (1.0931, −0.2267, −0.1501).
      close([r, g, b], [1.0931, -0.2267, -0.1501], 2e-3);
      expect(working.profile).toBeUndefined();
      const spec = more.profile ? readIcc(more.profile) : P3;
      close(pixel(fromWorkingSpace(working, spec), 0), [1, 0, 0], 1e-4);
    }
  });

  it('round-trips Adobe RGB, ProPhoto and P3 colors, the wide ones out of 0–1', () => {
    const colors = [
      [0, 1, 0],
      [0, 0, 1],
      [0.2, 0.9, 0.4],
      [0.5, 0.5, 0.5],
      [0.01, 0.002, 0.03],
    ];
    for (const id of ['adobe-rgb', 'prophoto-rgb', 'display-p3'] as const) {
      const spec = RGB_SPACES[id];
      const working = toWorkingSpace(picture(colors, { space: spec }));
      const green = pixel(working, 0);
      expect(Math.min(...green)).toBeLessThan(0);
      // Gray stays gray, its light the same.
      const curve = extendedCurve(spec.shaper?.curves[0] ?? SRGB_CURVE);
      const gray = extendedCurve(SRGB_CURVE).encode(curve.decode(0.5));
      close(pixel(working, 3), [gray, gray, gray], 1e-4);
      const back = fromWorkingSpace(working, spec);
      // A pure gamma is infinitely steep at 0, where a float's last bit of
      // light is a visible step: compare those in light, the rest as values.
      colors.forEach((c, i) => {
        const got = pixel(back, i);
        close(got.map(curve.decode), c.map(curve.decode), 1e-6);
        close(
          got.filter((_, k) => c[k] > 0),
          c.filter((v) => v > 0),
          1e-4,
        );
      });
    }
  });

  it('keeps 16-bit steps apart and in order through a conversion', () => {
    const steps = Array.from({ length: 64 }, (_, i) => {
      const v = (30000 + i) / 65535;
      return [v, v * 0.5, 1 - v];
    });
    const working = toWorkingSpace(picture(steps, { space: P3 }));
    for (let i = 1; i < 64; i++) {
      expect(working.data[i * 4]).toBeGreaterThan(working.data[(i - 1) * 4]);
    }
  });

  it('leaves sRGB as it is, and brings linear light into the curve unclamped', () => {
    const srgb = picture([[0.2, 0.4, 0.6]], {
      profile: writeIcc(RGB_SPACES.srgb),
    });
    expect(toWorkingSpace(srgb).data).toBe(srgb.data);
    expect(toWorkingSpace(picture([[0.3, 0.3, 0.3]])).data).toEqual(
      Float32Array.of(0.3, 0.3, 0.3, 1),
    );
    const linear = toWorkingSpace(
      picture([[0.5, 2, -0.1]], { bits: 32, linear: true }),
    );
    const [half, two, below] = pixel(linear, 0);
    expect(half).toBeCloseTo(0.735357, 5);
    expect(two).toBeCloseTo(1.055 * 2 ** (1 / 2.4) - 0.055, 5);
    expect(below).toBeCloseTo(-(1.055 * 0.1 ** (1 / 2.4) - 0.055), 5);
    // Linear light in P3's primaries: its red, past sRGB's.
    const p3 = toWorkingSpace(
      picture([[1, 0, 0]], { linear: true, space: P3 }),
    );
    close(pixel(p3, 0), [1.0931, -0.2267, -0.1501], 2e-3);
    close(
      pixel(fromWorkingSpace(p3, P3, { linear: true }), 0),
      [1, 0, 0],
      1e-4,
    );
  });

  it('brings gray through its tone curve, the same light on R, G and B', () => {
    const gray: ProfileSpec = {
      name: 'Gray 1.8',
      deviceClass: 'mntr',
      model: 'gray',
      pcs: 'XYZ',
      white: RGB_SPACES.srgb.white,
      shaper: { curves: [{ kind: 'gamma', gamma: 1.8 }] },
      tables: {},
    };
    const values = [0, 0.1, 0.5, 0.9, 1];
    const working = toWorkingSpace(
      picture(
        values.map((v) => [v, v, v]),
        { space: gray },
      ),
    );
    values.forEach((v, i) => {
      const linear = v ** 1.8;
      const want =
        linear <= 0.0031308
          ? linear * 12.92
          : 1.055 * linear ** (1 / 2.4) - 0.055;
      close(pixel(working, i), [want, want, want], 1e-5);
    });
    close(pixel(fromWorkingSpace(working, gray), 2), [0.5, 0.5, 0.5], 1e-4);
  });

  it('reads a profile made of tables through its tables, P3 the same as its matrix inside the tables’ range', () => {
    const matrix = P3.shaper?.primaries ?? [];
    // P3 as an AToB table: sRGB's curve, then its primaries (PCS XYZ coded up to 2).
    const top = 65535 / 32768;
    const tables: ProfileSpec = {
      ...P3,
      name: 'P3 as tables',
      shaper: undefined,
      tables: {
        A2B0: {
          direction: 'AToB',
          m: [SRGB_CURVE, SRGB_CURVE, SRGB_CURVE],
          matrix: [
            ...[0, 1, 2].flatMap((row) => matrix.map((p) => p[row] / top)),
            0,
            0,
            0,
          ],
          b: Array.from(
            { length: 3 },
            (): Curve => ({ kind: 'gamma', gamma: 1 }),
          ),
          pcsCoding: 'v4',
        },
      },
    };
    // Not P3's red: its XYZ has a Z below 0, which a table can't hold.
    const colors = [
      [0, 1, 0],
      [0.3, 0.6, 0.2],
      [0.9, 0.9, 0.1],
      [0.5, 0.4, 0.7],
    ];
    const byTables = toWorkingSpace(picture(colors, { space: tables }));
    const byMatrix = toWorkingSpace(picture(colors, { space: P3 }));
    colors.forEach((_, i) => {
      close(pixel(byTables, i), pixel(byMatrix, i), 1e-3);
    });
  });

  it('carries curves past 0–1: mirrored below, the formula or the last step above', () => {
    const srgb = extendedCurve(SRGB_CURVE);
    expect(srgb.decode(-0.5)).toBeCloseTo(-toLinear(0.5), 10);
    expect(srgb.decode(1.2)).toBeCloseTo(((1.2 + 0.055) / 1.055) ** 2.4, 10);
    const curves: Curve[] = [
      { kind: 'gamma', gamma: 2.2 },
      { kind: 'para', type: 0, params: [1.8] },
      { kind: 'para', type: 1, params: [2.2, 1.1, -0.05] },
      { kind: 'para', type: 2, params: [2.4, 0.9, 0.1, 0.01] },
      SRGB_CURVE,
      {
        kind: 'para',
        type: 4,
        params: [
          2.4,
          1 / 1.055,
          0.055 / 1.055,
          1 / 12.92,
          0.04045,
          0.001,
          0.001,
        ],
      },
      {
        kind: 'table',
        values: Float32Array.from({ length: 1024 }, (_, i) => (i / 1023) ** 2),
      },
    ];
    for (const curve of curves) {
      const { decode, encode } = extendedCurve(curve);
      for (const x of [-1.5, -0.3, 0.05, 0.2, 0.5, 0.97, 1, 1.4, 3]) {
        const y = decode(x);
        expect(Number.isFinite(y)).toBe(true);
        // Types 1 and 2 cut off below their threshold: no way back there.
        if (
          curve.kind === 'para' &&
          (curve.type === 1 || curve.type === 2) &&
          Math.abs(x) < 0.12
        )
          continue;
        expect(Math.abs(encode(y) - x)).toBeLessThan(1e-4);
      }
    }
    const table = extendedCurve(curves[6]);
    expect(table.decode(1.5)).toBeGreaterThan(1.9);
  });

  it('leaves out a profile that can’t be read or is for other colors', () => {
    const broken = picture([[0.2, 0.4, 0.6]], {
      profile: Uint8Array.of(1, 2, 3),
    });
    expect(toWorkingSpace(broken).data).toBe(broken.data);
    const lab = picture([[0.2, 0.4, 0.6]], {
      space: screen('Not RGB', P3.shaper?.primaries ?? [], SRGB_CURVE),
    });
    lab.space = { ...(lab.space as ProfileSpec), model: 'lab' };
    expect(toWorkingSpace(lab).data).toBe(lab.data);
  });
});
