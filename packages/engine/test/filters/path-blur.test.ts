import { describe, expect, it } from 'vitest';

import { flowField, pathBlur } from '../../src/filters/path-blur';

const W = 40;
const H = 40;

/** One white pixel's column at x = 20 on black, as planes. */
function dotPlanes(px: number, py: number) {
  const data = new Float32Array(W * H * 4);
  for (let q = 0; q < W * H; q++) data[q * 4 + 3] = 255;
  data.set([255, 255, 255, 255], (py * W + px) * 4);
  return { width: W, height: H, data };
}
const lit = (planes: { data: Float32Array }, x: number, y: number) =>
  planes.data[(y * W + x) * 4];

const across = [
  {
    closed: false,
    points: [
      { x: 0.1, y: 0.5 },
      { x: 0.9, y: 0.5 },
    ],
  },
];
const down = [
  {
    closed: false,
    points: [
      { x: 0.5, y: 0.1 },
      { x: 0.5, y: 0.9 },
    ],
  },
];

describe('Path Blur', () => {
  it('flows the way of the nearest line', () => {
    const flow = flowField(W, H, across);
    expect(flow.dx[0]).toBeCloseTo(1, 5);
    expect(flow.dy[0]).toBeCloseTo(0, 5);
    // Two lines: near each, its way.
    const both = flowField(W, H, [
      ...across.map((s) => ({
        ...s,
        points: s.points.map((p) => ({ ...p, y: 0 })),
      })),
      ...down.map((s) => ({
        ...s,
        points: s.points.map((p) => ({ ...p, x: 1 })),
      })),
    ]);
    const at = (x: number, y: number) =>
      Math.round(y / 8) * both.columns + Math.round(x / 8);
    expect(Math.abs(both.dx[at(8, 0)])).toBeGreaterThan(0.9);
    expect(Math.abs(both.dy[at(40, 32)])).toBeGreaterThan(0.9);
  });

  it('smears along the path and not across it', () => {
    const along = pathBlur(dotPlanes(20, 20), across, 8, true);
    expect(lit(along, 23, 20)).toBeGreaterThan(5);
    expect(lit(along, 17, 20)).toBeGreaterThan(5);
    expect(lit(along, 20, 23)).toBe(0);
    const turned = pathBlur(dotPlanes(20, 20), down, 8, true);
    expect(lit(turned, 20, 23)).toBeGreaterThan(5);
    expect(lit(turned, 23, 20)).toBe(0);
  });

  it('leaves a trail behind only, unless centered', () => {
    // Moving right: the dot's light trails to its right (read from behind).
    const trail = pathBlur(dotPlanes(20, 20), across, 8, false);
    expect(lit(trail, 24, 20)).toBeGreaterThan(5);
    expect(lit(trail, 16, 20)).toBe(0);
    expect(pathBlur(dotPlanes(20, 20), across, 0.5, true).data).toEqual(
      dotPlanes(20, 20).data,
    );
  });
});
