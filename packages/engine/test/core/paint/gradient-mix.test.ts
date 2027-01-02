import { describe, expect, it } from 'vitest';
import type { Between } from '../../../src/core/paint/gradient-mix';
import {
  colorAt,
  fillOf,
  gradientStops,
  lineToEdge,
} from '../../../src/core/paint/paint-geometry';
import {
  gradientPlane,
  planeAt,
} from '../../../src/core/paint/vector-gradient';
import { IDENTITY_AFFINE } from '../../../src/core/place/affine';
import { getLayerSpec } from '../../../src/layers';
import { normalizeValue } from '../../../src/schema';

const at = (
  between: Between,
  place: number,
  from = '#000000',
  to = '#ffffff',
  stops: { at: number; color: string }[] = [],
) => colorAt(gradientStops(from, stops, to, between), place);

describe('how a gradient goes from one color to the next', () => {
  it('eases by half a smoothstep, straight through the middle', () => {
    expect(at('plain', 0.25)).toBe('#404040');
    expect(at('eased', 0.25)).toBe('#343434');
    expect(at('eased', 0.5)).toBe('#808080');
    expect(at('eased', 0.75)).toBe('#cbcbcb');
  });

  it('mixes by light as light adds up', () => {
    // Half the light of white is level 188.
    expect(at('light', 0.5)).toBe('#bcbcbc');
    expect(at('light-eased', 0.5)).toBe('#bcbcbc');
    expect(at('even', 0.5)).toBe('#636363');
  });

  it('runs smoothly through every color: each at its place, no corner there', () => {
    const middle = [{ at: 50, color: '#808080' }];
    expect(at('smooth', 0, '#000000', '#ffffff', middle)).toBe('#000000');
    expect(at('smooth', 0.5, '#000000', '#ffffff', middle)).toBe('#808080');
    expect(at('smooth', 1, '#000000', '#ffffff', middle)).toBe('#ffffff');
    const level = (place: number) =>
      Number.parseInt(
        at('smooth', place, '#000000', '#ffffff', middle).slice(1, 3),
        16,
      );
    const before = level(0.5) - level(0.45);
    const after = level(0.55) - level(0.5);
    expect(Math.abs(before - after)).toBeLessThanOrEqual(2);
  });

  it('mixes how much shows too, and a clear end takes its neighbour’s color', () => {
    expect(at('plain', 0.5, '#ff0000', '#ff000000')).toBe('#ff000080');
    expect(at('eased', 0.25, '#ff0000', 'transparent')).toBe('#ff0000cb');
  });

  it('is kept by a shape’s and a path’s fill, seen through in part', () => {
    for (const kind of ['shape', 'path']) {
      const spec = getLayerSpec(kind)?.props.fill;
      if (!spec) throw new Error('No fill.');
      expect(normalizeValue(spec, '#ff000080')).toBe('#ff000080');
      expect(normalizeValue(spec, '#ff00008')).toBe(spec.default);
    }
    // A color that is whole or none has no part.
    const text = getLayerSpec('text')?.props.background;
    if (!text) throw new Error('No background.');
    expect(normalizeValue(text, '#ff000080')).toBe(text.default);
  });
});

describe('the gradients Photoshop has besides linear and radial', () => {
  const fill = (fillStyle: string, more = {}) =>
    fillOf(
      {
        fillStyle,
        fill: '#000000',
        fillEnd: '#ffffff',
        fillAngle: 0,
        ...more,
      },
      200,
      100,
    );
  const place = (made: ReturnType<typeof fill>, x: number, y: number) => {
    if (made.type !== 'angle' && made.type !== 'diamond')
      throw new Error(made.type);
    const plane = gradientPlane(made, IDENTITY_AFFINE);
    if (!plane) throw new Error('No plane.');
    return planeAt(plane, x, y);
  };

  it('reflects from the middle both ways', () => {
    const made = fill('reflected');
    if (made.type !== 'linear') throw new Error(made.type);
    expect(made).toMatchObject({ x1: -100, x2: 100 });
    for (const [where, color] of [
      [0, '#ffffff'],
      [0.25, '#808080'],
      [0.5, '#000000'],
      [0.75, '#808080'],
      [1, '#ffffff'],
    ] as const) {
      expect(colorAt(made.stops, where)).toBe(color);
    }
  });

  it('turns round the middle from its angle', () => {
    const made = fill('angle');
    expect(place(made, 50, 0.0001)).toBeCloseTo(0, 4);
    const down = place(made, 0, 50) ?? 0;
    const up = place(made, 0, -50) ?? 0;
    expect(down + up).toBeCloseTo(1, 6);
    expect(Math.min(down, up)).toBeCloseTo(0.25, 6);
    expect(place(made, -50, 0)).toBeCloseTo(0.5, 6);
  });

  it('spreads in squares', () => {
    const made = fill('diamond');
    expect(place(made, 0, 0)).toBeCloseTo(0);
    // As far along as beside: the corners of a diamond are on its axes.
    expect(place(made, 100, 0)).toBeCloseTo(1);
    expect(place(made, 50, 50)).toBeCloseTo(1);
    expect(place(made, 0, 100)).toBeCloseTo(1);
  });

  it('draws a round radial as a circle in a long box', () => {
    expect(fill('radial', { fillRound: true })).toMatchObject({
      type: 'radial',
      rx: 100,
      ry: 100,
    });
    expect(fill('radial')).toMatchObject({ rx: 100, ry: 50 });
  });

  it('knows where a line from the middle leaves the box', () => {
    expect(lineToEdge(200, 100, 0)).toBe(100);
    expect(lineToEdge(200, 100, Math.PI / 2)).toBeCloseTo(50);
    expect(lineToEdge(200, 100, Math.PI / 4)).toBeCloseTo(50 * Math.SQRT2);
  });
});
