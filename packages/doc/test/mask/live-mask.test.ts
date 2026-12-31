import type { AreaShape } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  changeMaskPart,
  documentAssets,
  jobOf,
  liveMaskFromSelection,
  liveMaskOf,
  maskNow,
  maskRows,
  maskShape,
  modifyMask,
  type PhotoDocument,
  removeGroup,
  resizeCanvas,
  selectArea,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const RADIAL: AreaShape = {
  kind: 'radial',
  rect: { x: 0.2, y: 0.2, width: 0.6, height: 0.6 },
  feather: 40,
};
const SHADOWS: AreaShape = {
  kind: 'range',
  select: 'luminance',
  colors: [],
  fuzziness: 40,
  low: 0,
  high: 30,
  upTo: 'somewhere',
};

/** The parts of a layer's mask as its list has them, whatever kind of mask it is kept as. */
function rowsOf(photo: PhotoDocument, id: string) {
  const mask = maskNow(photo, id);
  if (!mask || mask === 'brightness') throw new Error('No parts.');
  return maskRows(mask);
}

describe('live masks', () => {
  const brighter = layered(EMPTY, 'layer:adjust', {
    values: { exposure: 1, mask: 'rect', maskFeather: 10, maskInvert: true },
  });

  it('builds a mask of parts: added, taken away, intersected', () => {
    const { photo, id } = brighter;
    const first = maskShape(photo, id, RADIAL, 'replace');
    expect(first?.label).toBe('Mask');
    const one = after(photo, first);
    const step = one.steps.find((each) => each.id === id);
    // What it had goes, its soft edge and inversion too.
    expect(step?.values).toMatchObject({
      mask: 'area',
      maskFeather: 0,
      maskInvert: false,
    });
    const two = after(one, maskShape(one, id, SHADOWS, 'subtract'));
    const mask = liveMaskOf(two, id);
    expect(mask?.parts.map((part) => [part.op, part.shape.kind])).toEqual([
      ['add', 'radial'],
      ['subtract', 'range'],
    ]);
    // What it looks at is the layer's own picture, not where it was sampled.
    expect(mask?.parts[1].shape).not.toHaveProperty('upTo');
    const replaced = after(two, maskShape(two, id, RADIAL, 'replace'));
    expect(liveMaskOf(replaced, id)?.parts).toHaveLength(1);
  });

  it('keeps another layer’s shape, following it; refuses its own, one not there, and a missing layer (RT-44)', () => {
    const { photo, id } = brighter;
    const logo = layered(photo, 'layer:shape');
    const one = after(
      logo.photo,
      maskShape(logo.photo, id, { kind: 'layer', id: logo.id }, 'replace'),
    );
    expect(rowsOf(one, id)).toMatchObject([
      { op: 'add', shape: { kind: 'layer', id: logo.id } },
    ]);
    expect(maskShape(logo.photo, id, { kind: 'layer', id })).toBeNull();
    expect(maskShape(photo, id, { kind: 'layer', id: 'x' })).toBeNull();
    expect(maskShape(photo, 'nothing', RADIAL)).toBeNull();
  });

  it('names the layers it follows for the worker, and still names one deleted, so the step shows it is missing (RT-44)', () => {
    const { photo, id } = brighter;
    const logo = layered(photo, 'layer:shape');
    const one = after(
      logo.photo,
      maskShape(logo.photo, id, { kind: 'layer', id: logo.id }, 'replace'),
    );
    const masked = one.steps.find((step) => step.id === id);
    if (!masked) throw new Error('No masked step.');
    expect(Object.keys(jobOf(one, masked).clips ?? {})).toEqual([logo.id]);
    const group = logo.photo.steps.find((step) => step.id === logo.id)
      ?.groupId as string;
    const gone = after(one, removeGroup(one, group));
    const step = gone.steps.find((each) => each.id === id);
    if (!step) throw new Error('No masked step.');
    // The mask still names it (never quietly another mask), and the step
    // carries nothing for it: the worker's mask finds it missing.
    expect(rowsOf(gone, id)).toMatchObject([
      { shape: { kind: 'layer', id: logo.id } },
    ]);
    expect(jobOf(gone, step).clips?.[logo.id]).toBeUndefined();
  });

  it('adds to what showed of a mask of another kind, softened and inverted', () => {
    const { photo, id } = brighter;
    const two = after(photo, maskShape(photo, id, SHADOWS, 'add'));
    // What shows of it is a rectangle taken from all of the picture.
    expect(
      rowsOf(two, id).map(({ op, shape, soft }) => [op, shape.kind, soft]),
    ).toEqual([
      ['subtract', 'rect', 10],
      ['add', 'range', 0],
    ]);
  });

  it('refines its edge in one box only, looking at the layer’s own picture', () => {
    const { photo, id } = layered(EMPTY, 'layer:adjust', {
      values: { exposure: 1 },
    });
    expect(
      modifyMask(photo, id, { kind: 'expand', amount: 1 }),
      'no mask yet',
    ).toBeNull();
    const one = after(photo, maskShape(photo, id, { kind: 'sky' }));
    const roof = { x: 0.1, y: 0.3, width: 0.4, height: 0.2 };
    const edit = modifyMask(one, id, {
      kind: 'refine',
      radius: 0.5,
      smooth: 0,
      contrast: 20,
      shift: 0,
      upTo: 'somewhere',
      within: roof,
    });
    expect(edit?.label).toBe('Refine mask edge');
    const two = after(one, edit);
    const trees = { x: 0.5, y: 0.2, width: 0.5, height: 0.4 };
    const three = after(
      two,
      modifyMask(two, id, {
        kind: 'refine',
        radius: 3,
        smooth: 0,
        contrast: 0,
        shift: 0,
        within: trees,
      }),
    );
    const [sky, edge, ...more] = rowsOf(three, id);
    expect(more).toEqual([]);
    expect(sky).toMatchObject({ op: 'add', shape: { kind: 'sky' } });
    const { modify } = (edge.shape as Extract<AreaShape, { kind: 'area' }>)
      .area;
    expect(modify).toEqual([
      expect.objectContaining({ radius: 0.5, within: roof }),
      expect.objectContaining({ radius: 3, within: trees }),
    ]);
    expect(modify?.[0]).not.toHaveProperty('upTo');
  });

  it('changes, and takes out, a part; the mask goes with the last', () => {
    const { photo, id } = brighter;
    const one = after(photo, maskShape(photo, id, RADIAL, 'replace'));
    const two = after(one, maskShape(one, id, SHADOWS, 'subtract'));
    const changed = changeMaskPart(two, id, 1, { op: 'intersect' });
    expect(changed?.key).toBe(`mask-part:${id}:1`);
    const three = after(two, changed);
    expect(liveMaskOf(three, id)?.parts[1].op).toBe('intersect');
    expect(changeMaskPart(three, id, 1, { op: 'intersect' })).toBeNull();
    expect(changeMaskPart(three, id, 5, null)).toBeNull();
    const fewer = after(three, changeMaskPart(three, id, 0, null));
    expect(liveMaskOf(fewer, id)?.parts).toHaveLength(1);
    const none = after(fewer, changeMaskPart(fewer, id, 0, null));
    expect(none.steps.find((each) => each.id === id)?.values.mask).toBe('none');
  });

  it('takes the selection as its shapes', () => {
    const { photo, id } = brighter;
    const selected = after(photo, selectArea(photo, RADIAL));
    const both = after(selected, selectArea(selected, SHADOWS, 'intersect'));
    const masked = after(both, liveMaskFromSelection(both, id));
    expect(liveMaskOf(masked, id)?.parts.map((part) => part.op)).toEqual([
      'add',
      'intersect',
    ]);
    expect(liveMaskFromSelection(photo, id)).toBeNull();
  });

  it('keeps its pixels when the canvas grows, and its assets are the document’s', () => {
    const { photo, id } = brighter;
    const one = after(photo, maskShape(photo, id, RADIAL, 'replace'));
    const withPixels = after(
      one,
      maskShape(one, id, { kind: 'pixels', asset: 'asset-7' }, 'add'),
    );
    expect(documentAssets(withPixels)).toContain('asset-7');
    const grown = after(
      withPixels,
      resizeCanvas(
        withPixels,
        { width: 100, height: 100 },
        { width: 200, height: 100, anchor: 'left' },
      ),
    );
    expect(liveMaskOf(grown, id)?.parts[0].shape).toMatchObject({
      kind: 'radial',
      rect: { x: 0.1, width: 0.3 },
    });
  });
});

