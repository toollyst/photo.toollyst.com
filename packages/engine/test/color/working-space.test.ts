import { describe, expect, it } from 'vitest';

import {
  type FloatPicture,
  linearOf,
  linearSrgbIcc,
} from '../../src/codecs/float-picture';
import {
  type Curve,
  colorProfile,
  type ProfileSpec,
} from '../../src/color/icc';
import { readIcc, writeIcc } from '../../src/color/icc-file';
import { RGB_SPACES, SRGB_CURVE, screen } from '../../src/color/profiles';
import { runProgram } from '../../src/color/program';
import {
  extendedCurve,
  fromWorkingSpace,
  toWorkingSpace,
  workingSpaceProgram,
  workingSpaceProgramOf,
} from '../../src/color/working-space';
import {
  inverse,
  type Mat3,
  toLinear,
  toSrgbSigned,
  transform,
} from '../../src/core/color/color-space';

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

  it('brings a linear sRGB file’s exact levels back exact, no profile matrix between', () => {
    // A 32-bit TIFF of 8-bit levels: linear light, linear sRGB's profile.
    const levels = Array.from({ length: 256 }, (_, l) => l);
    const file = picture(
      levels.map((l) => {
        const v = linearOf(l / 255);
        return [v, v, v];
      }),
      { profile: linearSrgbIcc(), linear: true },
    );
    const back = toWorkingSpace(file);
    for (const l of levels) {
      for (const v of pixel(back, l)) {
        // Within the dither's 2⁻¹² of a level: the level itself.
        expect(Math.abs(v * 255 - l)).toBeLessThan(2 ** -12);
      }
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

  it('takes a file’s NaN as 0 and ±∞ as ±65504 before its curves and matrix, never a value a curve makes of NaN', () => {
    const lit = (more: Partial<FloatPicture>) =>
      pixel(
        toWorkingSpace(
          picture(
            [[Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]],
            more,
          ),
        ),
        0,
      );
    const encoded = 1.055 * 65504 ** (1 / 2.4) - 0.055;
    // Linear light in sRGB's primaries: 0 is 0, ±65504 through the curve.
    const [zero, most, least] = lit({ bits: 32, linear: true });
    expect(zero).toBe(0);
    expect(most).toBeCloseTo(encoded, 3);
    expect(least).toBeCloseTo(-encoded, 3);
    // Through a profile's matrix (P3) and through a gray curve: all finite.
    const gray: ProfileSpec = {
      name: 'Gray 1.8',
      deviceClass: 'mntr',
      model: 'gray',
      pcs: 'XYZ',
      white: RGB_SPACES.srgb.white,
      shaper: { curves: [{ kind: 'gamma', gamma: 1.8 }] },
      tables: {},
    };
    for (const more of [
      { bits: 32, linear: true, space: P3 },
      { space: gray },
    ] as Partial<FloatPicture>[]) {
      for (const v of lit(more)) expect(Number.isFinite(v)).toBe(true);
    }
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

describe('a profile made of tables, on the GPU engine', () => {
  // P3 bent a little and kept in a 9³ color table of PCS XYZ (coded up to
  // 2), as a printer's or a camera's RGB profile holds its colors.
  const top = 65535 / 32768;
  const primaries = P3.shaper?.primaries ?? [];
  const grid = 9;
  const data = new Float32Array(grid ** 3 * 3);
  let k = 0;
  for (let r = 0; r < grid; r++)
    for (let g = 0; g < grid; g++)
      for (let b = 0; b < grid; b++) {
        const light = [r, g, b].map((v) => toLinear(v / (grid - 1)) ** 1.1);
        for (let row = 0; row < 3; row++) {
          const xyz = primaries.reduce(
            (sum, p, i) => sum + p[row] * light[i],
            0,
          );
          data[k++] = xyz / top;
        }
      }
  const spec: ProfileSpec = {
    ...P3,
    name: 'P3 bent, as a table',
    shaper: undefined,
    tables: {
      A2B0: {
        direction: 'AToB',
        clut: { grid: [grid, grid, grid], outputs: 3, data },
        pcsCoding: 'v4',
      },
    },
  };
  const srgbOfPcs = inverse(
    [0, 1, 2].flatMap((row) =>
      (RGB_SPACES.srgb.shaper?.primaries ?? []).map((p) => p[row]),
    ) as unknown as Mat3,
  );
  const exact = (rgb: number[]) =>
    transform(srgbOfPcs, colorProfile(spec).toPcs('relative')(rgb)).map(
      toSrgbSigned,
    );
  let seed = 5;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const colors = Array.from({ length: 3000 }, () => [
    random(),
    random(),
    random(),
  ]);

  it('is its exact conversion within 1/4096, past sRGB unclipped', () => {
    const program = workingSpaceProgram(spec);
    if (!program) throw new Error('A table profile has a program.');
    let most = 0;
    let past = 0;
    for (const rgb of colors) {
      const want = exact(rgb);
      const got = runProgram(program, rgb[0], rgb[1], rgb[2]);
      for (let c = 0; c < 3; c++) {
        most = Math.max(most, Math.abs(got[c] - want[c]));
        if (got[c] < 0 || got[c] > 1) past++;
      }
    }
    expect(most).toBeLessThanOrEqual(1 / 4096);
    // P3's greens past sRGB, kept.
    expect(past).toBeGreaterThan(0);
    // The 8-bit-era grid of results (65³, read between its points) is
    // further off than the program.
    const byGrid = toWorkingSpace(picture(colors, { space: spec }));
    let gridMost = 0;
    colors.forEach((rgb, i) => {
      const want = exact(rgb);
      pixel(byGrid, i).forEach((v, c) => {
        gridMost = Math.max(gridMost, Math.abs(v - want[c]));
      });
    });
    expect(gridMost).toBeGreaterThan(most);
  });

  it('is none for a profile the CPU converts exactly', () => {
    expect(workingSpaceProgram(P3)).toBeNull();
    expect(workingSpaceProgram(RGB_SPACES['adobe-rgb'])).toBeNull();
  });

  it('is the picture’s own, by the colors it names', () => {
    expect(workingSpaceProgramOf(picture(colors, { space: spec }))).toEqual(
      workingSpaceProgram(spec),
    );
    expect(workingSpaceProgramOf(picture(colors, { space: P3 }))).toBeNull();
    expect(workingSpaceProgramOf(picture(colors, {}))).toBeNull();
  });
});
