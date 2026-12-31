import { describe, expect, it } from 'vitest';

import {
  areaAssets,
  areaUsesModel,
  isOutlineArea,
  isOwnMask,
  isVectorArea,
  newAreaModify,
  normalizeArea,
  normalizeAreaModify,
} from '../../../src/core/area/area';
import { assetRefs, isHeavyLayer, layerReads } from '../../../src/layers/refs';
import { selectColor } from '../../../src/render/mask/select-color';
import { normalizeValue, prop } from '../../../src/schema';

/** A width × height picture, each pixel's color from `at(x, y)`. */
function picture(
  width: number,
  height: number,
  at: (x: number, y: number) => [number, number, number],
) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data.set([...at(x, y), 255], (y * width + x) * 4);
    }
  }
  return data;
}

/** The chosen pixels as rows of # and . */
const rows = (mask: Uint8ClampedArray, width: number) => {
  const out: string[] = [];
  for (let i = 0; i < mask.length / 4; i += width) {
    let row = '';
    for (let x = 0; x < width; x++) row += mask[(i + x) * 4 + 3] ? '#' : '.';
    out.push(row);
  }
  return out;
};

const RED: [number, number, number] = [250, 10, 10];
const BLUE: [number, number, number] = [10, 10, 250];

describe('the magic wand', () => {
  // Red on the left and right, a blue wall between them.
  const data = picture(5, 2, (x) => (x === 2 ? BLUE : RED));

  it('takes only the pixels joined to the one picked', () => {
    expect(
      rows(
        selectColor(data, 5, 2, {
          x: 0,
          y: 0,
          tolerance: 32,
          contiguous: true,
        }),
        5,
      ),
    ).toEqual(['##...', '##...']);
  });

  it('takes every pixel like it when not contiguous', () => {
    expect(
      rows(
        selectColor(data, 5, 2, {
          x: 0,
          y: 0,
          tolerance: 32,
          contiguous: false,
        }),
        5,
      ),
    ).toEqual(['##.##', '##.##']);
  });

  it('reaches as far as the tolerance', () => {
    const shades = picture(4, 1, (x) => [100 + x * 20, 0, 0]);
    expect(
      rows(
        selectColor(shades, 4, 1, {
          x: 0,
          y: 0,
          tolerance: 20,
          contiguous: true,
        }),
        4,
      ),
    ).toEqual(['##..']);
    expect(
      rows(
        selectColor(shades, 4, 1, {
          x: 0,
          y: 0,
          tolerance: 255,
          contiguous: true,
        }),
        4,
      ),
    ).toEqual(['####']);
  });
});

