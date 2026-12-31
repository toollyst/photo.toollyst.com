import { describe, expect, it } from 'vitest';

import { bristleLines } from '../../../src/core/brush/bristle';
import {
  artMaps,
  calligraphicStroke,
  colorizeRgb,
  type Nib,
  patternTiles,
  scatterCopies,
} from '../../../src/core/path/path-brushes';
import type { PathData, PathXY } from '../../../src/core/path/vector-path';

/** How many times the pieces wind around `point` (nonzero: covered). */
function winding(pieces: PathData, { x, y }: PathXY): number {
  let sum = 0;
  for (const { points } of pieces) {
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length];
      const side = (b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y);
      if (a.y <= y) {
        if (b.y > y && side > 0) sum++;
      } else if (b.y <= y && side < 0) sum--;
    });
  }
  return sum;
}

const covers = (pieces: PathData, point: PathXY) =>
  winding(pieces, point) !== 0;

const line = (a: PathXY, b: PathXY): PathData => [
  { closed: false, points: [a, b] },
];

const ACROSS = line({ x: 0, y: 0 }, { x: 100, y: 0 });
const DOWN = line({ x: 0, y: 0 }, { x: 0, y: 100 });

const NIB: Nib = {
  size: 20,
  angle: 0,
  roundness: 0.2,
  angleVary: 0,
  roundnessVary: 0,
  sizeVary: 0,
  seed: 1,
};

describe('calligraphic brush', () => {
  it('is thin along the nib and wide across it', () => {
    // The nib lies across: running across it is its short side, 4 px.
    const across = calligraphicStroke(ACROSS, NIB);
    expect(covers(across, { x: 50, y: 1.5 })).toBe(true);
    expect(covers(across, { x: 50, y: 3 })).toBe(false);
    // Running down it is its long side, 20 px.
    const down = calligraphicStroke(DOWN, NIB);
    expect(covers(down, { x: 9, y: 50 })).toBe(true);
    expect(covers(down, { x: 11, y: 50 })).toBe(false);
  });

  it('turns with its angle, and a round nib is the same every way', () => {
    const upright = calligraphicStroke(ACROSS, { ...NIB, angle: 90 });
    expect(covers(upright, { x: 50, y: 9 })).toBe(true);
    const round = { ...NIB, roundness: 1 };
    for (const path of [ACROSS, DOWN]) {
      const drawn = calligraphicStroke(path, round);
      const [a, b] = path[0].points;
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const side = a.x === b.x ? { x: 9, y: 0 } : { x: 0, y: 9 };
      expect(
        covers(drawn, { x: middle.x + side.x, y: middle.y + side.y }),
      ).toBe(true);
    }
  });

  it('ends in the nib’s oval', () => {
    const drawn = calligraphicStroke(ACROSS, { ...NIB, roundness: 1 });
    expect(covers(drawn, { x: -8, y: 0 })).toBe(true);
    expect(covers(drawn, { x: -8, y: 8 })).toBe(false);
  });

  it('varies from its seed, the same each time', () => {
    const varied = { ...NIB, roundness: 1, sizeVary: 0.8 };
    const first = calligraphicStroke(ACROSS, varied);
    expect(calligraphicStroke(ACROSS, varied)).toEqual(first);
    expect(calligraphicStroke(ACROSS, { ...varied, seed: 2 })).not.toEqual(
      first,
    );
    expect(first).not.toEqual(
      calligraphicStroke(ACROSS, { ...NIB, roundness: 1 }),
    );
  });
});

const SCATTER = {
  size: 10,
  sizeVary: 0,
  spacing: 1,
  spacingVary: 0,
  scatter: 0,
  scatterVary: 0,
  rotation: 0,
  rotationVary: 0,
  toPath: false,
  seed: 1,
};

