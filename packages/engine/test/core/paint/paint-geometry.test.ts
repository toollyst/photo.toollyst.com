import { describe, expect, it } from 'vitest';

import {
  colorAt,
  dashPattern,
  fillOf,
  gradientLine,
  gradientStops,
  normalizeStops,
  paintStops,
  stopsAsEnds,
} from '../../../src/core/paint/paint-geometry';
import { getLayerSpec } from '../../../src/layers';
import { normalizeValue, prop } from '../../../src/schema';

const FILL = {
  fillStyle: 'solid',
  fill: '#ff0000',
  fillEnd: '#0000ff',
  fillAngle: 0,
};

describe('paint geometry', () => {
  it('runs a gradient far enough to reach the corners', () => {
    const across = gradientLine(100, 50, 0);
    expect(across.x1).toBeCloseTo(-50);
    expect(across.x2).toBeCloseTo(50);
    expect(across.y1).toBeCloseTo(0);
    const down = gradientLine(100, 50, 90);
    expect(down.y1).toBeCloseTo(-25);
    expect(down.y2).toBeCloseTo(25);
    // Corner to corner on the diagonal: the line's length is the projection of the box.
    const slant = gradientLine(100, 100, 45);
    expect(Math.hypot(slant.x2, slant.y2)).toBeCloseTo(50 * Math.SQRT2);
  });

  it('fills by the props', () => {
    expect(fillOf(FILL, 10, 10)).toEqual({ type: 'color', color: '#ff0000' });
    expect(fillOf({ ...FILL, fill: 'transparent' }, 10, 10)).toEqual({
      type: 'none',
    });
    expect(fillOf({ ...FILL, fillStyle: 'gradient' }, 10, 10)).toMatchObject({
      type: 'linear',
      stops: [
        { at: 0, color: '#ff0000' },
        { at: 1, color: '#0000ff' },
      ],
      x1: -5,
      x2: 5,
    });
    // Radial: from the middle out to the box's sides.
    expect(fillOf({ ...FILL, fillStyle: 'radial' }, 10, 4)).toEqual({
      type: 'radial',
      stops: [
        { at: 0, color: '#ff0000' },
        { at: 1, color: '#0000ff' },
      ],
      rx: 5,
      ry: 2,
    });
    // Moved, larger, its focal point kept inside the edge.
    expect(
      fillOf(
        {
          ...FILL,
          fillStyle: 'radial',
          fillCenterX: 0,
          fillRadius: 200,
          fillFocusX: 99,
          fillFocusY: 99,
        },
        10,
        4,
      ),
    ).toMatchObject({
      rx: 10,
      ry: 4,
      cx: -5,
      cy: 0,
      fx: expect.closeTo(0.7, 2),
      fy: expect.closeTo(0.7, 2),
    });
    // A pattern: its size a share of the picture's shorter side, from the box's corner.
    expect(
      fillOf(
        {
          ...FILL,
          fillStyle: 'pattern',
          fillPattern: 'stripes',
          fillPatternSize: 10,
          fillPatternAngle: 45,
        },
        10,
        4,
        200,
      ),
    ).toEqual({
      type: 'pattern',
      name: 'stripes',
      color: '#ff0000',
      background: 'transparent',
      side: 20,
      angle: 45,
      x: -5,
      y: -2,
    });
    // An unknown pattern falls back to dots.
    expect(
      fillOf({ ...FILL, fillStyle: 'pattern', fillPattern: 'nope' }, 10, 10),
    ).toMatchObject({ name: 'dots' });
  });

  it('puts a shape or path with a pattern fill into a vector file as a picture', () => {
    for (const kind of ['shape', 'path']) {
      const spec = getLayerSpec(kind);
      const defaults = Object.fromEntries(
        Object.entries(spec?.props ?? {}).map(([key, schema]) => [
          key,
          schema.default,
        ]),
      );
      expect(spec?.vector?.can?.(defaults)).toBe(true);
      expect(spec?.vector?.can?.({ ...defaults, fillStyle: 'pattern' })).toBe(
        false,
      );
    }
  });

  it('keeps stops valid, in place and in their order', () => {
    expect(normalizeStops('nope')).toEqual([]);
    expect(
      normalizeStops([
        { at: 70, color: '#00FF00' },
        { at: -5, color: '#ff0000' },
        { at: 140.04, color: 'transparent' },
        { at: 30, color: 'red' },
        { at: Number.NaN, color: '#000000' },
        null,
      ]),
    ).toEqual([
      { at: 70, color: '#00ff00' },
      { at: 0, color: '#ff0000' },
      { at: 100, color: 'transparent' },
    ]);
    // Every stop is kept: Photoshop and Illustrator have no small limit.
    const many = Array.from({ length: 300 }, (_, i) => ({
      at: i / 3,
      color: '#ffffff',
    }));
    expect(normalizeStops(many)).toHaveLength(300);
    // The prop: none is the default, a two-color gradient.
    const spec = prop.stops({ label: 'Stops', default: [] });
    expect(normalizeValue(spec, undefined)).toEqual([]);
    expect(normalizeValue(spec, [{ at: 50, color: '#ABCDEF' }])).toEqual([
      { at: 50, color: '#abcdef' },
    ]);
    for (const kind of ['shape', 'path']) {
      expect(getLayerSpec(kind)?.props.fillStops?.default).toEqual([]);
    }
  });

  it('runs a gradient through its stops, sorted, between its ends', () => {
    expect(
      gradientStops(
        '#ff0000',
        [
          { at: 75, color: '#0000ff' },
          { at: 25, color: '#00ff00' },
          { at: 25, color: '#ffff00' },
        ],
        '#000000',
      ),
    ).toEqual([
      { at: 0, color: '#ff0000' },
      // One place: the color changes there at once, in the list's order.
      { at: 0.25, color: '#00ff00' },
      { at: 0.25, color: '#ffff00' },
      { at: 0.75, color: '#0000ff' },
      { at: 1, color: '#000000' },
    ]);
    const three = fillOf(
      {
        ...FILL,
        fillStyle: 'radial',
        fillStops: [{ at: 50, color: '#00ff00' }],
      },
      10,
      10,
    );
    expect(three.type === 'radial' && three.stops).toHaveLength(3);
  });

  it('finds a gradient’s color along it', () => {
    const stops = gradientStops(
      '#000000',
      [{ at: 50, color: 'transparent' }],
      '#ffffff',
    );
    expect(colorAt(stops, 0)).toBe('#000000');
    expect(colorAt(stops, 1)).toBe('#ffffff');
    // Next to a see-through stop: the color that shows.
    expect(colorAt(stops, 0.25)).toBe('#000000');
    expect(colorAt(stops, 0.75)).toBe('#ffffff');
    expect(colorAt(gradientStops('#000000', [], '#ffffff'), 0.5)).toBe(
      '#808080',
    );
  });

  it('reads a file’s stops as a start, an end and the stops between', () => {
    expect(
      stopsAsEnds([
        { at: 0, color: '#111111' },
        { at: 0, color: '#222222' },
        { at: 0.5, color: '#333333' },
        { at: 1, color: '#444444' },
        { at: 1, color: '#555555' },
      ]),
    ).toEqual({
      from: '#222222',
      to: '#444444',
      stops: [{ at: 50, color: '#333333' }],
    });
    // Inside 0–1: the outer colors run to the ends.
    expect(
      stopsAsEnds([
        { at: 0.2, color: '#111111' },
        { at: 0.8, color: '#222222' },
      ]),
    ).toEqual({
      from: '#111111',
      to: '#222222',
      stops: [
        { at: 20, color: '#111111' },
        { at: 80, color: '#222222' },
      ],
    });
  });

  it('gives a see-through stop the colors next to it, for SVG and PDF', () => {
    expect(
      paintStops([
        { at: 0, color: 'transparent' },
        { at: 0.5, color: '#ff0000' },
        { at: 0.7, color: 'transparent' },
        { at: 1, color: '#0000ff' },
      ]),
    ).toEqual([
      { at: 0, color: '#ff0000', alpha: 0 },
      { at: 0.5, color: '#ff0000', alpha: 1 },
      { at: 0.7, color: '#ff0000', alpha: 0 },
      { at: 0.7, color: '#0000ff', alpha: 0 },
      { at: 1, color: '#0000ff', alpha: 1 },
    ]);
    expect(
      paintStops([
        { at: 0, color: 'transparent' },
        { at: 1, color: 'transparent' },
      ]),
    ).toEqual([
      { at: 0, color: '#000000', alpha: 0 },
      { at: 1, color: '#000000', alpha: 0 },
    ]);
  });

  it('dashes and dots lines by their width', () => {
    expect(dashPattern('solid', 2)).toEqual({ dashes: null, round: false });
    expect(dashPattern('dashed', 2)).toEqual({ dashes: [6, 4], round: false });
    expect(dashPattern('dotted', 2)).toEqual({
      dashes: [0.001, 4],
      round: true,
    });
  });
});
