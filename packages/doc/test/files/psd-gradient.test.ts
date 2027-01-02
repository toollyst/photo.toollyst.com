import { colorAt, gradientStops, lineToEdge } from '@photo/engine';
import { describe, expect, it } from 'vitest';
import type { Step } from '../../src/document';
import type { PsdGradient, PsdLayer } from '../../src/files/psd';
import {
  gradientFromPsd,
  gradientToPsd,
  layFromPsd,
  layToPsd,
} from '../../src/files/psd-gradient';
import { shapeToPsd, shapeValues } from '../../src/files/psd-shape';
import { drawnPatterns } from '../fixtures';

const black = { r: 0, g: 0, b: 0 };
const white = { r: 255, g: 255, b: 255 };

const solid = (more: Partial<PsdGradient> = {}): PsdGradient => ({
  type: 'solid',
  smoothness: 1,
  colorStops: [
    { color: black, location: 0, midpoint: 0.5 },
    { color: white, location: 1, midpoint: 0.5 },
  ],
  opacityStops: [
    { opacity: 1, location: 0, midpoint: 0.5 },
    { opacity: 1, location: 1, midpoint: 0.5 },
  ],
  ...more,
});

/** Its color at a place, as the engine paints it. */
const at = (
  { from, stops, to, between }: ReturnType<typeof gradientFromPsd>,
  place: number,
) => colorAt(gradientStops(from, stops, to, between), place);

describe('a Photoshop file’s gradient', () => {
  it('keeps each method and its smoothness as a way of mixing', () => {
    expect(gradientFromPsd(solid())).toEqual({
      from: '#000000',
      to: '#ffffff',
      stops: [],
      between: 'eased',
    });
    const ways = (
      [
        ['classic', 0],
        ['perceptual', 1],
        ['perceptual', 0],
        ['linear', 1],
        ['linear', 0],
        ['smooth', 1],
      ] as const
    ).map(
      ([method, smoothness]) =>
        gradientFromPsd(solid({ smoothness }), method).between,
    );
    expect(ways).toEqual([
      'plain',
      'even-eased',
      'even',
      'light-eased',
      'light',
      'smooth',
    ]);
  });

  it('leaves and reaches a color softly, as Photoshop’s own pictures have it', () => {
    // Half way from a straight line to a smoothstep: (t + t²(3 − 2t)) / 2.
    const eased = gradientFromPsd(solid());
    expect(at(eased, 0.25)).toBe('#343434');
    expect(at(eased, 0.5)).toBe('#808080');
    // Partly smooth: worked out, and mixed plainly.
    const partly = gradientFromPsd(solid({ smoothness: 0.5 }));
    expect(partly.between).toBe('plain');
    expect(at(partly, 0.25)).toBe('#3a3a3a');
  });

  it('puts how much shows with the colors, in one list', () => {
    const fading = solid({
      opacityStops: [
        { opacity: 1, location: 0, midpoint: 0.5 },
        { opacity: 0, location: 1, midpoint: 0.5 },
      ],
    });
    expect(gradientFromPsd(fading)).toMatchObject({
      from: '#000000',
      to: '#ffffff00',
      between: 'eased',
    });
    // One color all along takes the places of how much shows.
    const one = solid({
      colorStops: [
        { color: black, location: 0, midpoint: 0.5 },
        { color: black, location: 1, midpoint: 0.5 },
      ],
      opacityStops: [
        { opacity: 0, location: 0, midpoint: 0.5 },
        { opacity: 1, location: 0.3, midpoint: 0.5 },
        { opacity: 0, location: 1, midpoint: 0.5 },
      ],
    });
    expect(gradientFromPsd(one)).toEqual({
      from: '#00000000',
      stops: [{ at: 30, color: '#000000' }],
      to: '#00000000',
      between: 'eased',
    });
    // Two lists that don't meet: both as they are along it.
    const apart = gradientFromPsd(
      solid({
        smoothness: 0,
        opacityStops: [
          { opacity: 1, location: 0, midpoint: 0.5 },
          { opacity: 0, location: 0.5, midpoint: 0.5 },
          { opacity: 1, location: 1, midpoint: 0.5 },
        ],
      }),
    );
    expect(at(apart, 0.25)).toBe('#40404080');
    expect(at(apart, 0.75)).toBe('#bfbfbf80');
  });

  it('is half way where its midpoint is', () => {
    const off = gradientFromPsd(
      solid({
        smoothness: 0,
        colorStops: [
          { color: black, location: 0, midpoint: 0.5 },
          { color: white, location: 1, midpoint: 0.25 },
        ],
      }),
    );
    expect(at(off, 0.25)).toBe('#808080');
    expect(at(off, 0.625)).toBe('#bfbfbf');
  });

  it('changes at once where two colors share a place', () => {
    const made = gradientFromPsd(
      solid({
        smoothness: 0.5,
        colorStops: [
          { color: black, location: 0, midpoint: 0.5 },
          { color: black, location: 0.5, midpoint: 0.5 },
          { color: white, location: 0.5, midpoint: 0.5 },
          { color: white, location: 1, midpoint: 0.5 },
        ],
      }),
    );
    expect(at(made, 0.49)).toBe('#000000');
    expect(at(made, 0.51)).toBe('#ffffff');
  });

  it('runs end to start when reversed', () => {
    expect(gradientFromPsd(solid(), 'classic', true)).toMatchObject({
      from: '#ffffff',
      to: '#000000',
    });
  });

  it('goes back as it came, every way of mixing', () => {
    for (const between of [
      'plain',
      'eased',
      'even',
      'even-eased',
      'light',
      'light-eased',
      'smooth',
    ] as const) {
      const ours = {
        from: '#102030',
        stops: [{ at: 40, color: '#ff000080' }],
        to: '#ffffff',
        between,
      };
      const { gradient, interpolationMethod } = gradientToPsd(
        gradientStops(ours.from, ours.stops, ours.to),
        between,
      );
      expect(gradientFromPsd(gradient, interpolationMethod)).toEqual(ours);
    }
  });
});

