import type { Area, Rect } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  areaLooks,
  areaMaskFor,
  cropToRect,
  invertArea,
  nudgeArea,
  type PhotoDocument,
  readDocument,
  savedDocument,
  savedSnapshots,
  selectArea,
  settleOn,
  simpleAreaMask,
} from '../src';
import { add, after, EMPTY, layered } from './fixtures';

const PHOTO = { width: 6000, height: 4000 };

const rect = (value: Rect) => ({ kind: 'rect', rect: value }) as const;

/** The pixels of a rectangle on a picture. */
const px = (value: Rect, size: { width: number; height: number }) => ({
  x: value.x * size.width,
  y: value.y * size.height,
  width: value.width * size.width,
  height: value.height * size.height,
});

const boxOf = (area: Area | undefined): Rect => {
  const shape = area?.parts[0].shape;
  if (shape?.kind !== 'rect' && shape?.kind !== 'ellipse') {
    throw new Error('no box');
  }
  return shape.rect;
};

const selected = (value: Rect): PhotoDocument =>
  after(EMPTY, selectArea(EMPTY, rect(value)));

/** The photo with its crop's frame set, as the store applies an edit. */
function cropped(photo: PhotoDocument, area: Rect): PhotoDocument {
  const without = photo.steps.filter((step) => step.toolId !== 'layer:crop');
  const made = add({ ...photo, steps: without }, 'layer:crop', {
    values: { area, aspect: 'free' },
  });
  return settleOn(
    photo,
    {
      label: 'Crop',
      steps: made.steps,
      groups: made.groups,
      selection: made.selection,
      result: undefined,
    },
    PHOTO,
  );
}

