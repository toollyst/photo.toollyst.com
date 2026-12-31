import type { FormValues, Rect, Size } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  areaMaskFor,
  maskEdit,
  maskNow,
  maskValues,
  type PhotoDocument,
  type Reframe,
  reframeArea,
  reframeStep,
  type Step,
  stepLayers,
  withStroke,
} from '../../src';
import { EMPTY } from '../fixtures';

/*
 * A photo of 3000 × 2000 cropped to 450 × 300 and the crop taken off again:
 * a mask is the very one it was. What a value may be is asked when it is
 * given, never when it is read.
 */

const WHOLE_PHOTO: Size = { width: 3000, height: 2000 };
const SMALL: Size = { width: 450, height: 300 };
const CROP: Reframe = {
  from: WHOLE_PHOTO,
  to: SMALL,
  at: { x: -1200, y: -800 },
};
const UNCROP: Reframe = {
  from: SMALL,
  to: WHOLE_PHOTO,
  at: { x: 1200, y: 800 },
};

const RECT: Rect = { x: 0.1, y: 0.1, width: 0.8, height: 0.7 };

const areaMask = (shape: object, more: object = {}): FormValues => ({
  mask: 'area',
  maskSelection: {
    parts: [{ op: 'add', shape }],
    feather: 0,
    invert: false,
    ...more,
  },
  maskFeather: 0,
});

/** One of every kind of mask, with values a crop makes many times larger. */
const MASKS: Record<string, FormValues> = {
  none: { mask: 'none' },
  rect: { mask: 'rect', maskArea: RECT, maskFeather: 40 },
  ellipse: { mask: 'ellipse', maskArea: RECT, maskFeather: 40 },
  linear: { mask: 'linear', maskLine: { x1: 0.9, y1: 0.8, x2: 0.1, y2: 0.1 } },
  subject: { mask: 'subject', maskFeather: 40 },
  background: { mask: 'background', maskFeather: 5, maskInvert: true },
  brush: {
    mask: 'brush',
    maskFeather: 5,
    maskStrokes: [
      { erase: false, size: 60, points: [0.05, 0.1, 0.9, 0.95], soft: 40 },
      { erase: true, size: 8, points: [0.5, 0.5] },
    ],
  },
  layer: { mask: 'layer', maskLayer: 'other', maskFeather: 30 },
  path: {
    mask: 'path',
    maskFeather: 12,
    maskPath: [
      {
        closed: true,
        points: [
          { x: 0.05, y: 0.05 },
          { x: 0.95, y: 0.1 },
          { x: 0.5, y: 0.9 },
        ],
      },
    ],
  },
  pixels: { mask: 'pixels', maskImage: 'kept', maskFeather: 40 },
  'area of a gradient': areaMask({
    kind: 'linear',
    line: { x1: 0.9, y1: 0.8, x2: 0.1, y2: 0.1 },
  }),
  'area, softened': {
    ...areaMask({ kind: 'radial', rect: RECT, feather: 50 }, { feather: 40 }),
    maskFeather: 40,
  },
};

const adjust = (values: FormValues): Step => ({
  id: 'adjust',
  toolId: 'layer:adjust',
  enabled: true,
  values: { brightness: 20, ...values },
});

const maskOf = (step: Step) =>
  Object.fromEntries(
    Object.entries(stepLayers(step)?.[0]?.props ?? {}).filter(([key]) =>
      key.startsWith('mask'),
    ),
  );

describe('a mask on a photo cropped close, the crop taken off again', () => {
  it.each(Object.entries(MASKS))('is what it was: %s', (_, values) => {
    const was = adjust(values);
    const back = reframeStep(reframeStep(was, CROP), UNCROP);
    expect(maskOf(back)).toEqual(maskOf(was));
  });

  it('is as soft on the crop as it was, in pixels', () => {
    const cropped = maskOf(reframeStep(adjust(MASKS.rect), CROP));
    expect((Number(cropped.maskFeather) * SMALL.height) / 100).toBeCloseTo(
      (40 * WHOLE_PHOTO.height) / 100,
      1,
    );
  });

  it('is as soft as the selection it is made of, one softened widely too', async () => {
    const area = {
      parts: [
        { op: 'add' as const, shape: { kind: 'rect' as const, rect: RECT } },
      ],
      feather: 40,
      invert: false,
    };
    const photo: PhotoDocument = { ...EMPTY, area: reframeArea(area, CROP) };
    const mask = await areaMaskFor(photo, {
      frame: SMALL,
      combine: async () => [],
      maskAsset: async () => null,
    });
    if (!mask) throw new Error('no mask');
    const made = maskOf(adjust(maskValues(mask)));
    expect((Number(made.maskFeather) * SMALL.height) / 100).toBeCloseTo(
      (40 * WHOLE_PHOTO.height) / 100,
      1,
    );
  });
});

describe('a vector mask as an area', () => {
  it('keeps a curve of two points, which holds an area as three do', () => {
    const leaf = [
      {
        closed: true,
        points: [
          { x: 0.2, y: 0.5, out: { x: 0.4, y: 0.1 }, in: { x: 0.4, y: 0.9 } },
          { x: 0.8, y: 0.5, out: { x: 0.6, y: 0.9 }, in: { x: 0.6, y: 0.1 } },
        ],
      },
    ];
    const step = adjust({ mask: 'path', maskPath: leaf, maskFeather: 0 });
    const photo = { ...EMPTY, steps: [step] };
    const mask = maskNow(photo, 'adjust');
    if (!mask || mask === 'brightness') throw new Error('no mask');
    const edit = maskEdit(
      photo,
      withStroke(mask, { hide: false, size: 3, points: [0.5, 0.5] }) ?? mask,
      'Paint',
    );
    const [made] = edit?.steps ?? [];
    expect(maskOf(made).maskSelection).toMatchObject({
      parts: [
        { shape: { kind: 'lasso', path: leaf } },
        { shape: { kind: 'paint' } },
      ],
    });
  });
});