describe('where a Photoshop file lays a gradient', () => {
  const box = { x: 100, y: 200, width: 2000, height: 1000 };

  it('runs to where the box ends along its angle', () => {
    expect(lineToEdge(2000, 1000, 0)).toBe(1000);
    expect(lineToEdge(2000, 1000, Math.PI / 2)).toBeCloseTo(500);
    expect(lineToEdge(1000, 1000, Math.PI / 4)).toBeCloseTo(500 * Math.SQRT2);
    expect(layFromPsd({ style: 'linear', angle: 90 }, box)).toEqual({
      fillStyle: 'gradient',
      fillAngle: 270,
      fillFrom: 0,
      fillTo: 100,
    });
    // None said: along the box.
    expect(layFromPsd({}, box)).toMatchObject({ fillAngle: 0 });
    expect(layFromPsd({ style: 'radial', angle: 90 }, box)).toMatchObject({
      fillStyle: 'radial',
      fillRound: true,
      fillCenterX: 50,
      fillRadius: 50,
    });
  });

  it('takes Photoshop’s whole pixels in a small box', () => {
    const small = layFromPsd(
      { style: 'diamond', angle: 30 },
      { x: 32, y: 0, width: 32, height: 32 },
    );
    // Its middle at a pixel's corner, its color that of the pixel's middle.
    expect(small).toMatchObject({ fillCenterX: 51.563, fillCenterY: 51.563 });
    expect(small.fillRadius).toBeCloseTo((Math.hypot(16, 10) / 16) * 100, 2);
  });

  it('goes back as it came', () => {
    for (const style of ['linear', 'radial', 'reflected', 'angle', 'diamond']) {
      const lay = {
        style,
        angle: style === 'radial' ? 0 : 30,
        scale: style === 'angle' ? 1 : 1.2,
        offset: { x: 0.1, y: style === 'linear' ? 0 : -0.2 },
      };
      const back = layToPsd(layFromPsd(lay, box), box.width, box.height);
      expect(back).toMatchObject({ style, angle: lay.angle });
      if (style !== 'angle') expect(back?.scale).toBeCloseTo(1.2, 2);
      // Only where along its line a linear one is shows.
      const at = back?.offset ?? { x: 0, y: 0 };
      if (style === 'linear') {
        const along = (x: number, y: number) =>
          x * 2000 * Math.cos(Math.PI / 6) - y * 1000 * Math.sin(Math.PI / 6);
        expect(along(at.x, at.y)).toBeCloseTo(along(0.1, 0), 0);
      } else {
        expect(at.x).toBeCloseTo(0.1, 4);
        expect(at.y).toBeCloseTo(-0.2, 4);
      }
    }
  });

  it('has none for an ellipse or a first color off the middle', () => {
    const radial = { fillStyle: 'radial' };
    expect(layToPsd(radial, 100, 50)).toBeNull();
    expect(layToPsd(radial, 100, 100)).not.toBeNull();
    expect(layToPsd({ ...radial, fillFocusX: 10 }, 100, 100)).toBeNull();
    expect(layToPsd({ fillStyle: 'freeform' }, 100, 100)).toBeNull();
  });
});