describe('the area model', () => {
  it('reads a stored area once, and another put in its place anew', () => {
    const raw = {
      parts: [
        {
          shape: { kind: 'paint', strokes: [{ size: 6, points: [0.1, 0.2] }] },
        },
      ],
    };
    expect(normalizeArea(raw)).not.toBeNull();
    expect(normalizeArea(raw)).toBe(normalizeArea(raw));
    const other = { ...raw, feather: 3 };
    expect(normalizeArea(other)).toEqual({ ...normalizeArea(raw), feather: 3 });
  });

  it('gives a change one box of the picture, never past it, and keeps it where a crop leaves it', () => {
    const past = {
      kind: 'refine',
      radius: 2,
      smooth: 0,
      contrast: 0,
      shift: 0,
      within: { x: 0.8, y: -0.2, width: 0.5, height: 0.4 },
    };
    expect(newAreaModify(past)).toMatchObject({
      within: { x: 0.5, y: 0, width: 0.5, height: 0.4 },
    });
    expect(normalizeAreaModify(past)).toEqual(past);
    // A box over everything, or none, changes the whole selection; on a
    // picture cropped inside its box, it is a part of the photo still.
    const all = {
      kind: 'expand',
      amount: 1,
      within: { x: -1, y: -0.5, width: 3, height: 2 },
    };
    expect(newAreaModify(all)).toEqual({ kind: 'expand', amount: 1 });
    expect(normalizeAreaModify(all)).toEqual(all);
    expect(newAreaModify({ ...all, within: 'roof' })).toEqual({
      kind: 'expand',
      amount: 1,
    });
  });

  it('keeps what is valid and drops the rest', () => {
    const area = normalizeArea({
      parts: [
        {
          op: 'add',
          shape: { kind: 'rect', rect: { x: -1, y: 0, width: 2, height: 0.5 } },
        },
        {
          op: 'nope',
          shape: {
            kind: 'ellipse',
            rect: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
          },
        },
        {
          op: 'subtract',
          shape: {
            kind: 'lasso',
            path: [
              {
                closed: false,
                points: [
                  { x: 0, y: 0 },
                  { x: 1, y: 0 },
                ],
              },
            ],
          },
        },
        { op: 'subtract', shape: { kind: 'unknown' } },
      ],
      feather: -9,
      invert: 'yes',
    });
    expect(area).toEqual({
      parts: [
        {
          op: 'add',
          shape: { kind: 'rect', rect: { x: -1, y: 0, width: 2, height: 0.5 } },
        },
        {
          op: 'add',
          shape: {
            kind: 'ellipse',
            rect: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
          },
        },
      ],
      feather: 0,
      invert: false,
    });
    expect(normalizeArea({ parts: [] })).toBeNull();
    // Softer than one is given (50): a crop left it a larger share.
    expect(
      normalizeArea({ parts: [{ shape: { kind: 'sky' } }], feather: 80 }),
    ).toMatchObject({ feather: 80 });
  });

  it('keeps a rectangle or ellipse past the picture as it was drawn', () => {
    // Partly off, larger than the picture, wholly off it, a pixel thin.
    const boxes = [
      { x: -0.2, y: 0.1, width: 0.5, height: 0.5 },
      { x: -0.5, y: -0.5, width: 2, height: 2 },
      { x: 1.5, y: 0, width: 0.5, height: 0.5 },
      { x: 0.99999, y: 0.5, width: 1 / 8100, height: 0.2 },
    ];
    for (const kind of ['rect', 'ellipse'] as const) {
      for (const rect of boxes) {
        const area = normalizeArea({
          parts: [{ op: 'add', shape: { kind, rect } }],
        });
        expect(area?.parts[0].shape).toEqual({ kind, rect });
      }
    }
    // As an agent may send it: never flat.
    const flat = normalizeArea({
      parts: [
        {
          op: 'add',
          shape: { kind: 'rect', rect: { x: 0, y: 0, width: -1, height: 0 } },
        },
      ],
    });
    expect(flat?.parts[0].shape).toEqual({
      kind: 'rect',
      rect: { x: 0, y: 0, width: 1 / 16384, height: 1 / 16384 },
    });
  });

  it('keeps a shape drawn without a smooth edge so: outlines still, but no vector path', () => {
    const lasso = {
      kind: 'lasso',
      antialias: false,
      path: [
        {
          closed: true,
          points: [
            { x: 0, y: 0 },
            { x: 1, y: 0 },
            { x: 0, y: 1 },
          ],
        },
      ],
    };
    const hard = normalizeArea({ parts: [{ op: 'add', shape: lasso }] });
    expect(hard?.parts[0].shape).toEqual(lasso);
    expect(hard && isOutlineArea(hard)).toBe(true);
    expect(hard && isVectorArea(hard)).toBe(false);
    // Smooth is what a shape is unless it says so, as before; a rectangle has none.
    const smooth = normalizeArea({
      parts: [
        { op: 'add', shape: { ...lasso, antialias: true } },
        {
          op: 'add',
          shape: {
            kind: 'rect',
            antialias: false,
            rect: { x: 0, y: 0, width: 1, height: 1 },
          },
        },
      ],
    });
    for (const part of smooth?.parts ?? []) {
      expect('antialias' in part.shape).toBe(false);
    }
    expect(smooth && isVectorArea(smooth)).toBe(true);
    // Inside an earlier selection too.
    const kept = normalizeArea({
      parts: [{ op: 'add', shape: { kind: 'area', area: hard } }],
    });
    expect(kept && isOutlineArea(kept)).toBe(true);
    expect(kept && isVectorArea(kept)).toBe(false);
  });

  it('says whether it is all outlines', () => {
    const rect = {
      op: 'add',
      shape: { kind: 'rect', rect: { x: 0, y: 0, width: 1, height: 1 } },
    };
    const outlines = normalizeArea({ parts: [rect] });
    const subject = normalizeArea({
      parts: [rect, { op: 'add', shape: { kind: 'subject' } }],
    });
    const soft = normalizeArea({
      parts: [
        {
          op: 'add',
          shape: { kind: 'area', area: { parts: [rect], feather: 5 } },
        },
      ],
    });
    expect(outlines && isVectorArea(outlines)).toBe(true);
    expect(subject && isVectorArea(subject)).toBe(false);
    expect(soft && isVectorArea(soft)).toBe(false);
  });
});