describe('scatter brush', () => {
  it('lays a copy every spacing along the line', () => {
    const copies = scatterCopies(ACROSS, SCATTER);
    expect(copies.map((copy) => Math.round(copy.x))).toEqual([
      0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100,
    ]);
    expect(copies.every((copy) => copy.scale === 1 && copy.y === 0)).toBe(true);
    expect(scatterCopies(ACROSS, { ...SCATTER, spacing: 2 })).toHaveLength(6);
  });

  it('scatters them off the line and turns them with it or the page', () => {
    const off = scatterCopies(ACROSS, { ...SCATTER, scatter: 1 });
    // Running right, below the line.
    expect(off[3].y).toBeCloseTo(10);
    const page = scatterCopies(DOWN, { ...SCATTER, rotation: 90 });
    expect(page[0].angle).toBeCloseTo(-Math.PI / 2);
    const path = scatterCopies(DOWN, { ...SCATTER, toPath: true });
    expect(path[0].angle).toBeCloseTo(Math.PI / 2);
  });

  it('varies each copy from the seed', () => {
    const varied = { ...SCATTER, sizeVary: 0.5, scatterVary: 1 };
    const copies = scatterCopies(ACROSS, varied);
    expect(new Set(copies.map((copy) => copy.scale)).size).toBeGreaterThan(1);
    expect(scatterCopies(ACROSS, varied)).toEqual(copies);
    expect(copies.every((copy) => copy.scale >= 0.5 && copy.scale <= 1.5)).toBe(
      true,
    );
  });
});

describe('art brush', () => {
  it('stretches the artwork along the whole line', () => {
    const [map] = artMaps(ACROSS, { width: 10, aspect: 4, fit: 'stretch' });
    expect(map(0, 0)).toEqual({ x: 0, y: 0 });
    expect(map(1, 0).x).toBeCloseTo(100);
    // Its bottom lands below the line, its top above.
    expect(map(0.5, 0.5).y).toBeCloseTo(5);
    expect(map(0.5, -0.5).y).toBeCloseTo(-5);
  });

  it('keeps its proportions, or its ends past the guides', () => {
    const [kept] = artMaps(ACROSS, {
      width: 10,
      aspect: 2,
      fit: 'proportional',
    });
    expect(kept(1, 0).x).toBeCloseTo(20);
    const [guided] = artMaps(ACROSS, {
      width: 10,
      aspect: 4,
      fit: 'guides',
      guides: [0.25, 0.75],
    });
    // A quarter of 40 px stays 10 px at each end; the middle stretches.
    expect(guided(0.25, 0).x).toBeCloseTo(10);
    expect(guided(0.75, 0).x).toBeCloseTo(90);
    expect(guided(0.5, 0).x).toBeCloseTo(50);
  });

  it('flips along and across, and bends around a corner', () => {
    const [flipped] = artMaps(ACROSS, {
      width: 10,
      aspect: 4,
      fit: 'stretch',
      flipAlong: true,
      flipAcross: true,
    });
    expect(flipped(0, 0.5).x).toBeCloseTo(100);
    expect(flipped(0, 0.5).y).toBeCloseTo(-5);
    const corner: PathData = [
      {
        closed: false,
        points: [
          { x: 0, y: 0 },
          { x: 50, y: 0 },
          { x: 50, y: 50 },
        ],
      },
    ];
    const [bent] = artMaps(corner, { width: 10, aspect: 4, fit: 'stretch' });
    // Past the corner it runs down: its bottom is to the left.
    expect(bent(0.75, 0.5).x).toBeCloseTo(45);
  });

  it('follows a width profile', () => {
    const [map] = artMaps(ACROSS, {
      width: 10,
      aspect: 4,
      fit: 'stretch',
      share: (t) => 1 - t,
    });
    expect(map(0, 0.5).y).toBeCloseTo(5);
    expect(map(1, 0.5).y).toBeCloseTo(0);
  });
});