describe('a shape layer’s outline', () => {
  const file = { width: 200, height: 100 };
  const box = { x: 0, y: 0, width: 200, height: 100 };
  const px = (value: number) => ({ units: 'Pixels', value });
  const none = (value: number) => ({ units: 'None', value });
  type Stroke = NonNullable<PsdLayer['vectorStroke']>;
  const shape = (stroke: Stroke, operation = 'combine'): PsdLayer => ({
    name: 'Shape',
    vectorFill: { type: 'color', color: { r: 0, g: 128, b: 0 } },
    vectorMask: {
      paths: [
        {
          open: false,
          operation: operation as 'combine',
          fillRule: 'non-zero',
          knots: [
            [0, 0],
            [200, 0],
            [200, 100],
            [0, 100],
          ].map(([x, y]) => ({ linked: true, points: [x, y, x, y, x, y] })),
        },
      ],
    },
    vectorStroke: { strokeEnabled: true, lineWidth: px(2), ...stroke },
  });
  const read = (layer: PsdLayer) => {
    const said: string[] = [];
    return {
      values: shapeValues(
        layer,
        file,
        box,
        (phrase) => said.push(phrase),
        () => null,
      ),
      said,
    };
  };
  const red = {
    type: 'color' as const,
    color: { r: 255, g: 0, b: 0 },
  };
  const back = (values: Record<string, unknown>) =>
    shapeToPsd(
      {
        id: 's',
        toolId: 'layer:path',
        values: {
          ...values,
          path: [
            {
              closed: true,
              points: [
                [0, 0],
                [1, 0],
                [1, 1],
                [0, 1],
              ].map(([x, y]) => ({ x, y, in: null, out: null })),
            },
          ],
          placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
        },
      } as unknown as Step,
      file,
      drawnPatterns,
    )?.vectorStroke;

  it('is none where the shape begins as the whole picture, as Photoshop draws it', () => {
    for (const operation of ['subtract', 'intersect']) {
      const { values } = read(shape({ content: red }, operation));
      expect(values.strokeWidth).toBe(0);
    }
    for (const operation of ['combine', 'exclude']) {
      const { values } = read(shape({ content: red }, operation));
      expect(values.strokeWidth).toBe(2);
    }
  });

  it('keeps its gradient, and gives it back', () => {
    const content = {
      ...solid(),
      style: 'linear',
      angle: 0,
      interpolationMethod: 'classic' as const,
    };
    const { values, said } = read(shape({ content, lineAlignment: 'inside' }));
    expect(said).toEqual([]);
    expect(values).toMatchObject({
      stroke: '#000000',
      strokeAlign: 'inside',
      strokeGradient: 'within',
      strokeGradientEnd: '#ffffff',
      strokeGradientStops: [],
      strokeGradientAngle: 0,
      strokeGradientBetween: 'eased',
    });
    expect(back(values)?.content).toMatchObject({
      type: 'solid',
      style: 'linear',
      angle: 0,
      scale: 1,
      smoothness: 1,
    });
  });

  it('that shows through and blends, with a long dash, is a stroke of the appearance, and comes back', () => {
    const stroke = {
      content: red,
      opacity: 0.5,
      blendMode: 'multiply',
      lineCapType: 'round',
      lineJoinType: 'bevel',
      lineAlignment: 'outside',
      lineDashSet: [4, 1, 2].map(none),
    };
    const { values, said } = read(shape(stroke));
    expect(said).toEqual([]);
    expect(values.strokeWidth).toBe(0);
    expect(values.appearance).toMatchObject([
      {
        type: 'stroke',
        color: '#ff0000',
        opacity: 50,
        blend: 'multiply',
        width: 2,
        dashes: [8, 2, 4, 8, 2, 4],
      },
    ]);
    expect(back(values)).toMatchObject({
      ...stroke,
      lineWidth: px(2),
      lineDashSet: [4, 1, 2, 4, 1, 2].map(none),
    });
  });

  it('with no fill has none', () => {
    const { values } = read(shape({ content: red, fillEnabled: false }));
    expect(values.fill).toBe('transparent');
    expect(back(values)).toMatchObject({
      strokeEnabled: true,
      fillEnabled: false,
    });
  });
});
