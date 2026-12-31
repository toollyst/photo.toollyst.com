import { type Artboard, type Rect, valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { describe, expect, test } from 'vitest';

import {
  artboardsOf,
  cropFrame,
  hasPlacedLayers,
  type ImageSizing,
  imageSizePlan,
  imageSizing,
  insertBeforeSizing,
  layerCanvas,
  type PhotoDocument,
  printCheck,
  setArtboards,
  setImageSize,
  settleOn,
  toggleStep,
  withoutSizing,
} from '../../src';
import { add, after, EMPTY, layered, tools } from '../fixtures';

const PHOTO = { width: 1000, height: 800 };

/** A desktop's canvas, and an iPhone's. */
const fits = ({ width, height }: { width: number; height: number }) =>
  Math.max(width, height) <= 16384;
const onPhone = ({ width, height }: { width: number; height: number }) =>
  Math.max(width, height) <= 8192 && width * height <= 4096 * 4096;

const AI = { ai: true, smoothing: 'automatic', reduceNoise: 0 };
const PLAIN = { ...AI, ai: false };
const scaled = (scale: number, made = PLAIN): ImageSizing => ({
  size: { by: 'scale', scale },
  ...made,
});
const wide = (width: number, made = PLAIN): ImageSizing => ({
  size: { by: 'width', width },
  ...made,
});
const free = (width: number, height: number, made = PLAIN): ImageSizing => ({
  size: { by: 'free', width, height, fill: 'stretch' },
  ...made,
});

/** The photo sized; `ppi` the resolution said with it. */
const sized = (
  photo: PhotoDocument,
  sizing: ImageSizing | null,
  ppi?: number,
) => after(photo, setImageSize(photo, PHOTO, sizing, { fits, ppi }));

const canvas = (photo: PhotoDocument, source = PHOTO) =>
  layerCanvas(photo, source);

const values = (photo: PhotoDocument, toolId: string) => {
  const step = photo.steps.find((each) => each.toolId === toolId);
  const tool = getTool(toolId);
  if (!step || !tool) throw new Error(`no ${toolId}`);
  return valuesOf(tool, step);
};

const step = (photo: PhotoDocument, kind: string, of = {}) =>
  add(photo, `layer:${kind}`, { values: of });

describe('what an image size is made of', () => {
  test('a percentage is one resize, and 2× or 4× by the model one upscale', () => {
    const half = sized(EMPTY, scaled(50));
    expect(tools(half)).toEqual(['layer:resize']);
    expect(values(half, 'layer:resize')).toMatchObject({
      mode: 'scale',
      scale: 50,
      smoothing: 'automatic',
    });
    for (const [scale, factor] of [
      [200, '2'],
      [400, '4'],
    ] as const) {
      const larger = sized(EMPTY, scaled(scale, AI));
      expect(tools(larger)).toEqual(['layer:upscale']);
      expect(values(larger, 'layer:upscale').factor).toBe(factor);
    }
  });

  test('the model makes 2× up to twice, 4× past it, and a resize the rest', () => {
    const cases = [
      [150, '2', 75],
      [300, '4', 75],
      [500, '4', 125],
    ] as const;
    for (const [scale, factor, rest] of cases) {
      const photo = sized(EMPTY, scaled(scale, AI));
      expect(tools(photo)).toEqual(['layer:upscale', 'layer:resize']);
      expect(values(photo, 'layer:upscale').factor).toBe(factor);
      expect(values(photo, 'layer:resize')).toMatchObject({
        mode: 'scale',
        scale: rest,
        smoothing: 'automatic',
      });
      expect(canvas(photo)).toEqual({
        width: scale * 10,
        height: scale * 8,
      });
    }
    expect(imageSizePlan(PHOTO, scaled(500, AI), fits)).toMatchObject({
      factor: 4,
      beyond: true,
    });
  });

  test('a size in pixels is kept beside the model, however it fits', () => {
    const photo = sized(EMPTY, wide(2000, AI));
    expect(tools(photo)).toEqual(['layer:upscale', 'layer:resize']);
    expect(values(photo, 'layer:resize')).toMatchObject({
      mode: 'width',
      width: 2000,
    });
    const both = sized(EMPTY, free(2000, 1600, AI));
    expect(values(both, 'layer:resize')).toMatchObject({
      mode: 'exact',
      fill: 'stretch',
      width: 2000,
      height: 1600,
    });
    expect(imageSizing(photo, PHOTO)).toEqual(wide(2000, AI));
    expect(imageSizing(both, PHOTO)).toEqual(free(2000, 1600, AI));
  });

  test('never the model when nothing grows', () => {
    expect(tools(sized(EMPTY, scaled(50, AI)))).toEqual(['layer:resize']);
    expect(imageSizePlan(PHOTO, scaled(50, AI), fits)).toMatchObject({
      grows: false,
      factor: 0,
    });
  });

  test('what it says is what comes out', () => {
    for (const sizing of [
      scaled(33.3),
      scaled(137.7, AI),
      scaled(312.5, AI),
      wide(777),
      wide(2222, AI),
      { size: { by: 'height', height: 1234 }, ...AI } as ImageSizing,
      free(640, 900),
      free(1300, 700, AI),
    ]) {
      expect(canvas(sized(EMPTY, sizing))).toEqual(
        imageSizePlan(PHOTO, sizing, fits).size,
      );
    }
  });
});

describe('what a device can make', () => {
  test('no size, nothing, or more than a canvas says why and makes nothing', () => {
    for (const sizing of [
      scaled(0),
      scaled(Number.NaN),
      wide(0),
      free(100, Number.NaN),
    ]) {
      expect(imageSizePlan(PHOTO, sizing, fits).problem).toBe('empty');
      expect(setImageSize(EMPTY, PHOTO, sizing, { fits })).toBeNull();
    }
    expect(imageSizePlan(PHOTO, wide(16384), fits).problem).toBeNull();
    expect(imageSizePlan(PHOTO, scaled(1700), fits).problem).toBe('too-large');
    expect(setImageSize(EMPTY, PHOTO, scaled(1700), { fits })).toBeNull();
  });

  test('the model’s own picture must fit too: 2× then, or not the model', () => {
    // 3× of 5000 px is 15000, but 4× is 20000 on the way.
    const large = { width: 5000, height: 3000 };
    const three = imageSizePlan(large, scaled(300, AI), fits);
    expect(three).toMatchObject({ problem: null, factor: 2, limit: 'two' });
    expect(three.size).toEqual({ width: 15000, height: 9000 });
    // 1.5× of 10000 px is 15000, but 2× is 20000.
    const larger = { width: 10000, height: 3000 };
    const some = imageSizePlan(larger, scaled(150, AI), fits);
    expect(some).toMatchObject({ problem: null, factor: 0, limit: 'none' });
    expect(some.steps.map(([toolId]) => toolId)).toEqual(['layer:resize']);
    // A phone's canvas is smaller.
    expect(
      imageSizePlan({ width: 1500, height: 1500 }, scaled(250, AI), onPhone),
    ).toMatchObject({ problem: null, factor: 2, limit: 'two' });
  });
});

describe('opened again', () => {
  test('as it was set, and always of the original', () => {
    expect(imageSizing(EMPTY, PHOTO)).toEqual(scaled(100));
    let photo = sized(EMPTY, scaled(200, AI));
    expect(imageSizing(photo, PHOTO)).toEqual(scaled(200, AI));
    photo = sized(photo, scaled(150));
    expect(tools(photo)).toEqual(['layer:resize']);
    expect(canvas(photo)).toEqual({ width: 1500, height: 1200 });
    photo = sized(photo, scaled(300, AI));
    expect(imageSizing(photo, PHOTO)).toEqual(scaled(300, AI));
    // Twice as large again is one 4×… of what it was at 2×.
    expect(
      tools(sized(sized(EMPTY, scaled(200, AI)), scaled(400, AI))),
    ).toEqual(['layer:upscale']);
  });

  test('its original size leaves no step, however it is written', () => {
    const photo = sized(EMPTY, scaled(200));
    for (const sizing of [
      scaled(100),
      scaled(100, AI),
      wide(1000),
      free(1000, 800),
    ]) {
      expect(sized(photo, sizing).steps).toEqual([]);
    }
    expect(setImageSize(EMPTY, PHOTO, scaled(100), { fits })).toBeNull();
  });

  test('several of an agent’s, a hidden one too, become one', () => {
    let photo = step(EMPTY, 'resize', { mode: 'width', width: 500 });
    photo = after(photo, toggleStep(photo, 0));
    photo = step(photo, 'upscale', { factor: '2' });
    photo = step(photo, 'resize', { mode: 'scale', scale: 50 });
    photo = step(photo, 'resize', { mode: 'longest', longest: 3000 });
    expect(withoutSizing(photo).steps).toEqual([]);
    expect(imageSizing(photo, PHOTO)).toMatchObject({
      size: { by: 'width', width: 3000 },
      ai: true,
    });
    photo = sized(photo, scaled(120));
    expect(tools(photo)).toEqual(['layer:resize']);
    expect(canvas(photo)).toEqual({ width: 1200, height: 960 });
  });

  test('a cover or contain opens unlocked and is kept, until locked again', () => {
    const photo = step(EMPTY, 'resize', {
      mode: 'exact',
      fill: 'contain',
      background: '#ff0000',
      width: 900,
      height: 900,
      smoothing: 'bicubic',
    });
    const read = imageSizing(photo, PHOTO);
    expect(read).toEqual({
      size: {
        by: 'free',
        width: 900,
        height: 900,
        fill: 'contain',
        background: '#ff0000',
      },
      ai: false,
      smoothing: 'bicubic',
      reduceNoise: 0,
    });
    const kept = sized(photo, {
      ...read,
      size: { ...read.size, width: 950 } as ImageSizing['size'],
    });
    expect(values(kept, 'layer:resize')).toMatchObject({
      mode: 'exact',
      fill: 'contain',
      background: '#ff0000',
      width: 950,
    });
    const locked = sized(photo, wide(900));
    expect(values(locked, 'layer:resize').mode).toBe('width');
  });

  test('only the sizes at the end of the canvas steps are its own', () => {
    let photo = step(EMPTY, 'resize', { mode: 'scale', scale: 200 });
    photo = step(photo, 'canvas', { width: 3000, height: 3000 });
    photo = step(photo, 'resize', { mode: 'scale', scale: 50 });
    expect(tools(withoutSizing(photo) as PhotoDocument)).toEqual([
      'layer:resize',
      'layer:canvas',
    ]);
    const made = after(
      photo,
      setImageSize(photo, { width: 3000, height: 3000 }, scaled(150), { fits }),
    );
    expect(tools(made)).toEqual([
      'layer:resize',
      'layer:canvas',
      'layer:resize',
    ]);
    expect(canvas(made)).toEqual({ width: 4500, height: 4500 });
  });
});

describe('one edit', () => {
  test('is Image size, goes over a crop and leaves the selection', () => {
    const { photo, id } = layered(EMPTY, 'layer:shape');
    const cropped = step(photo, 'crop', {
      area: { x: 0, y: 0, width: 0.5, height: 1 },
    });
    const from: PhotoDocument = {
      ...cropped,
      selection: { kind: 'step', stepId: id },
    };
    const edit = setImageSize(from, { width: 500, height: 800 }, scaled(200), {
      fits,
    });
    expect(edit?.label).toBe('Image size');
    const made = after(from, edit);
    expect(made.selection).toEqual(from.selection);
    expect(tools(made).slice(0, 2)).toEqual(['layer:crop', 'layer:resize']);
    expect(canvas(made)).toEqual({ width: 1000, height: 1600 });
  });

  test('a paper alone changes the resolution, not a pixel', () => {
    const photo = sized(EMPTY, scaled(200, AI));
    const steps = photo.steps;
    const made = sized(photo, null, 124);
    expect(made.steps).toEqual(steps);
    expect(made.layout?.ppi).toBe(124);
    expect(setImageSize(made, PHOTO, null, { fits, ppi: 124 })).toBeNull();
    // And with a size, in the same edit.
    const both = sized(photo, scaled(300), 300);
    expect(both.layout?.ppi).toBe(300);
    expect(canvas(both)).toEqual({ width: 3000, height: 2400 });
  });

  test('the dpi on a paper is the finished picture’s', () => {
    const made = canvas(sized(EMPTY, scaled(200, AI)));
    const said = imageSizePlan(PHOTO, scaled(200, AI), fits).size;
    expect(made && printCheck(made, 'a4')).toEqual(printCheck(said, 'a4'));
  });

  test('pages, guides, slices, counts, the perspective grid and the bleed go with the picture', () => {
    const page = { name: 'A', x: 0, y: 0, width: 500, height: 800 };
    const next = { name: 'B', x: 500, y: 0, width: 500, height: 800 };
    const laid: PhotoDocument = {
      ...after(EMPTY, setArtboards(EMPTY, [page, next])),
      layout: {
        guides: [
          { id: 'v', axis: 'x', at: 100 },
          { id: 'h', axis: 'y', at: 100 },
        ],
        grid: { size: 50, subdivisions: 4, visible: true } as never,
        slices: [
          {
            id: 's',
            name: 'Slice 1',
            box: { x: 10, y: 20, width: 30, height: 40 },
          },
          { id: 'l', name: 'Slice 2', of: 'x' },
        ],
        counts: [
          {
            id: 'c',
            name: 'Count',
            color: '#ff0000',
            visible: true,
            marker: 4,
            label: 12,
            points: [{ x: 10, y: 10 }],
          },
        ],
        perspective: {
          points: 1,
          left: { x: 500, y: 400 },
          origin: { x: 0, y: 800 },
          cell: 100,
          visible: true,
        },
        bleed: 9,
      },
    };
    const made = sized(laid, scaled(200));
    expect(artboardsOf(made)?.boards).toEqual([
      { ...page, width: 1000, height: 1600 },
      { ...next, x: 1000, width: 1000, height: 1600 },
    ] satisfies Artboard[]);
    expect(made.layout).toEqual({
      ...laid.layout,
      guides: [
        { id: 'v', axis: 'x', at: 200 },
        { id: 'h', axis: 'y', at: 200 },
      ],
      slices: [
        {
          id: 's',
          name: 'Slice 1',
          box: { x: 20, y: 40, width: 60, height: 80 },
        },
        { id: 'l', name: 'Slice 2', of: 'x' },
      ],
      counts: [{ ...laid.layout?.counts?.[0], points: [{ x: 20, y: 20 }] }],
      perspective: {
        points: 1,
        left: { x: 1000, y: 800 },
        origin: { x: 0, y: 1600 },
        cell: 200,
        visible: true,
      },
      bleed: 18,
    });
    // Back to the original: where they were.
    const back = sized(made, scaled(100));
    expect(artboardsOf(back)?.boards).toEqual([page, next]);
    expect(back.layout).toEqual(laid.layout);
    // Each side by its own ratio when the ratio is let go.
    const stretched = sized(laid, free(2000, 800));
    expect(artboardsOf(stretched)?.boards[1]).toMatchObject({
      x: 1000,
      width: 1000,
      height: 800,
    });
  });
});

describe('cropped after it was enlarged', () => {
  const crop = (photo: PhotoDocument, area: Rect) => {
    const made = step(photo, 'crop', { area, aspect: 'free' });
    // Where the editor puts it: first of all.
    const cropStep = made.steps.find((each) => each.toolId === 'layer:crop');
    if (!cropStep) throw new Error('no crop');
    return settleOn(
      photo,
      {
        label: 'Crop',
        steps: [cropStep, ...made.steps.filter((each) => each !== cropStep)],
        groups: made.groups,
        selection: made.selection,
        result: undefined,
      },
      PHOTO,
    );
  };
  const right = { x: 0.5, y: 0, width: 0.5, height: 1 };

  test('the ratio is kept, and a box and a stroke stay on their pixels', () => {
    const box = { x: 0.6, y: 0.25, width: 0.2, height: 0.5, rotation: 0 };
    let photo = step(EMPTY, 'shape', { placement: box });
    photo = step(photo, 'heal', {
      strokes: [{ points: [0.75, 0.5], size: 10, hardness: 100 }],
    });
    for (const sizing of [
      scaled(200),
      scaled(300, AI),
      wide(3000, AI),
      free(3000, 2400),
    ]) {
      const cropped = crop(sized(photo, sizing), right);
      if (sizing.size.by !== 'free') {
        const size = canvas(cropped);
        expect(size && size.width / size.height).toBeCloseTo(500 / 800, 3);
      }
      const placed = values(cropped, 'layer:shape').placement as Rect;
      expect(placed.x).toBeCloseTo(0.2, 4);
      expect(placed.width).toBeCloseTo(0.4, 4);
      expect(placed.y).toBeCloseTo(0.25, 4);
      const [stroke] = values(cropped, 'layer:heal').strokes as {
        points: number[];
      }[];
      expect(stroke.points[0]).toBeCloseTo(0.5, 4);
      expect(stroke.points[1]).toBeCloseTo(0.5, 4);
    }
  });

  test('sizes that cut or pad, and a crop after a size, leave them as before', () => {
    const at = (values: Record<string, unknown>) =>
      cropFrame(step(EMPTY, 'resize', values), PHOTO);
    expect(at({ mode: 'exact', width: 90, height: 90, fill: 'cover' })).toBe(
      null,
    );
    expect(at({ mode: 'exact', width: 90, height: 90, fill: 'contain' })).toBe(
      null,
    );
    expect(
      at({ mode: 'exact', width: 90, height: 90, fill: 'stretch' }),
    ).toEqual({ x: 0, y: 0, ...PHOTO });
    const late = step(step(EMPTY, 'resize', { scale: 200 }), 'crop', {
      area: right,
    });
    // As a document made before may have them: a new crop goes first.
    expect(
      cropFrame({ ...late, steps: [...late.steps].reverse() }, PHOTO),
    ).toBeNull();
  });
});

describe('a step put before the sizes', () => {
  test('goes after the crops, selected, and the pixels set stay', () => {
    let photo = step(EMPTY, 'crop', {
      area: { x: 0, y: 0, width: 0.5, height: 1 },
    });
    photo = sized(photo, wide(2000, AI));
    const edit = insertBeforeSizing(photo, 'layer:framing', []);
    const made = after(photo, edit);
    expect(tools(made)).toEqual([
      'layer:crop',
      'layer:framing',
      'layer:upscale',
      'layer:resize',
    ]);
    expect(made.selection).toEqual({ kind: 'step', stepId: edit?.result });
  });
});

describe('layers with a place of their own', () => {
  test('are boxes, strokes and masks; not what covers the photo whole', () => {
    const has = (kind: string, of = {}) =>
      hasPlacedLayers(step(EMPTY, kind, of));
    expect(hasPlacedLayers(EMPTY)).toBe(false);
    expect(has('adjust', { brightness: 20 })).toBe(false);
    expect(has('cutout')).toBe(false);
    expect(hasPlacedLayers(sized(EMPTY, scaled(200)))).toBe(false);
    expect(has('text', { text: 'Hi', position: 'free' })).toBe(true);
    expect(has('shape')).toBe(true);
    expect(
      has('heal', {
        strokes: [{ points: [0.75, 0.5], size: 10, hardness: 100 }],
      }),
    ).toBe(true);
    expect(has('adjust', { brightness: 20, mask: 'ellipse' })).toBe(true);
  });
});