describe('the selection as the canvas is cropped', () => {
  it('stays on the photo’s pixels, as the layers do', () => {
    const start = selected({ x: 0.5, y: 0.5, width: 0.1, height: 0.1 });
    const half = cropped(start, { x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
    expect(boxOf(half.area)).toEqual({
      x: 0.5,
      y: 0.5,
      width: 0.2,
      height: 0.2,
    });
  });

  it('is whole pixels still, cropped and uncropped, never rounded to a share', () => {
    const start = selected({
      x: 1001 / 6000,
      y: 777 / 4000,
      width: 1234 / 6000,
      height: 1 / 4000,
    });
    // A crop of 3 217 × 1 999 pixels, which no share of six places says.
    const area = {
      x: 433 / 6000,
      y: 211 / 4000,
      width: 3217 / 6000,
      height: 1999 / 4000,
    };
    const cut = cropped(start, area);
    const on = px(boxOf(cut.area), { width: 3217, height: 1999 });
    for (const [key, value] of Object.entries({
      x: 568,
      y: 566,
      width: 1234,
      height: 1,
    })) {
      expect(on[key as keyof Rect]).toBeCloseTo(value, 8);
    }
    const back = px(
      boxOf(cropped(cut, { x: 0, y: 0, width: 1, height: 1 }).area),
      PHOTO,
    );
    expect(back.x).toBeCloseTo(1001, 8);
    expect(back.width).toBeCloseTo(1234, 8);
  });

  it('is not moved twice by an edit that sets it (Crop to selection)', () => {
    const start = selected({ x: 0.5, y: 0.5, width: 0.25, height: 0.25 });
    const edit = cropToRect(start, PHOTO, boxOf(start.area), []);
    if (!edit) throw new Error('nothing to do');
    const cut = settleOn(start, edit, PHOTO);
    const kept = boxOf(cut.area);
    expect(kept.x).toBeCloseTo(0, 9);
    expect(kept.width).toBeCloseTo(1, 9);
  });

  it('is left as it is by an edit that crops nothing', () => {
    const start = selected({ x: 0.1, y: 0.1, width: 0.1, height: 0.1 });
    const { photo } = layered(start, 'layer:blur');
    const { steps, groups, selection } = photo;
    const next = settleOn(
      start,
      { label: 'Add', steps, groups, selection, result: undefined },
      PHOTO,
    );
    expect(next.area).toBe(start.area);
  });
});

describe('the selection in what is kept', () => {
  it('is there when the document is read again', () => {
    const start = selected({ x: -0.2, y: 0.1, width: 0.5, height: 0.5 });
    const kept = JSON.parse(JSON.stringify(savedDocument(start)));
    expect(readDocument(kept)).toEqual(start);
    // A document kept before had none, and a damaged one is none.
    const { area: _, ...before } = kept;
    expect(readDocument(before).area).toBeUndefined();
    expect(
      readDocument({ ...kept, area: { parts: 'x' } }).area,
    ).toBeUndefined();
  });

  it('is not in a snapshot', () => {
    const { steps, groups } = selected({ x: 0, y: 0, width: 0.5, height: 1 });
    const [first] = savedSnapshots([
      { id: 'a', name: 'A', at: 1, layers: { steps, groups } } as never,
    ]);
    expect(first.layers && 'area' in first.layers).toBe(false);
  });
});

describe('a selection past the picture as a mask', () => {
  const ports = {
    frame: PHOTO,
    combine: () => {
      throw new Error('no paths needed');
    },
    maskAsset: async () => 'pixels',
  };

  it('is that same box, and nothing when it is wholly off', async () => {
    const over = { x: -0.2, y: 0.1, width: 0.5, height: 0.5 };
    expect(await areaMaskFor(selected(over), ports)).toEqual({
      kind: 'rect',
      rect: over,
      feather: 0,
      invert: false,
    });
    const off = selected({ x: 1, y: 0, width: 0.5, height: 1 });
    expect(await areaMaskFor(off, ports)).toBeNull();
    // Everything but nothing is all of it.
    expect(await areaMaskFor(after(off, invertArea(off)), ports)).toMatchObject(
      {
        kind: 'rect',
        rect: { x: 0, y: 0, width: 1, height: 1 },
        invert: false,
      },
    );
  });

  it('is pixels when its edge is not smooth', async () => {
    const hard = after(
      EMPTY,
      selectArea(EMPTY, {
        kind: 'ellipse',
        antialias: false,
        rect: { x: 0, y: 0, width: 0.5, height: 0.5 },
      }),
    );
    expect(hard.area && simpleAreaMask(hard.area)).toBeNull();
    expect(await areaMaskFor(hard, ports)).toEqual({
      kind: 'pixels',
      assetId: 'pixels',
    });
  });
});

describe('a selection pushed by the arrow keys', () => {
  /** Two shapes that touch: a rectangle, and a lasso along its right side. */
  const touching = (width: number) => {
    const edge = 1013 / width;
    const one = selected({ x: 0.01, y: 0.1, width: edge - 0.01, height: 0.5 });
    return after(
      one,
      selectArea(
        one,
        {
          kind: 'lasso',
          path: [
            {
              closed: true,
              points: [
                { x: edge, y: 0.1 },
                { x: 0.5, y: 0.1 },
                { x: 0.5, y: 0.6 },
                { x: edge, y: 0.6 },
              ],
            },
          ],
        },
        'add',
      ),
    );
  };

  it('keeps its shapes together however many times: counted from where it was', () => {
    for (const width of [6000, 8700, 11600]) {
      const frame = { width, height: 4000 };
      const start = touching(width);
      const from = start.area as Area;
      let now = start;
      for (let i = 1; i <= 100; i++) {
        now = after(now, nudgeArea(now, from, { x: i, y: 0 }, frame));
      }
      const [box, lasso] = now.area?.parts ?? [];
      if (box.shape.kind !== 'rect' || lasso.shape.kind !== 'lasso') {
        throw new Error('other shapes');
      }
      const right = (box.shape.rect.x + box.shape.rect.width) * width;
      const left = lasso.shape.path[0].points[0].x * width;
      expect(right).toBeCloseTo(1113, 6);
      expect(Math.abs(left - right)).toBeLessThan(0.1);
    }
  });

  it('is one undo while the key is held, and back where it was at none', () => {
    const start = selected({ x: 0.1, y: 0.1, width: 0.1, height: 0.1 });
    const from = start.area as Area;
    const one = nudgeArea(start, from, { x: 1, y: 0 }, PHOTO);
    const two = nudgeArea(after(start, one), from, { x: 2, y: 0 }, PHOTO);
    expect(one?.key).toBeTruthy();
    expect(two?.key).toBe(one?.key);
    const pushed = after(start, one);
    expect(
      after(pushed, nudgeArea(pushed, from, { x: 0, y: 0 }, PHOTO)).area,
    ).toEqual(from);
    expect(nudgeArea(EMPTY, from, { x: 1, y: 0 }, PHOTO)).toBeNull();
  });
});

describe('what a selection looks at', () => {
  const color = {
    kind: 'color',
    x: 0.5,
    y: 0.5,
    tolerance: 20,
    contiguous: true,
  } as const;

  it('is nothing for outlines, whatever the layers are', () => {
    const start = selected({ x: 0, y: 0, width: 0.5, height: 0.5 });
    const { photo } = layered(start, 'layer:blur');
    const area = start.area as Area;
    expect(areaLooks(photo, area)).toEqual(areaLooks(start, area));
  });

  it('is the picture up to the step it was selected on, with its values now', () => {
    const { photo, id } = layered(EMPTY, 'layer:adjust', {
      values: { exposure: 10 },
    });
    const start = after(photo, selectArea(photo, color));
    const area = start.area as Area;
    const before = JSON.stringify(areaLooks(start, area));
    // A layer over it changes nothing it looks at.
    const over = layered(start, 'layer:blur').photo;
    expect(JSON.stringify(areaLooks(over, area))).toBe(before);
    // The step's own value does.
    const set = {
      ...start,
      steps: start.steps.map((step) =>
        step.id === id
          ? { ...step, values: { ...step.values, exposure: 20 } }
          : step,
      ),
    };
    expect(JSON.stringify(areaLooks(set, area))).not.toBe(before);
  });
});
