import { describe, expect, it } from 'vitest';

import {
  pinnedPoint,
  pinsOf,
  puppetField,
  puppetSource,
} from '../../src/filters/puppet';
import { readCells } from '../../src/warp/field';

const stroke = (points: number[]) => ({ erase: false, size: 1, points });

describe('puppet warp', () => {
  it('keeps pins as strokes: from and to, or one point that holds', () => {
    expect(pinsOf([stroke([0.1, 0.2, 0.3, 0.4]), stroke([0.5, 0.5])])).toEqual([
      { from: [0.1, 0.2], to: [0.3, 0.4] },
      { from: [0.5, 0.5], to: [0.5, 0.5] },
    ]);
  });

  it('takes each pin back to where it was, and the rest with it', () => {
    const p: [number, number][] = [
      [0, 0],
      [0, 1],
    ];
    const q: [number, number][] = [
      [0, 0],
      [1, 0],
    ];
    // Turned a quarter: the middle of the bar goes the same way.
    for (const mode of ['rigid', 'normal', 'distort'] as const) {
      const [x, y] = pinnedPoint([0, 1], p, q, mode);
      expect(x).toBeCloseTo(1, 6);
      expect(y).toBeCloseTo(0, 6);
    }
    const [x, y] = pinnedPoint([0, 0.5], p, q, 'rigid');
    expect(x).toBeCloseTo(0.5, 6);
    expect(y).toBeCloseTo(0, 6);
  });

  it('scales with normal, keeps size with rigid', () => {
    const p: [number, number][] = [
      [0, 0],
      [2, 0],
    ];
    const q: [number, number][] = [
      [0, 0],
      [1, 0],
    ];
    expect(pinnedPoint([1, 1], p, q, 'normal')[1]).toBeCloseTo(0.5, 6);
    expect(pinnedPoint([1, 1], p, q, 'rigid')[1]).toBeCloseTo(1, 6);
  });

  it('shears with distort', () => {
    const p: [number, number][] = [
      [0, 0],
      [1, 0],
      [0.5, 1],
    ];
    const q: [number, number][] = [
      [0, 0],
      [1, 0],
      [0, 1],
    ];
    const [x, y] = pinnedPoint([0.25, 0.5], p, q, 'distort');
    expect(x).toBeCloseTo(0, 6);
    expect(y).toBeCloseTo(0.5, 6);
  });

  it('makes a field that reads from where the moved pin was', () => {
    expect(
      puppetField(pinsOf([stroke([0.5, 0.5])]), 200, 100, 'rigid'),
    ).toBeNull();
    const field = puppetField(
      pinsOf([
        stroke([0.5, 0.5, 0.6, 0.5]),
        stroke([0, 0]),
        stroke([1, 0]),
        stroke([0, 1]),
        stroke([1, 1]),
      ]),
      200,
      100,
      'normal',
    );
    if (!field) throw new Error('no field');
    const at = (x: number, y: number) =>
      Math.floor(y * field.height) * field.width + Math.floor(x * field.width);
    // At the pin's new place it reads 0.1 of the width back.
    expect(field.dx[at(0.6, 0.5)]).toBeCloseTo(-0.1 * field.width, 0);
    expect(Math.abs(field.dx[at(0.01, 0.01)])).toBeLessThan(2);
  });

  it('stays where its pins are, worked out every few cells or at each', () => {
    const [w, h] = [6000, 4000];
    const pins = pinsOf([
      stroke([0.2, 0.5]),
      stroke([0.5, 0.5]),
      stroke([0.5, 0.2, 0.62, 0.25]),
      stroke([0.8, 0.8]),
    ]);
    for (const mode of ['rigid', 'normal', 'distort'] as const) {
      for (const reach of [0.5, 1, 2]) {
        const [few, each] = [true, false].map((sharp) =>
          puppetField(pins, w, h, mode, { reach, sharp }),
        );
        if (!few || !each) throw new Error('nothing moved');
        const read = (field: typeof few, x: number, y: number) =>
          [field.dx, field.dy].map(
            (plane) =>
              (readCells(
                plane,
                field.width,
                field.height,
                x * field.width,
                y * field.height,
              ) *
                w) /
              field.width,
          );
        for (const { from, to } of pins) {
          const [dx, dy] = read(few, ...to);
          expect(
            Math.hypot((from[0] - to[0]) * w - dx, (from[1] - to[1]) * h - dy),
          ).toBeLessThan(0.5);
        }
        let most = 0;
        for (let i = 0; i < 400; i++) {
          const at = [((i * 37) % 100) / 100, ((i * 61) % 97) / 97] as const;
          const [a, b] = [read(few, ...at), read(each, ...at)];
          most = Math.max(most, Math.hypot(a[0] - b[0], a[1] - b[1]));
        }
        expect(most).toBeLessThan(0.5);
      }
    }
  });

  it('turns what is round a turned pin, whatever its own place does', () => {
    const [w, h] = [1000, 1000];
    // A quarter turn, clockwise: what was right of it is under it.
    const turned = pinsOf([
      stroke([0.5, 0.5, 0.5, 0.5, 0.53, 0.5, 0.5, 0.53]),
      stroke([0.05, 0.05]),
      stroke([0.95, 0.95]),
    ]);
    const field = puppetField(turned, w, h, 'rigid', { sharp: true });
    if (!field) throw new Error('nothing turned');
    const read = (x: number, y: number) =>
      [field.dx, field.dy].map((plane) =>
        readCells(
          plane,
          field.width,
          field.height,
          x * field.width,
          y * field.height,
        ),
      );
    const cells = field.width;
    const [dx, dy] = read(0.5, 0.52);
    expect(0.5 + dx / cells).toBeCloseTo(0.52, 2);
    expect(0.52 + dy / cells).toBeCloseTo(0.5, 2);
    expect(Math.hypot(...read(0.05, 0.05))).toBeLessThan(0.1);
  });

  it('turns all that is nearer than the place beside it, the same to every side', () => {
    // A quarter turn on a picture wider than it is high, a tenth of its height round.
    const size = { width: 1500, height: 1000 };
    const r = 0.1;
    const pins = [
      stroke([0.5, 0.5, 0.5, 0.5, 0.5 + r / 1.5, 0.5, 0.5, 0.5 + r]),
      stroke([0.05, 0.05]),
      stroke([0.95, 0.95]),
    ];
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const [x, y] = [0.7 * r * Math.cos(a), 0.7 * r * Math.sin(a)];
      const from = puppetSource(
        pins,
        size,
        { mode: 'rigid', reach: 1 },
        { x: 0.5 + x / 1.5, y: 0.5 + y },
      );
      // What is there was a quarter turn back.
      expect(Math.abs((from.x - 0.5) * 1.5 - y)).toBeLessThan(0.02);
      expect(Math.abs(from.y - 0.5 + x)).toBeLessThan(0.02);
    }
  });

  it('tells which place shows where, so a pin put there now changes next to nothing', () => {
    const pins = [
      stroke([0.2, 0.5]),
      stroke([0.5, 0.5, 0.6, 0.4]),
      stroke([0.8, 0.5]),
    ];
    const size = { width: 600, height: 400 };
    const how = { mode: 'rigid', reach: 1 } as const;
    const at = { x: 0.55, y: 0.45 };
    const from = puppetSource(pins, size, how, at);
    expect(Math.hypot(from.x - at.x, from.y - at.y)).toBeGreaterThan(0.05);
    const more = [...pins, stroke([from.x, from.y, at.x, at.y])];
    const near = { x: 0.35, y: 0.52 };
    const [a, b] = [pins, more].map((all) =>
      puppetSource(all, size, how, near),
    );
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.04);
    // What was moved shows where its pin is.
    const there = puppetSource(pins, size, how, { x: 0.6, y: 0.4 });
    expect(there.x).toBeCloseTo(0.5, 3);
    expect(there.y).toBeCloseTo(0.5, 3);
  });
});
