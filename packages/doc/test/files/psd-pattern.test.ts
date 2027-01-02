import {
  initializeCanvas,
  type Psd,
  readPsd,
  writePsdUint8Array,
} from 'ag-psd';
import { describe, expect, it } from 'vitest';

import {
  BOARD_TOOL,
  type PhotoDocument,
  type PsdFile,
  type PsdLayer,
  patternPictures,
  patternsToWrite,
  psdExportPlan,
  psdLayers,
  psdPixels,
  shapeToPsd,
  styleToPsd,
} from '../../src';
import { layOfPattern } from '../../src/files/psd-pattern';
import { add, EMPTY } from '../fixtures';

initializeCanvas(
  () => {
    throw new Error('No canvas here');
  },
  (width, height) =>
    ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }) as ImageData,
);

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

describe('patterns written to a file', () => {
  const SIZE = { width: 200, height: 100 };
  const tile = {
    ...{ width: 8, height: 4 },
    data: new Uint8ClampedArray(8 * 4 * 4).map((_, i) => (i * 7) % 256),
  };
  /** The photo written and read again by the library, its assets named by key. */
  function again(photo: PhotoDocument) {
    const plan = psdExportPlan(photo);
    const { patterns, use } = patternsToWrite(new Map([['water', tile]]));
    const children = plan.layers.slice(1).map((layer) => ({
      name: layer.name,
      ...{ left: 0, top: 0, right: 1, bottom: 1 },
      imageData: { width: 1, height: 1, data: new Uint8ClampedArray(4) },
      ...(layer.style ? { effects: styleToPsd(layer.style, SIZE, use) } : {}),
      ...(layer.shape ? (shapeToPsd(layer.shape, SIZE, use) ?? {}) : {}),
    }));
    const file = { ...SIZE, children, patterns } as unknown as Psd;
    const read = readPsd(writePsdUint8Array(file), {
      useImageData: true,
    }) as PsdFile;
    const pictures = psdPixels(read);
    const made = psdLayers(read, {
      name: 'back',
      assets: Object.fromEntries(
        pictures.map(({ key }) => [key, key.replace(':', '-')]),
      ),
    });
    return { plan, read, ...made };
  }

  it('a picture’s in a stroke and an overlay come back as they lay', () => {
    const style = {
      styleStroke: true,
      styleStrokeWidth: 5,
      styleStrokeFill: 'pattern',
      styleStrokePattern: 'image',
      styleStrokePatternImage: 'water',
      styleStrokePatternSize: 16,
      styleStrokePatternX: 25,
      stylePattern: true,
      stylePatternName: 'image',
      stylePatternImage: 'water',
      stylePatternSize: 4,
      stylePatternAngle: 30,
      stylePatternOpacity: 60,
      stylePatternBlend: 'multiply',
    };
    const square = add(EMPTY, 'layer:shape', { values: { shape: 'rect' } });
    const { plan, read, steps, skipped } = again({
      ...square,
      steps: square.steps.map((step) =>
        step.toolId === BOARD_TOOL
          ? { ...step, values: { ...step.values, ...style } }
          : step,
      ),
    });
    expect(patternPictures(plan.layers)).toEqual(['water']);
    // One picture, kept once, every level of it.
    expect(read.patterns).toHaveLength(1);
    expect([...(read.patterns?.[0].data ?? [])]).toEqual([...tile.data]);
    expect(skipped).toEqual([]);
    const own = steps.find((step) => step.toolId === BOARD_TOOL);
    expect(own?.values).toMatchObject({
      ...style,
      styleStrokePatternImage: 'pattern-water',
      stylePatternImage: 'pattern-water',
    });
  });

  it('a built-in one is drawn in its colors, as large as it shows', () => {
    const photo = add(EMPTY, 'layer:shape', {
      values: {
        shape: 'rect',
        placement: { x: 0.1, y: 0.2, width: 0.3, height: 0.4, rotation: 90 },
        fill: '#ff0000',
        fillStyle: 'pattern',
        fillPattern: 'checker',
        fillPatternBackground: '#00ff00',
        fillPatternSize: 10.4,
        fillPatternAngle: 15,
        fillPatternY: 50,
      },
    });
    const { read, steps } = again(photo);
    const [{ bounds, data }] = read.patterns ?? [];
    expect(bounds).toMatchObject({ w: 10, h: 10 });
    expect([...data.slice(0, 4)]).toEqual([0, 255, 0, 255]);
    expect([...data.slice(36, 40)]).toEqual([255, 0, 0, 255]);
    const path = steps.find((step) => step.toolId === 'layer:path');
    expect(path?.values).toMatchObject({
      fillStyle: 'pattern',
      fillPattern: 'image',
      fillPatternSize: 10.4,
      // Turned with its box.
      fillPatternAngle: 105,
    });
  });
});

describe('a fill a file can’t lay as it is', () => {
  it.each([
    ['a gradient across a turned box', { fillStyle: 'gradient' }],
    [
      'artwork as a pattern',
      { fillStyle: 'pattern', fillPattern: 'art', fillPatternArt: 'a' },
    ],
    [
      'bricks of a picture',
      {
        fillStyle: 'pattern',
        ...{ fillPattern: 'image', fillPatternImage: 'water' },
        fillPatternTile: 'brick-row',
      },
    ],
  ])('%s goes in as its pixels', (_, values) => {
    const box = { x: 0.1, y: 0.2, width: 0.3, height: 0.4, rotation: 30 };
    const photo = add(EMPTY, 'layer:shape', {
      values: { shape: 'rect', placement: box, ...values },
    });
    expect(psdExportPlan(photo).layers.at(-1)?.shape).toBeUndefined();
  });
});