describe('gradients in an area, and an area as a live mask', () => {
  it('keeps a linear and a radial gradient, soft, reaching past the edges', () => {
    const area = normalizeArea({
      parts: [
        {
          op: 'add',
          shape: { kind: 'linear', line: { x1: 0.5, y1: 0, x2: 0.5, y2: 9 } },
        },
        {
          op: 'subtract',
          shape: {
            kind: 'radial',
            rect: { x: -2.5, y: 0.2, width: 6, height: 0.4 },
            feather: 140,
          },
        },
        {
          op: 'add',
          shape: {
            kind: 'linear',
            line: { x1: 0.2, y1: 0.2, x2: 0.2, y2: 0.2 },
          },
        },
      ],
    });
    expect(area?.parts).toEqual([
      {
        op: 'add',
        shape: { kind: 'linear', line: { x1: 0.5, y1: 0, x2: 0.5, y2: 9 } },
      },
      {
        op: 'subtract',
        shape: {
          kind: 'radial',
          rect: { x: -2.5, y: 0.2, width: 6, height: 0.4 },
          feather: 100,
        },
      },
    ]);
    // Soft, so no vector path.
    expect(isVectorArea(area as never)).toBe(false);
  });

  it('says when it runs a model, and which assets it draws', () => {
    const subject = normalizeArea({
      parts: [
        {
          op: 'add',
          shape: { kind: 'radial', rect: { x: 0, y: 0, width: 1, height: 1 } },
        },
        {
          op: 'intersect',
          shape: {
            kind: 'area',
            area: { parts: [{ shape: { kind: 'subject' } }] },
          },
        },
        { op: 'add', shape: { kind: 'pixels', asset: 'asset-1' } },
      ],
    });
    expect(areaUsesModel(subject)).toBe(true);
    expect(
      areaUsesModel(
        normalizeArea({
          parts: [
            {
              shape: {
                kind: 'paint',
                strokes: [{ points: [0.5, 0.5], size: 5 }],
              },
            },
          ],
        }),
      ),
    ).toBe(false);
    expect(areaAssets(subject)).toEqual(['asset-1']);
    const layer = (maskSelection: unknown) => ({
      id: 'a',
      kind: 'adjust',
      props: { mask: 'area', maskSelection },
    });
    expect(isHeavyLayer(layer(subject))).toBe(true);
    expect(
      isHeavyLayer(
        layer(
          normalizeArea({
            parts: [
              {
                shape: {
                  kind: 'radial',
                  rect: { x: 0, y: 0, width: 1, height: 1 },
                },
              },
            ],
          }),
        ),
      ),
    ).toBe(false);
    expect(assetRefs([layer(subject)])).toEqual(['asset-1']);
  });

  it('as a live mask, names the layers it draws or samples, for the step to carry (RT-44)', () => {
    const maskSelection = normalizeArea({
      parts: [
        { op: 'add', shape: { kind: 'layer', id: 'logo' } },
        {
          op: 'subtract',
          shape: {
            kind: 'area',
            area: { parts: [{ shape: { kind: 'subject', from: 'photo' } }] },
          },
        },
      ],
      modify: [{ kind: 'grow', tolerance: 10, from: 'sky' }],
    });
    expect(
      layerReads({
        id: 'a',
        kind: 'adjust',
        props: { mask: 'area', maskSelection },
      }),
    ).toEqual(['logo', 'photo', 'sky']);
    // Not when the area isn't its mask.
    expect(
      layerReads({
        id: 'a',
        kind: 'adjust',
        props: { mask: 'none', maskSelection },
      }),
    ).toEqual([]);
  });

  it('is kept as an area prop, null when nothing of it reads', () => {
    const spec = prop.area({ label: 'Area', default: null });
    expect(normalizeValue(spec, { parts: [] })).toBeNull();
    expect(
      normalizeValue(spec, {
        parts: [
          {
            shape: {
              kind: 'radial',
              rect: { x: 0, y: 0, width: 1, height: 1 },
            },
          },
        ],
      }),
    ).toMatchObject({
      parts: [{ op: 'add', shape: { kind: 'radial', feather: 50 } }],
    });
  });
});

describe('a layer’s own mask', () => {
  const kept = (stays: boolean) => ({
    mask: 'area',
    maskSelection: normalizeArea({
      parts: [
        {
          op: 'add',
          shape: { kind: 'pixels', asset: 'a', ...(stays ? { stays } : {}) },
        },
      ],
      feather: 0,
      invert: false,
    }),
  });

  it('is drawn on it, or kept with it', () => {
    expect(isOwnMask({ mask: 'rect' })).toBe(true);
    expect(isOwnMask({ mask: 'brush' })).toBe(true);
    expect(isOwnMask(kept(false))).toBe(true);
  });

  it('is not one by another layer, by what is in the photo, or of the photo under it', () => {
    expect(isOwnMask({ mask: 'none' })).toBe(false);
    expect(isOwnMask({ mask: 'layer', maskLayer: 'b' })).toBe(false);
    expect(isOwnMask({ mask: 'subject' })).toBe(false);
    expect(isOwnMask(kept(true))).toBe(false);
  });
});
