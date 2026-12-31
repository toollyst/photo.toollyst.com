import { describe, expect, it } from 'vitest';

import {
  chromaOf,
  countScope,
  fromSkin,
  onVectorscope,
  type Scope,
  type ScopeKind,
  scopePicture,
} from '../../../src/core/color/scopes';

type Rgb = readonly [number, number, number];

/** Bars side by side, each `wide` pixels. */
function bars(colors: readonly Rgb[], wide = 8, height = 16) {
  const width = colors.length * wide;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data.set([...colors[Math.floor((i % width) / wide)], 255], i * 4);
  }
  return { data, width, height };
}
const counted = (
  colors: readonly Rgb[],
  kind: ScopeKind,
  near = false,
): Scope => {
  const picture = bars(colors);
  return countScope(picture.data, picture, { kind, near });
};
/** The cells that have any, as x and y. */
const cells = ({ counts, width }: Scope) =>
  [...counts.entries()]
    .filter(([, count]) => count)
    .map(([i]) => [i % width, Math.floor(i / width)]);

/** What a standard says of the six colors of color bars (Rec. 709): how blue and how red each is less its light. */
const BARS: Record<string, { color: Rgb; cb: number; cr: number }> = {
  red: { color: [1, 0, 0], cb: -0.1146, cr: 0.5 },
  green: { color: [0, 1, 0], cb: -0.3854, cr: -0.4542 },
  blue: { color: [0, 0, 1], cb: 0.5, cr: -0.0458 },
  cyan: { color: [0, 1, 1], cb: 0.1146, cr: -0.5 },
  magenta: { color: [1, 0, 1], cb: 0.3854, cr: 0.4542 },
  yellow: { color: [1, 1, 0], cb: -0.5, cr: 0.0458 },
};

describe('a vectorscope', () => {
  it('has the colors of color bars where the standard says, full and at 75%', () => {
    for (const [name, { color, cb, cr }] of Object.entries(BARS))
      for (const share of [1, 0.75]) {
        const level = Math.round(255 * share);
        const rgb = color.map((each) => each * level) as unknown as Rgb;
        const { x, y } = chromaOf(...rgb);
        expect(x, name).toBeCloseTo(cb * (level / 255), 3);
        expect(y, name).toBeCloseTo(cr * (level / 255), 3);
        // Counted, it lies on the cell its marker is drawn on.
        const [[cx, cy], ...more] = cells(counted([rgb], 'vectorscope'));
        expect(more).toEqual([]);
        const at = onVectorscope(...rgb);
        expect(Math.abs(cx + 0.5 - at.x * 256), name).toBeLessThanOrEqual(1);
        expect(Math.abs(cy + 0.5 - at.y * 256), name).toBeLessThanOrEqual(1);
      }
  });

  it('has every gray in the middle, and twice as near what is weak twice as far out', () => {
    const grays = Array.from({ length: 11 }, (_, i): Rgb => {
      const level = Math.round(i * 25.5);
      return [level, level, level];
    });
    for (const [x, y] of cells(counted(grays, 'vectorscope'))) {
      expect(Math.abs(x + 0.5 - 128)).toBeLessThanOrEqual(1);
      expect(Math.abs(y + 0.5 - 128)).toBeLessThanOrEqual(1);
    }
    const weak: Rgb = [150, 120, 110];
    const [[x]] = cells(counted([weak], 'vectorscope'));
    const [[far]] = cells(counted([weak], 'vectorscope', true));
    expect(Math.abs(far - 128 - 2 * (x - 128))).toBeLessThanOrEqual(2);
    // A full color is past its edge then.
    expect(cells(counted([[255, 0, 0]], 'vectorscope', true))).toEqual([]);
  });

  it('knows how far from skin a color lies, light skin and dark', () => {
    for (const skin of [
      [241, 201, 178],
      [198, 142, 110],
      [120, 78, 56],
      [70, 45, 33],
    ] as Rgb[])
      expect(Math.abs(fromSkin(...skin) ?? 90)).toBeLessThan(9);
    expect(fromSkin(230, 170, 190)).toBeLessThan(-9);
    expect(fromSkin(200, 190, 120)).toBeGreaterThan(9);
    expect(fromSkin(128, 128, 128)).toBeNull();
  });
});

describe('a waveform and a parade', () => {
  it('have a staircase as steps, each over its own columns', () => {
    const levels = [0, 64, 128, 192, 255];
    const scope = counted(
      levels.map((level): Rgb => [level, level, level]),
      'waveform',
    );
    for (const [x, y] of cells(scope)) {
      const step = Math.floor((x / scope.width) * levels.length);
      expect(255 - y).toBe(levels[step]);
    }
  });

  it('has red, green and blue side by side', () => {
    const scope = counted([[200, 100, 50]], 'parade');
    const rows = [0, 1, 2].map(
      (part) =>
        new Set(
          cells(scope)
            .filter(([x]) => Math.floor((x / scope.width) * 3) === part)
            .map(([, y]) => 255 - y),
        ),
    );
    expect(rows).toEqual([new Set([200]), new Set([100]), new Set([50])]);
  });
});

describe('what is counted', () => {
  it('is what shows, and only within a mask of any size', () => {
    const { data, width, height } = bars([
      [255, 0, 0],
      [0, 0, 255],
    ]);
    data[3] = 0;
    const ask = { kind: 'vectorscope' } as const;
    const size = { width, height };
    expect(countScope(data, size, ask).shown).toBe(width * height - 1);
    const right = { width: 2, height: 1, data: new Uint8Array([0, 255]) };
    const some = countScope(data, size, ask, right);
    expect(some.shown).toBe((width * height) / 2);
    expect(cells(some)).toHaveLength(1);
  });

  it('shows where there is any, brighter where there is more', () => {
    const scope = counted(
      [
        [200, 80, 60],
        [200, 80, 60],
        [200, 80, 60],
        [60, 90, 200],
      ],
      'vectorscope',
    );
    const picture = scopePicture(scope, { kind: 'vectorscope' });
    const [a, b] = cells(scope).map(([x, y]) =>
      picture.slice((y * 256 + x) * 4, (y * 256 + x) * 4 + 4),
    );
    const [reddish, bluish] = a[0] > a[2] ? [a, b] : [b, a];
    expect(reddish[0]).toBeGreaterThan(reddish[2]);
    expect(bluish[2]).toBeGreaterThan(bluish[0]);
    expect(reddish[3]).toBeGreaterThanOrEqual(bluish[3]);
    expect(picture[3]).toBe(0);
  });
});