describe('pattern brush', () => {
  const square: PathData = [
    {
      closed: true,
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
    },
  ];

  it('fills each side with side tiles, stretched to fit', () => {
    const tiles = patternTiles(ACROSS, {
      width: 10,
      aspects: { side: 3 },
      spacing: 0,
      fit: 'stretch',
    });
    // 100 / 30 is about 3: three tiles stretched to 33.3 px.
    expect(tiles).toHaveLength(3);
    expect(tiles[1].map(0, 0).x).toBeCloseTo(100 / 3);
    const spaced = patternTiles(ACROSS, {
      width: 10,
      aspects: { side: 3 },
      spacing: 0,
      fit: 'space',
    });
    expect(spaced).toHaveLength(3);
    expect(spaced[0].map(1, 0).x - spaced[0].map(0, 0).x).toBeCloseTo(30);
  });

  it('puts corner tiles on corners, the outer ones where it turns out', () => {
    const tiles = patternTiles(square, {
      width: 10,
      aspects: { side: 1, outer: 1, inner: 1 },
      spacing: 0,
      fit: 'stretch',
    });
    const corners = tiles.filter((tile) => tile.rigid);
    expect(corners).toHaveLength(4);
    // Clockwise on the page every turn goes the same way: all outer.
    expect(corners.every((tile) => tile.tile === 'outer')).toBe(true);
    expect(
      corners.map((tile) => {
        const { x, y } = tile.map(0.5, 0);
        return `${Math.round(x)},${Math.round(y)}`;
      }),
    ).toEqual(['0,0', '100,0', '100,100', '0,100']);
    // Square to the side coming in: just where the two bands cross.
    const topLeft = corners[1].map(0, -0.5);
    expect(topLeft.x).toBeCloseTo(95);
    expect(topLeft.y).toBeCloseTo(-5);
    // Each side stops half a width short of its corners: 90 px, 9 tiles.
    expect(tiles.filter((tile) => tile.tile === 'side')).toHaveLength(36);
    const reversed: PathData = [
      { ...square[0], points: [...square[0].points].reverse() },
    ];
    const inner = patternTiles(reversed, {
      width: 10,
      aspects: { side: 1, outer: 1, inner: 1 },
      spacing: 0,
      fit: 'stretch',
    });
    expect(
      inner.filter((tile) => tile.rigid).every((tile) => tile.tile === 'inner'),
    ).toBe(true);
  });

  describe('makes corners of the side tile where none is given', () => {
    const auto = (
      corner: 'auto-centered' | 'auto-between' | 'auto-sliced' | 'auto-overlap',
      fit: 'stretch' | 'space' = 'stretch',
    ) =>
      patternTiles(square, {
        width: 10,
        aspects: { side: 1 },
        spacing: 0,
        fit,
        auto: { outer: corner },
      });
    const at = (point: PathXY) =>
      `${Math.round(point.x)},${Math.round(point.y)}`;

    it('centered: one folded on each corner, its rows meeting on the bisector', () => {
      const tiles = auto('auto-centered');
      // Each side stops half a tile short of each corner: 90 px, 9 tiles.
      expect(tiles).toHaveLength(40);
      const folded = tiles.find((tile) => at(tile.map(0.5, 0)) === '0,0');
      if (!folded) throw new Error('no tile on the corner');
      // In along the left side, out along the top.
      expect(at(folded.map(0, 0))).toBe('0,5');
      expect(at(folded.map(1, 0))).toBe('5,0');
      // The outside row runs round the corner of the band; the inside one is
      // the bisector's point.
      expect(at(folded.map(0.5, -0.5))).toBe('-5,-5');
      expect(at(folded.map(0.2, 0.5))).toBe('5,5');
    });

    it('sliced: the tiles at a corner cut on its bisector, as a mitred frame', () => {
      const tiles = auto('auto-sliced');
      expect(tiles).toHaveLength(40);
      const first = tiles[0];
      expect(at(first.map(0, -0.5))).toBe('-5,-5');
      expect(at(first.map(0, 0.5))).toBe('5,5');
      expect(at(first.map(1, 0))).toBe('10,0');
    });

    it('overlap: past the corner by half the width; between: flush to it', () => {
      const over = auto('auto-overlap');
      // 110 px a side: 11 tiles.
      expect(over).toHaveLength(44);
      expect(at(over[0].map(0, 0))).toBe('-5,0');
      const flush = patternTiles(square, {
        width: 10,
        aspects: { side: 1 },
        spacing: 0.5,
        fit: 'space',
        auto: { outer: 'auto-between' },
      });
      // Seven tiles 10 long with room between, none at the corners.
      expect(at(flush[0].map(0, 0))).toBe('0,0');
      expect(at(flush[6].map(1, 0))).toBe('100,0');
      // No inner corner given: the outer one's setting is not used there.
      const reversed: PathData = [
        { ...square[0], points: [...square[0].points].reverse() },
      ];
      expect(
        patternTiles(reversed, {
          width: 10,
          aspects: { side: 1 },
          spacing: 0,
          fit: 'stretch',
          auto: { outer: 'auto-centered' },
        }),
      ).toHaveLength(40);
    });
  });

  it('starts and ends an open line with its own tiles', () => {
    const tiles = patternTiles(ACROSS, {
      width: 10,
      aspects: { side: 1, start: 2, end: 1 },
      spacing: 0,
      fit: 'stretch',
    });
    expect(tiles[0].tile).toBe('start');
    expect(tiles[0].map(1, 0).x).toBeCloseTo(20);
    expect(tiles[1].tile).toBe('end');
    expect(tiles[1].map(0, 0).x).toBeCloseTo(90);
    expect(tiles.filter((tile) => tile.tile === 'side')).toHaveLength(7);
  });
});

