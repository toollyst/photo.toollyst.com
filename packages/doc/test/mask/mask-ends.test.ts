import {
  type Area,
  type AreaJob,
  type AreaShape,
  type FormValues,
  getLayerSpec,
  layerKindOf,
} from '@photo/engine';
import { layerTools } from '@photo/engine-tools';
import { describe, expect, it } from 'vitest';

import {
  changeMask,
  drawnArea,
  emptied,
  isFlowProblem,
  jobsOf,
  layerMaskId,
  type MaskNow,
  maskArea,
  maskNow,
  maskPartFlow,
  maskRows,
  maskTarget,
  type PhotoDocument,
  type PhotoPorts,
  selectionPartFlow,
  withoutRow,
  withPart,
  withRow,
  withStroke,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

/*
 * The ends of a mask's values, and every kind of layer there is: nothing a
 * hand does on one leaves a layer that can't be drawn. What can't be done
 * leaves the document as it is, with why.
 */

const RECT = { x: 0.2, y: 0.1, width: 0.5, height: 0.6 };

const AREA: Area = {
  parts: [
    { op: 'add', shape: { kind: 'ellipse', rect: RECT } },
    {
      op: 'subtract',
      shape: { kind: 'linear', line: { x1: 0.1, y1: 0, x2: 0.4, y2: 1 } },
    },
  ],
  feather: 3,
  invert: true,
};

const STROKES = [{ erase: false, size: 20, points: [0.2, 0.2, 0.6, 0.5] }];

/** A mask of every kind, as one kept from before. */
const KINDS: Record<string, FormValues> = {
  none: { mask: 'none' },
  rect: { mask: 'rect', maskArea: RECT, maskFeather: 5 },
  ellipse: { mask: 'ellipse', maskArea: RECT, maskFeather: 0 },
  linear: {
    mask: 'linear',
    maskLine: { x1: 0.1, y1: 0.2, x2: 0.7, y2: 0.8 },
    maskFeather: 0,
  },
  subject: { mask: 'subject', maskFeather: 1 },
  background: { mask: 'background', maskFeather: 0 },
  brush: { mask: 'brush', maskStrokes: STROKES, maskFeather: 2 },
  clipping: { mask: 'layer', maskLayer: 'other', maskFeather: 0 },
  vector: {
    mask: 'path',
    maskPath: [
      {
        closed: true,
        points: [
          { x: 0.1, y: 0.1 },
          { x: 0.9, y: 0.1 },
          { x: 0.5, y: 0.9 },
        ],
      },
    ],
    maskFeather: 0,
  },
  pixels: { mask: 'pixels', maskImage: 'kept', maskFeather: 4 },
  area: { mask: 'area', maskSelection: AREA, maskFeather: 0 },
};

/** The same, and each of them inverted. */
const EVERY = Object.entries(KINDS).flatMap(
  ([name, values]): (readonly [string, FormValues])[] =>
    name === 'none'
      ? [[name, values] as const]
      : [
          [name, values] as const,
          [`${name}, inverted`, { ...values, maskInvert: true }] as const,
        ],
);

const adjust = (values: FormValues, more = {}): PhotoDocument => ({
  ...EMPTY,
  selection: { kind: 'step', stepId: 'adjust' },
  steps: [
    {
      id: 'other',
      toolId: 'layer:shape',
      enabled: true,
      values: { shape: 'ellipse' },
    },
    {
      id: 'adjust',
      toolId: 'layer:adjust',
      enabled: true,
      values: { exposure: 20, ...values },
      ...more,
    },
  ],
});

const maskOf = (photo: PhotoDocument, id = 'adjust'): MaskNow => {
  const mask = maskNow(photo, id);
  if (!mask || mask === 'brightness') throw new Error('no mask');
  return mask;
};

/** The mask as the worker is given it. */
const drawn = (photo: PhotoDocument) =>
  jobsOf(photo).find(({ id }) => id === 'adjust')?.layers[0].props ?? {};

/** What a mask draws, however it is kept: its parts, its edge and its turn. */
const picture = (photo: PhotoDocument) => {
  const mask = maskOf(photo);
  return { off: mask.off, area: maskArea(mask), is: mask.is };
};

const changed = (
  photo: PhotoDocument,
  change: (mask: MaskNow) => MaskNow | null,
  id = 'adjust',
) => after(photo, changeMask(photo, id, change, 'Change mask'));

const STROKE = { hide: false, size: 12, points: [0.5, 0.5] };

/** A window that keeps what it is asked for as a file each. */
const keeping = (answer: string | null = 'made') => {
  const asked: AreaJob[] = [];
  const ports = {
    frame: { width: 6000, height: 4000 },
    maskAsset: async (job: AreaJob) => {
      asked.push(job);
      return answer && { assetId: answer, bounds: RECT };
    },
    answer: async () => null,
  } as unknown as PhotoPorts;
  return { asked, ports };
};

describe('a mask of every kind from before', () => {
  it.each(EVERY)(
    'painted on and the paint taken out, it is as it was: %s',
    (_, values) => {
      const photo = adjust(values);
      for (const hide of [false, true]) {
        const painted = changed(photo, (mask) =>
          withStroke(mask, { ...STROKE, hide }),
        );
        const rows = maskRows(maskOf(painted));
        const brush = rows.at(-1);
        if (brush?.role !== 'brush') throw new Error('no brush');
        expect(rows).toHaveLength(maskRows(maskOf(photo)).length + 1);
        const back = changed(painted, (mask) => withoutRow(mask, brush));
        expect(picture(back)).toEqual(picture(photo));
        // One with nothing to say of its soft edge is as it was written, too.
        if (values.mask === 'none') expect(drawn(back).mask).toBe('none');
      }
    },
  );

  it.each(EVERY)('only looked at, it stays as it is: %s', (_, values) => {
    const photo = adjust(values);
    const was = structuredClone(photo);
    maskRows(maskOf(photo));
    expect(layerMaskId(photo, 'adjust')).toBe('adjust');
    expect(maskTarget(photo)).toBe('adjust');
    expect(photo).toEqual(was);
    expect(changeMask(photo, 'adjust', () => null, 'Change mask')).toBeNull();
  });

  it.each(EVERY.slice(1))(
    'off, it is as without a mask, and on again as it was: %s',
    (_, values) => {
      const photo = adjust(values);
      const off = changed(photo, (mask) => ({ ...mask, off: true }));
      expect(drawn(off).mask).toBe('none');
      const on = changed(off, (mask) => ({ ...mask, off: false }));
      expect(on.steps).toEqual(photo.steps);
    },
  );
});

describe('the ends of a mask', () => {
  it('without a part, or with none on, all of the layer shows', () => {
    const photo = adjust(KINDS.area);
    const none = changed(photo, emptied);
    expect(drawn(none).mask).toBe('none');
    let each = photo;
    for (let rows = 3; maskRows(maskOf(each)).length; rows--) {
      // Two parts and the soft edge over them, which goes with the last.
      expect(maskRows(maskOf(each)).length).toBeLessThanOrEqual(rows);
      each = changed(each, (mask) => withoutRow(mask, maskRows(mask)[0]));
    }
    expect(drawn(each)).toEqual(drawn(none));
    let off = photo;
    for (const row of maskRows(maskOf(photo))) {
      off = changed(off, (mask) => withRow(mask, row, { off: true }));
    }
    expect(drawn(off).mask).toBe('none');
  });

  it.each([
    ['1 px', { x: 0.5, y: 0.5, width: 1 / 6000, height: 1 / 4000 }],
    ['outside the photo', { x: 1.4, y: -2, width: 0.3, height: 0.3 }],
    ['over all its sides', { x: -3, y: -3, width: 9, height: 9 }],
  ])('a part %s is kept as it is, and drawn as one', (_, rect) => {
    const photo = changed(adjust(KINDS.none), (mask) =>
      withPart(mask, 'add', { kind: 'rect', rect }),
    );
    expect(maskRows(maskOf(photo))[0].shape).toEqual({ kind: 'rect', rect });
    expect(drawn(photo).mask).toBe('rect');
    expect(drawn(photo).maskArea).toEqual(rect);
  });

  it('of a locked layer, or one on a locked layer, stays as it is', async () => {
    const more = { locked: true };
    for (const values of [KINDS.none, KINDS.area]) {
      const photo = adjust(values, more);
      expect(changeMask(photo, 'adjust', emptied, 'Remove mask')).toBeNull();
      const flow = await maskPartFlow(
        photo,
        { id: 'adjust', op: 'add', shape: { kind: 'sky' } },
        keeping().ports,
      );
      expect(isFlowProblem(flow) || flow.make(photo, [])).toBeNull();
    }
    const { photo, id } = layered(EMPTY, 'layer:shape');
    const layer = photo.steps.find((step) => step.id === id)?.groupId ?? '';
    const held: PhotoDocument = {
      ...photo,
      groups: { [layer]: { ...photo.groups[layer], locked: true } },
    };
    expect(changeMask(held, id, emptied, 'Remove mask')).toBeNull();
  });

  it('follows no layer that isn’t there; one selected is kept as pixels, so it stays when it goes', async () => {
    const photo = adjust(KINDS.rect);
    const of = (id: string): AreaShape => ({ kind: 'layer', id });
    for (const id of ['gone', 'adjust']) {
      expect(
        await maskPartFlow(
          photo,
          { id: 'adjust', op: 'add', shape: of(id) },
          keeping().ports,
        ),
      ).toEqual({ problem: 'nothing' });
    }
    const area: Area = {
      parts: [{ op: 'add', shape: of('other') }],
      feather: 0,
      invert: false,
    };
    const flow = await selectionPartFlow(
      { ...photo, area },
      { id: 'adjust', op: 'add' },
      keeping().ports,
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const made = after(photo, flow.make({ ...photo, area }, []));
    expect(maskRows(maskOf(made))[1].shape).toMatchObject({
      kind: 'pixels',
      asset: 'made',
    });
  });

  it('with nothing found, or no model to find it, says so and stays as it is', async () => {
    const photo = adjust(KINDS.rect);
    const part = {
      id: 'adjust',
      op: 'subtract',
      shape: { kind: 'subject' },
    } as const;
    expect(await maskPartFlow(photo, part, keeping(null).ports)).toEqual({
      problem: 'empty',
    });
    const without = {
      ...keeping().ports,
      maskAsset: () => Promise.reject(new Error('The model isn’t here.')),
    };
    await expect(maskPartFlow(photo, part, without)).rejects.toThrow('model');
  });

  it('keeps what an area of any depth draws', () => {
    // Nothing to work out: what is kept is what is drawn.
    expect(drawnArea(AREA)).toBe(AREA);
  });
});

/** Those whose mask is the hole to fill (Erase, Patch), or the edge to clean: it says what the layer is given, not where it shows. */
const NO_TOOL = ['decontaminate', 'inpaint', 'patch'];

describe('the mask tool', () => {
  const pixel = layerTools.flatMap(({ id }) => {
    const kind = layerKindOf(id) ?? '';
    return getLayerSpec(kind)?.role === 'pixel' ? [[kind, id] as const] : [];
  });

  it('is for every kind of layer that draws, but the three whose mask is what they work on', () => {
    const without = pixel.flatMap(([kind, id]) => {
      const { photo, id: stepId } = layered(EMPTY, id);
      return layerMaskId(photo, stepId) ? [] : [kind];
    });
    expect(without.sort()).toEqual(NO_TOOL);
  });

  it.each(pixel.filter(([kind]) => !NO_TOOL.includes(kind)))(
    'takes a first part, a stroke and its being off on: %s',
    (_, toolId) => {
      const { photo, id } = layered(EMPTY, toolId);
      const target = layerMaskId(photo, id) ?? '';
      const edit = changeMask(
        photo,
        target,
        (mask) => withPart(mask, 'add', { kind: 'rect', rect: RECT }),
        'Add to mask',
        // A cutout goes on from what its model found.
        toolId === 'layer:cutout'
          ? { start: { shape: { kind: 'pixels', asset: 'found' }, more: {} } }
          : {},
      );
      if (!edit) throw new Error('no mask');
      const made = after(photo, edit);
      const on = edit.result;
      const cutout = maskOf(made, on).place === 'keep';
      expect(maskRows(maskOf(made, on))).toHaveLength(cutout ? 2 : 1);
      // The layer is there still, on one that holds its mask or by itself.
      expect(made.steps.some((step) => step.id === id)).toBe(true);
      expect(layerMaskId(made, id)).toBe(on);
      const painted = changed(made, (mask) => withStroke(mask, STROKE), on);
      expect(maskRows(maskOf(painted, on)).at(-1)?.role).toBe('brush');
      // A cutout's goes with it: it has no switch of its own.
      if (cutout) return;
      const off = changed(painted, (mask) => ({ ...mask, off: true }), on);
      expect(maskOf(off, on).off).toBe(true);
    },
  );
});
