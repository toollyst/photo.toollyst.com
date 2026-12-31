import { beforeAll, describe, expect, it, vi } from 'vitest';

import { loadLand, type Shore, shoresOf } from '../src/features/map/lib/land';
import { namedIn } from '../src/features/map/lib/streets';

vi.mock('@photo/editor', () => ({ cdnConfig: {} }));

/** What a path was drawn with. */
class DrawnPath {
  points: [number, number][] = [];
  closed = 0;
  moveTo(x: number, y: number) {
    this.points.push([x, y]);
  }
  lineTo(x: number, y: number) {
    this.points.push([x, y]);
  }
  closePath() {
    this.closed += 1;
  }
}

beforeAll(() => {
  vi.stubGlobal('Path2D', DrawnPath);
});

/** Lands of rings given in degrees, as TopoJSON packs them: each a step from the one before. */
function topologyOf(lands: [number, number][][][]) {
  const arcs: number[][][] = [];
  const geometry = lands.map((rings) =>
    rings.map((ring) => {
      let last = [0, 0];
      arcs.push(
        ring.map(([x, y]) => {
          const step = [x - last[0], y - last[1]];
          last = [x, y];
          return step;
        }),
      );
      return [arcs.length - 1];
    }),
  );
  return {
    transform: {
      scale: [1, 1] as [number, number],
      translate: [0, 0] as [number, number],
    },
    arcs,
    objects: { land: { geometries: [{ arcs: geometry as never }] } },
  };
}

const drawn = (shore: Shore) => shore.drawn[0] as unknown as DrawnPath;

describe('the land', () => {
  it('has a sea in it left out by the same drawing', () => {
    const [land] = shoresOf(
      topologyOf([
        [
          [
            [0, 0],
            [40, 0],
            [40, 40],
            [0, 40],
            [0, 0],
          ],
          [
            [10, 10],
            [10, 20],
            [20, 20],
            [10, 10],
          ],
        ],
      ]),
    );
    expect(drawn(land).closed).toBe(2);
    expect(land.west).toBeCloseTo(0.5);
    expect(land.east).toBeCloseTo(0.5 + 40 / 360);
  });

  it('goes on over the date line, and round the pole', () => {
    const [east, south] = shoresOf(
      topologyOf([
        [
          [
            [170, 60],
            [179, 61],
            [-175, 62],
            [-172, 66],
            [170, 70],
            [170, 60],
          ],
        ],
        [
          [
            [-180, -70],
            [-90, -72],
            [0, -70],
            [90, -68],
            [180, -70],
          ],
        ],
      ]),
    );
    // As wide as it is, not all the way back round the world.
    expect(east.east - east.west).toBeCloseTo(18 / 360, 6);
    expect(drawn(south).points.slice(-2)).toEqual([
      [1, 1],
      [0, 1],
    ]);
  });

  it('is the world’s, with the Caspian Sea not land', async () => {
    const shores = await loadLand();
    expect(shores.length).toBeGreaterThan(1000);
    expect(Math.min(...shores.map(({ west }) => west))).toBeGreaterThanOrEqual(
      0,
    );
    expect(Math.max(...shores.map(({ east }) => east))).toBeLessThan(1.5);
    // The rougher it is drawn the fewer the points.
    const [fine, , rough] = shores
      .map((shore) =>
        shore.drawn.map((path) => (path as unknown as DrawnPath).points.length),
      )
      .reduce((sum, each) => sum.map((count, i) => count + each[i]));
    expect(rough).toBeLessThan(fine * 0.8);
    const seas = shores.reduce((sum, shore) => sum + drawn(shore).closed, 0);
    expect(seas).toBeGreaterThan(shores.length);
  });
});

describe('the streets', () => {
  it('are named in the reader’s language, roads by their numbers', () => {
    const style = {
      layers: [
        { type: 'fill' },
        { type: 'symbol', layout: { 'text-field': '{name:latin}', a: 1 } },
        { type: 'symbol', layout: { 'text-field': ['get', 'ref'] } },
      ],
    };
    expect(namedIn(style, 'ko').layers).toEqual([
      { type: 'fill' },
      {
        type: 'symbol',
        layout: {
          'text-field': ['coalesce', ['get', 'name:ko'], ['get', 'name']],
          a: 1,
        },
      },
      { type: 'symbol', layout: { 'text-field': ['get', 'ref'] } },
    ]);
  });
});
