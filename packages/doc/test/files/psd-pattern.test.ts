import { describe, expect, it } from 'vitest';

import { type PsdFile, type PsdLayer, psdLayers, psdPixels } from '../../src';
import { layOfPattern } from '../../src/files/psd-pattern';

/*
 * The patterns a Photoshop file holds (R-01): kept as pictures, repeated
 * where Photoshop repeats them, in strokes, overlays and fills.
 */

const FILE = { width: 200, height: 100 };
const TILE = { width: 80, height: 40 };

describe('how a pattern of a file lies', () => {
  const lies = (use: object, layer: object = {}, corner?: object) =>
    layOfPattern(use, TILE, layer as PsdLayer, FILE, corner as never);

  it('repeats at its own pixels times its scale', () => {
    expect(lies({}).size).toBe(80);
    expect(lies({ scale: 0.5 }).size).toBe(40);
  });

  it('starts at the layer’s reference point when linked, at the corner when not', () => {
    // A real file: reference −201, −71 and a tile of 80 start at 39 and 9.
    const layer = { referencePoint: { x: -201, y: -31 } };
    expect(lies({ linked: true }, layer)).toMatchObject({
      x: 100 * (39 / 80),
      y: 100 * (9 / 40),
    });
    expect(lies({ align: true }, layer).x).toBe(100 * (39 / 80));
    expect(lies({ linked: false }, layer)).toMatchObject({ x: 0, y: 0 });
    expect(
      lies({ linked: false, phase: { x: 8, y: -4 } }, layer),
    ).toMatchObject({ x: 10, y: -10 });
  });

  it('is moved from where the fill’s own begins', () => {
    expect(lies({ linked: false }, {}, { x: 20, y: 90 })).toMatchObject({
      x: -25,
      y: -25,
    });
  });

  it('turned, is moved by whole repeats along its own sides', () => {
    const { x, y, angle } = lies({
      angle: 90,
      linked: false,
      phase: { x: 0, y: -75 },
    });
    expect(angle).toBe(-90);
    // Its rows run up the picture: 75 up is 5 short of a repeat.
    expect((x * 80) / 100).toBeCloseTo(0, 6);
    expect((y * 40) / 100).toBeCloseTo(5, 6);
  });
});

describe('a file with patterns', () => {
  const pattern = {
    id: 'water',
    name: 'Water',
    x: 0,
    y: 0,
    bounds: { x: 0, y: 0, w: 80, h: 40 },
    data: new Uint8Array(80 * 40 * 4).fill(255),
  };
  const use = { id: 'water', name: 'Water', linked: false };
  const shape = (more: Partial<PsdLayer>): PsdLayer => ({
    name: 'Shape',
    vectorFill: { type: 'color', color: { r: 0, g: 0, b: 0 } },
    vectorMask: {
      paths: [
        {
          open: false,
          operation: 'combine',
          fillRule: 'non-zero',
          knots: [
            [40, 20],
            [120, 20],
            [120, 60],
          ].map(([x, y]) => ({ linked: false, points: [x, y, x, y, x, y] })),
        },
      ],
    },
    ...more,
  });
  const opened = (children: PsdLayer[], patterns = [pattern]) => {
    const psd = { ...FILE, children, patterns } as PsdFile;
    const pictures = psdPixels(psd);
    const assets = Object.fromEntries(
      pictures.map(({ key }) => [key, `asset-${key.replace(':', '-')}`]),
    );
    return { pictures, ...psdLayers(psd, { name: 'x', assets }) };
  };
  const all = (steps: { values: Record<string, unknown> }[]) =>
    Object.assign({}, ...steps.map(({ values }) => values));

  it('keeps those its layers use, once each', () => {
    const fill = { type: 'pattern' as const, ...use };
    const unused = { ...pattern, id: 'other' };
    const { pictures } = opened(
      [shape({ vectorFill: fill }), shape({ vectorFill: fill })],
      [pattern, unused],
    );
    expect(pictures).toEqual([
      { key: 'pattern:water', kind: 'pattern', pattern },
    ]);
  });

  it('fills a shape and a fill layer with one', () => {
    const fill = { type: 'pattern' as const, ...use };
    const made = opened([shape({ vectorFill: fill })]);
    expect(made.skipped).toEqual([]);
    expect(all(made.steps)).toMatchObject({
      fillStyle: 'pattern',
      fillPattern: 'image',
      fillPatternImage: 'asset-pattern-water',
      fillPatternSize: 80,
      // From the picture's corner, the shape's being at 40, 20.
      fillPatternX: 50,
      fillPatternY: 50,
    });
    const layer = opened([{ name: 'Fill', vectorFill: fill }]);
    expect(all(layer.steps)).toMatchObject({
      fillPatternImage: 'asset-pattern-water',
      fillPatternX: 0,
      fillPatternY: 0,
    });
  });

  it('strokes and overlays with one, its blend and opacity kept', () => {
    const made = opened([
      shape({
        effects: {
          stroke: [
            {
              enabled: true,
              fillType: 'pattern',
              size: { units: 'Pixels', value: 4 },
              pattern: { ...use, phase: { x: 20, y: 0 } },
            },
          ],
          patternOverlay: {
            enabled: true,
            opacity: 0.5,
            blendMode: 'multiply',
            align: false,
            scale: 0.5,
            pattern: { id: 'water', name: 'Water' },
          },
        },
      }),
    ]);
    expect(made.skipped).toEqual([]);
    expect(made.steps[0].values).toMatchObject({
      styleStrokeFill: 'pattern',
      styleStrokePattern: 'image',
      styleStrokePatternImage: 'asset-pattern-water',
      styleStrokePatternSize: 80,
      styleStrokePatternX: 25,
      stylePattern: true,
      stylePatternName: 'image',
      stylePatternSize: 40,
      stylePatternOpacity: 50,
      stylePatternBlend: 'multiply',
    });
  });

  it('says what it can’t when the file doesn’t hold it', () => {
    const made = opened(
      [
        shape({
          effects: {
            stroke: [{ fillType: 'pattern', pattern: use }],
            patternOverlay: { pattern: use },
          },
        }),
      ],
      [],
    );
    expect(made.skipped).toEqual([
      'pattern strokes (as a color)',
      'pattern overlays',
    ]);
  });
});