describe('bristle brush', () => {
  const brush = {
    width: 20,
    shape: 'round-point' as const,
    length: 1,
    density: 0.5,
    thickness: 0.5,
    paint: 0.75,
    stiffness: 0.5,
    seed: 3,
  };

  it('paints the same from the same seed, and as many bristles as dense', () => {
    const lines = bristleLines(ACROSS, brush);
    expect(bristleLines(ACROSS, brush)).toEqual(lines);
    expect(lines).toHaveLength(35);
    expect(bristleLines(ACROSS, { ...brush, density: 1 })).toHaveLength(64);
    expect(bristleLines(ACROSS, { ...brush, seed: 4 })).not.toEqual(lines);
  });

  it('paints the same at half the size: a preview matches', () => {
    const big = bristleLines(ACROSS, brush);
    const small = bristleLines(line({ x: 0, y: 0 }, { x: 50, y: 0 }), {
      ...brush,
      width: 10,
    });
    expect(small).toHaveLength(big.length);
    small.forEach((each, i) => {
      expect(each.points).toHaveLength(big[i].points.length);
      expect(each.width * 2).toBeCloseTo(big[i].width);
      each.points.forEach((point, k) => {
        expect(point.x * 2).toBeCloseTo(big[i].points[k].x, 6);
        expect(point.y * 2).toBeCloseTo(big[i].points[k].y, 6);
      });
    });
  });

  it('keeps within the brush and draws a point to its tip', () => {
    const lines = bristleLines(ACROSS, { ...brush, stiffness: 1 });
    for (const each of lines) {
      for (const point of each.points)
        expect(Math.abs(point.y)).toBeLessThan(10.5);
      const [first] = each.points;
      expect(Math.abs(first.y)).toBeLessThan(2);
    }
  });
});

describe('colorization', () => {
  const red: [number, number, number] = [255, 0, 0];
  it('tints: black is the stroke color, white stays white', () => {
    expect(colorizeRgb([0, 0, 0], 'tints', red, red)).toEqual(red);
    expect(colorizeRgb([255, 255, 255], 'tints', red, red)).toEqual([
      255, 255, 255,
    ]);
  });

  it('tints and shades: black stays black, the middle is the stroke', () => {
    expect(colorizeRgb([0, 0, 0], 'tints-shades', red, red)).toEqual([0, 0, 0]);
    const middle = colorizeRgb([128, 128, 128], 'tints-shades', red, red);
    expect(middle[0]).toBeGreaterThan(250);
    expect(middle[1]).toBeLessThan(5);
  });

  it('hue shift turns the key color to the stroke’s hue', () => {
    const blue: [number, number, number] = [0, 0, 255];
    expect(colorizeRgb(blue, 'hue-shift', red, blue)).toEqual(red);
    expect(colorizeRgb(blue, 'none', red, blue)).toEqual(blue);
  });
});