describe('what a live mask’s shapes look at (RT-35)', () => {
  const BOX = { x: 0.2, y: 0.2, width: 0.5, height: 0.5 };
  const OBJECT: AreaShape = { kind: 'object', rect: BOX };
  const image = layered(EMPTY, 'layer:image');
  const shapesOf = (photo: Parameters<typeof liveMaskOf>[0], id: string) =>
    liveMaskOf(photo, id)?.parts.map((part) => part.shape);

  it('on a layer that draws something, what it draws: Photoshop’s current layer', () => {
    const { photo, id } = image;
    const one = after(photo, maskShape(photo, id, OBJECT));
    expect(shapesOf(one, id)).toEqual([{ ...OBJECT, from: id }]);
    // Named as the layer itself: the same.
    const named = after(
      photo,
      maskShape(photo, id, { kind: 'subject', from: id }),
    );
    expect(shapesOf(named, id)).toEqual([{ kind: 'subject', from: id }]);
  });

  it('all the layers under it when asked (Sample All Layers), or one other layer as it is now (RT-44)', () => {
    const { photo, id } = image;
    const all = after(
      photo,
      maskShape(photo, id, OBJECT, 'add', { sampleAll: true }),
    );
    expect(shapesOf(all, id)).toEqual([OBJECT]);
    // Another layer, drawn alone whenever it changes.
    const sky = layered(photo, 'layer:shape');
    const other = after(
      sky.photo,
      maskShape(sky.photo, id, { ...OBJECT, from: sky.id }),
    );
    expect(shapesOf(other, id)).toEqual([{ ...OBJECT, from: sky.id }]);
    // A layer that isn't there: refused.
    expect(maskShape(photo, id, { ...OBJECT, from: 'elsewhere' })).toBeNull();
  });

  it('on an adjustment, which draws nothing of its own, what it changes', () => {
    const { photo, id } = layered(EMPTY, 'layer:adjust', {
      values: { exposure: 1 },
    });
    const one = after(photo, maskShape(photo, id, OBJECT));
    expect(shapesOf(one, id)).toEqual([OBJECT]);
  });

  it('on a layer with things on it, what they draw, named by its board’s step', () => {
    const { photo } = image;
    const board = photo.steps.find((step) => step.toolId === 'layer:board');
    const groupId = board?.groupId as string;
    const one = after(photo, maskShape(photo, groupId, { kind: 'subject' }));
    expect(shapesOf(one, groupId)).toEqual([
      { kind: 'subject', from: board?.id },
    ]);
    // A layer with nothing on it draws nothing: what shows under it.
    const lone = layered(EMPTY, 'layer:board');
    const bare = after(
      lone.photo,
      maskShape(lone.photo, lone.id, { kind: 'subject' }),
    );
    expect(shapesOf(bare, lone.id)).toEqual([{ kind: 'subject' }]);
  });

  it('keeps what a part looks at when it changes, and the selection’s when sampled from the layer', () => {
    const { photo, id } = image;
    const one = after(photo, maskShape(photo, id, OBJECT));
    const moved = { ...BOX, x: 0.3 };
    const two = after(
      one,
      changeMaskPart(one, id, 0, {
        shape: { kind: 'object', rect: moved, from: id },
      }),
    );
    expect(shapesOf(two, id)).toEqual([
      { kind: 'object', rect: moved, from: id },
    ]);
    const selected = after(
      photo,
      selectArea(photo, { kind: 'subject', from: id }),
    );
    // Another layer's sky and shape stay that layer's, following it (RT-44:
    // Photoshop bakes a mask from a selection; this one follows).
    const logo = layered(selected, 'layer:shape');
    const both = after(
      logo.photo,
      selectArea(
        logo.photo,
        { kind: 'sky', from: logo.id, upTo: 'then' },
        'add',
      ),
    );
    const three = after(
      both,
      selectArea(both, { kind: 'layer', id: logo.id }, 'subtract'),
    );
    const masked = after(three, liveMaskFromSelection(three, id));
    expect(shapesOf(masked, id)).toEqual([
      { kind: 'subject', from: id },
      { kind: 'sky', from: logo.id },
      { kind: 'layer', id: logo.id },
    ]);
    // One naming a layer that isn't there makes no mask, never part of one.
    const stale = after(
      selected,
      selectArea(selected, { kind: 'sky', from: 'elsewhere' }, 'add'),
    );
    expect(liveMaskFromSelection(stale, id)).toBeNull();
  });
});
