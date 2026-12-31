import { type Area, combinePaths, type Paper, pathExtent } from '@photo/engine';
import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import {
  addLayer,
  areaFillFor,
  areaJob,
  areaMaskFor,
  areaPath,
  BITMAP_TOOL,
  BOARD_TOOL,
  type Combine,
  clearArea,
  copyArea,
  copyPlan,
  eraseInArea,
  erasePlan,
  featherArea,
  fillArea,
  invertArea,
  maskWithArea,
  reframeArea,
  sameArea,
  selectAgain,
  selectArea,
  simpleAreaMask,
  transformSelection,
} from '../../src';
import { add, after as apply, EMPTY } from '../fixtures';

const lib = paper as unknown as Paper;
const combine: Combine = (op, outlines) => combinePaths(lib, op, outlines);
const FRAME = { width: 1000, height: 500 };

const RECT = {
  kind: 'rect' as const,
  rect: { x: 0, y: 0, width: 0.5, height: 1 },
};
const RIGHT = {
  kind: 'rect' as const,
  rect: { x: 0.25, y: 0, width: 0.75, height: 1 },
};

describe('selecting an area', () => {
  it('replaces, adds, subtracts and intersects, in order', () => {
    const one = apply(EMPTY, selectArea(EMPTY, RECT));
    expect(one.area).toEqual({
      parts: [{ op: 'add', shape: RECT }],
      feather: 0,
      invert: false,
    });
    const two = apply(one, selectArea(one, RIGHT, 'subtract'));
    expect(two.area?.parts.map((part) => part.op)).toEqual(['add', 'subtract']);
    const again = apply(two, selectArea(two, RIGHT));
    expect(again.area?.parts).toHaveLength(1);
  });

  it('takes nothing from no selection', () => {
    expect(selectArea(EMPTY, RECT, 'subtract')).toBeNull();
    expect(selectArea(EMPTY, RECT, 'intersect')).toBeNull();
    expect(
      apply(EMPTY, selectArea(EMPTY, RECT, 'add')).area?.parts,
    ).toHaveLength(1);
  });

  it('keeps a softened or inverted selection whole when adding to it', () => {
    const one = apply(EMPTY, selectArea(EMPTY, RECT));
    const inverted = apply(one, invertArea(one));
    expect(inverted.area?.invert).toBe(true);
    const more = apply(inverted, selectArea(inverted, RIGHT, 'add'));
    expect(more.area).toMatchObject({ feather: 0, invert: false });
    expect(more.area?.parts[0]).toEqual({
      op: 'add',
      shape: { kind: 'area', area: inverted.area },
    });
  });

  it('feathers, inverts and deselects, leaving the steps as they are', () => {
    const one = apply(EMPTY, selectArea(EMPTY, RECT));
    const soft = featherArea(one, 10);
    expect(soft?.steps).toBe(one.steps);
    expect(apply(one, soft).area?.feather).toBe(10);
    expect(featherArea(one, 0)).toBeNull();
    const none = apply(one, clearArea(one));
    expect(none.area).toBeUndefined();
    expect(clearArea(none)).toBeNull();
    // And what it was is selected again, only where nothing is.
    const area = one.area;
    if (!area) throw new Error('nothing selected');
    expect(apply(none, selectAgain(none, area)).area).toEqual(area);
    expect(selectAgain(one, area)).toBeNull();
    expect(invertArea(none)).toBeNull();
  });

  it('keeps the area through edits that leave it out', () => {
    const one = apply(EMPTY, selectArea(EMPTY, RECT));
    const added = addLayer(one, { toolId: 'layer:text', name: 'Text' }, []);
    const after = apply(one, added);
    expect(sameArea(after, one)).toBe(true);
  });

  it('checks what it is given', () => {
    expect(
      selectArea(EMPTY, {
        kind: 'lasso',
        path: [{ closed: false, points: [] }],
      }),
    ).toBeNull();
    const wand = apply(
      EMPTY,
      selectArea(EMPTY, {
        kind: 'color',
        x: 2,
        y: 0.5,
        tolerance: 999,
        contiguous: true,
      }),
    );
    expect(wand.area?.parts[0].shape).toEqual({
      kind: 'color',
      x: 1,
      y: 0.5,
      tolerance: 255,
      contiguous: true,
      // Looked for on the photo as it is: no layer is on it.
      upTo: 'photo',
    });
  });
});

describe('drawing an area', () => {
  it('gives the worker the picture as it shows, and a layer as its steps', () => {
    const text = addLayer(EMPTY, { toolId: 'layer:text', name: 'Text' }, []);
    const photo = apply(EMPTY, text);
    const layerId = photo.steps[0].groupId ?? '';
    const selected = apply(
      photo,
      selectArea(photo, { kind: 'layer', id: layerId }),
    );
    const job = areaJob(selected);
    expect(job?.under.map((each) => each.id)).toEqual(
      photo.steps.map((step) => step.id),
    );
    const [part] = job?.parts ?? [];
    expect(part.shape.kind).toBe('layer');
    if (part.shape.kind === 'layer') {
      expect(part.shape.jobs.map((each) => each.board)).toEqual([
        layerId,
        layerId,
      ]);
    }
    expect(areaJob(EMPTY)).toBeNull();
  });

  it('lets the wand look at the picture as it was when selected', () => {
    const photo = apply(
      EMPTY,
      addLayer(EMPTY, { toolId: 'layer:text', name: 'Text' }, []),
    );
    const wand = apply(
      photo,
      selectArea(photo, {
        kind: 'color',
        x: 0.5,
        y: 0.5,
        tolerance: 10,
        contiguous: true,
      }),
    );
    const top = photo.steps.at(-1)?.id;
    expect(wand.area?.parts[0].shape).toMatchObject({ upTo: top });
    // As it is, the picture it looks at is the area's own.
    const now = areaJob(wand)?.parts[0].shape;
    expect(now && 'under' in now).toBe(false);
    // A fill added since is not in what it looks at.
    const filled = apply(
      wand,
      addLayer(
        { ...wand, selection: { kind: 'output' } },
        { toolId: 'layer:fill', name: 'Fill' },
        [],
      ),
    );
    const later = areaJob(filled)?.parts[0].shape;
    expect(
      later && 'under' in later && later.under?.map((job) => job.id),
    ).toEqual(photo.steps.map((step) => step.id));
  });
});

describe('an area as a vector path', () => {
  it('combines outlines with paper.js, in 0–1 units', async () => {
    const one = apply(EMPTY, selectArea(EMPTY, RECT));
    const cut = apply(
      one,
      selectArea(
        one,
        {
          kind: 'rect',
          rect: { x: 0.25, y: 0, width: 0.75, height: 1 },
        },
        'subtract',
      ),
    );
    const path = await areaPath(
      cut.area ?? { parts: [], feather: 0, invert: false },
      FRAME,
      combine,
    );
    expect(path).not.toBeNull();
    const extent = pathExtent(path ?? []);
    expect(extent.x).toBeCloseTo(0);
    expect(extent.width).toBeCloseTo(0.25);
    expect(extent.height).toBeCloseTo(1);
  });

  it('folds the inversion in only when asked', async () => {
    const one = apply(EMPTY, selectArea(EMPTY, RECT));
    const inverted = apply(one, invertArea(one));
    const area = inverted.area ?? { parts: [], feather: 0, invert: false };
    const plain = pathExtent((await areaPath(area, FRAME, combine)) ?? []);
    expect(plain.width).toBeCloseTo(0.5);
    const filled = pathExtent(
      (await areaPath(area, FRAME, combine, { inverted: true })) ?? [],
    );
    expect(filled.x).toBeCloseTo(0.5);
    expect(filled.width).toBeCloseTo(0.5);
  });

  it('is null for shapes that are not outlines', async () => {
    const subject = apply(EMPTY, selectArea(EMPTY, { kind: 'subject' }));
    expect(
      await areaPath(
        subject.area ?? { parts: [], feather: 0, invert: false },
        FRAME,
        combine,
      ),
    ).toBeNull();
  });

  it('makes one rectangle or ellipse a mask of its own kind', () => {
    const one = apply(EMPTY, selectArea(EMPTY, RECT));
    expect(
      simpleAreaMask(one.area ?? { parts: [], feather: 0, invert: false }),
    ).toEqual({
      kind: 'rect',
      rect: RECT.rect,
      feather: 0,
      invert: false,
    });
  });
});

/** A photo with a text layer and a Pixels layer on top, and an area. */
function pixels() {
  const text = apply(
    EMPTY,
    addLayer(EMPTY, { toolId: 'layer:text', name: 'Text' }, []),
  );
  const bitmap = apply(
    text,
    addLayer(
      { ...text, selection: { kind: 'output' } },
      {
        toolId: BITMAP_TOOL,
        values: {
          asset: 'asset-0',
          placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
        },
        name: 'Pixels',
      },
      [],
    ),
  );
  const stepId =
    bitmap.steps.find((step) => step.toolId === BITMAP_TOOL)?.id ?? '';
  return { photo: apply(bitmap, selectArea(bitmap, RECT)), stepId };
}

const BAKED_PLACEMENT = { x: 0.5, y: 0, width: 0.5, height: 1, rotation: 0 };

describe('using an area', () => {
  it('masks layers with it', () => {
    const { photo, stepId } = pixels();
    const edit = maskWithArea(photo, {
      ids: [stepId],
      mask: { kind: 'path', path: RIGHTPATH, feather: 2, invert: true },
    });
    const after = apply(photo, edit);
    expect(edit?.result).toEqual([stepId]);
    expect(
      after.steps.find((step) => step.id === stepId)?.values,
    ).toMatchObject({
      mask: 'path',
      maskPath: RIGHTPATH,
      maskFeather: 2,
      maskInvert: true,
    });
    const asset = apply(
      photo,
      maskWithArea(photo, {
        ids: [stepId],
        mask: { kind: 'pixels', assetId: 'mask-1' },
      }),
    );
    expect(
      asset.steps.find((step) => step.id === stepId)?.values,
    ).toMatchObject({
      mask: 'pixels',
      maskImage: 'mask-1',
      maskFeather: 0,
      maskInvert: false,
    });
    // A tool's step holds no mask of its own.
    expect(
      maskWithArea(photo, {
        ids: ['missing'],
        mask: { kind: 'pixels', assetId: 'm' },
      }),
    ).toBeNull();
  });

  it('fills it on a new layer on top: a path, or a masked color', () => {
    const { photo } = pixels();
    const path = apply(
      photo,
      fillArea(photo, {
        color: '#00ff00',
        mask: { kind: 'path', path: RIGHTPATH, feather: 0, invert: false },
      }),
    );
    const top = path.steps.at(-1);
    expect(top?.toolId).toBe('layer:path');
    expect(top?.values).toMatchObject({
      fill: '#00ff00',
      strokeWidth: 0,
      placement: { x: 0.5, y: 0, width: 0.5, height: 1, rotation: 0 },
    });
    expect(path.groups[top?.groupId ?? '']?.board).toBe(true);
    const color = apply(
      photo,
      fillArea(photo, {
        color: '#00ff00',
        mask: { kind: 'pixels', assetId: 'mask-2' },
      }),
    );
    expect(color.steps.at(-1)?.values).toMatchObject({
      color: '#00ff00',
      mask: 'pixels',
      maskImage: 'mask-2',
    });
    // A soft or inverted path is a mask, not a shape of its own.
    const soft = apply(
      photo,
      fillArea(photo, {
        color: '#00ff00',
        mask: { kind: 'path', path: RIGHTPATH, feather: 4, invert: true },
      }),
    );
    expect(soft.steps.at(-1)).toMatchObject({
      toolId: 'layer:fill',
      values: {
        mask: 'path',
        maskPath: RIGHTPATH,
        maskFeather: 4,
        maskInvert: true,
      },
    });
  });

  it('fills it with a pattern, or mixed as the Fill dialog says', () => {
    const { photo } = pixels();
    const pattern = apply(
      photo,
      fillArea(photo, {
        pattern: { pattern: 'dots', color: '#ff0000' },
        opacity: 50,
        blend: 'multiply',
        mask: { kind: 'path', path: RIGHTPATH, feather: 0, invert: false },
      }),
    );
    expect(pattern.steps.at(-1)).toMatchObject({
      toolId: 'layer:pattern',
      values: {
        pattern: 'dots',
        color: '#ff0000',
        mask: 'path',
        maskPath: RIGHTPATH,
        opacity: 50,
        blend: 'multiply',
      },
    });
    const path = apply(
      photo,
      fillArea(photo, {
        color: '#ffffff',
        opacity: 25,
        mask: { kind: 'path', path: RIGHTPATH, feather: 0, invert: false },
      }),
    );
    expect(path.steps.at(-1)?.values).toMatchObject({
      fill: '#ffffff',
      opacity: 25,
    });
  });

  it('deletes it from a Pixels layer, keeping what is outside', () => {
    const { photo, stepId } = pixels();
    const plan = erasePlan(photo, stepId);
    expect(plan?.clear).toBe(true);
    expect(plan?.area?.invert).toBe(true);
    expect(plan?.draw.map((each) => each.id)).toEqual([stepId]);
    if (!plan) return;
    const after = apply(
      photo,
      eraseInArea(photo, {
        stepId,
        baked: { assetId: 'asset-1', placement: BAKED_PLACEMENT, plan },
      }),
    );
    expect(
      after.steps.find((step) => step.id === stepId)?.values,
    ).toMatchObject({
      asset: 'asset-1',
      placement: BAKED_PLACEMENT,
    });
    // Nothing left: the pixels go.
    const gone = apply(photo, eraseInArea(photo, { stepId, baked: null }));
    expect(gone.steps.some((step) => step.id === stepId)).toBe(false);
    // Only Pixels layers (eraseFlow makes nothing of a photo changed since).
    const text = photo.steps.find((step) => step.toolId === 'layer:text');
    expect(erasePlan(photo, text?.id ?? '')).toBeNull();
  });

  it('copies what shows, or one layer, to a new layer above it', () => {
    const { photo, stepId } = pixels();
    const shown = copyPlan(photo);
    expect(shown).toMatchObject({ draw: [], clear: false });
    if (!shown) return;
    const copied = apply(
      photo,
      copyArea(photo, {
        baked: { assetId: 'asset-2', placement: BAKED_PLACEMENT, plan: shown },
      }),
    );
    expect(copied.steps.slice(-2).map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      BITMAP_TOOL,
    ]);
    const textLayer =
      photo.steps.find((step) => step.toolId === 'layer:text')?.groupId ?? '';
    const alone = copyPlan(photo, textLayer);
    expect(alone?.clear).toBe(true);
    if (!alone) return;
    const above = apply(
      photo,
      copyArea(photo, {
        from: textLayer,
        baked: { assetId: 'asset-3', placement: BAKED_PLACEMENT, plan: alone },
      }),
    );
    // Right above the text layer, under the Pixels layer.
    const at = above.steps.findIndex((step) => step.id === stepId);
    expect(above.steps[at - 2].toolId).toBe(BOARD_TOOL);
    expect(above.steps[at - 1].values.asset).toBe('asset-3');
    expect(copyPlan({ ...photo, area: undefined })).toBeNull();
  });
});

describe('which way an area is used', () => {
  const drawn: string[] = [];
  const tools = {
    combine,
    frame: FRAME,
    maskAsset: async () => {
      drawn.push('mask');
      return { assetId: `mask-${drawn.length}` };
    },
  };

  it('masks with the shape itself, a vector path, or pixels', async () => {
    const one = apply(EMPTY, selectArea(EMPTY, RECT));
    expect((await areaMaskFor(one, tools))?.kind).toBe('rect');
    const two = apply(one, selectArea(one, RIGHT, 'subtract'));
    expect(await areaMaskFor(two, tools)).toMatchObject({ kind: 'path' });
    const wand = apply(two, selectArea(two, { kind: 'subject' }, 'add'));
    expect(await areaMaskFor(wand, tools)).toEqual({
      kind: 'pixels',
      assetId: 'mask-1',
    });
    expect(await areaMaskFor(EMPTY, tools)).toBeNull();
  });

  it('fills hard outlines with a path, inverted too, soft ones with their shapes, and what looks at the picture with pixels', async () => {
    const one = apply(EMPTY, selectArea(EMPTY, RECT));
    const inverted = apply(one, invertArea(one));
    const fill = await areaFillFor(inverted, tools);
    expect(fill?.kind).toBe('path');
    if (fill?.kind === 'path') expect(pathExtent(fill.path).x).toBeCloseTo(0.5);
    const soft = apply(one, featherArea(one, 5));
    expect(await areaFillFor(soft, tools)).toMatchObject({
      kind: 'area',
      area: { feather: 5, parts: [{ shape: { kind: 'rect' } }] },
    });
    const found = apply(EMPTY, selectArea(EMPTY, { kind: 'sky' }));
    expect((await areaFillFor(found, tools))?.kind).toBe('pixels');
    // Nothing left of it: nothing to fill.
    const none = apply(one, selectArea(one, RECT, 'subtract'));
    expect(await areaFillFor(none, tools)).toBeNull();
  });
});

const RIGHTPATH = [
  {
    closed: true,
    points: [
      { x: 0.5, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0.5, y: 1 },
    ],
  },
];

describe('Transform Selection', () => {
  it('moves the selection’s edge, not the steps, as one edit', () => {
    const selected = apply(EMPTY, selectArea(EMPTY, RECT));
    const edit = transformSelection(selected, { x: 0.25 }, FRAME);
    expect(edit).toMatchObject({ label: 'Transform selection', steps: [] });
    expect(edit?.area?.parts).toEqual([
      {
        op: 'add',
        shape: {
          kind: 'rect',
          rect: { x: 0.25, y: 0, width: 0.5, height: 1 },
        },
      },
    ]);
    expect(transformSelection(EMPTY, { x: 0.25 }, FRAME)).toBeNull();
    expect(transformSelection(selected, {}, FRAME)).toBeNull();
  });

  it('a moved subject is drawn as it was, then moved', () => {
    const photo = add(EMPTY, 'layer:adjust');
    const selected = apply(photo, selectArea(photo, { kind: 'subject' }));
    const moved = apply(
      selected,
      transformSelection(
        selected,
        { rotate: 90, origin: { x: 0, y: 0 } },
        FRAME,
      ),
    );
    const job = areaJob(moved);
    const shape = job?.parts[0].shape;
    if (shape?.kind !== 'moved') throw new Error(String(shape?.kind));
    // The subject as the picture showed when selected, inside.
    expect(shape.area.parts[0].shape).toMatchObject({ kind: 'subject' });
    // A quarter turn in pixels of 1000 × 500, in 0–1 units.
    expect(shape.matrix.map((n) => Math.round(n * 1e6) / 1e6)).toEqual([
      0, 2, -0.5, 0, 0, 0,
    ]);
  });

  it('keeps a moved selection’s pixels when the canvas grows', () => {
    const photo = add(EMPTY, 'layer:adjust');
    const selected = apply(photo, selectArea(photo, { kind: 'subject' }));
    const moved = apply(
      selected,
      transformSelection(selected, { x: 0.1 }, FRAME),
    );
    const area = reframeArea(moved.area as Area, {
      from: FRAME,
      to: { width: 2000, height: 500 },
      at: { x: 1000, y: 0 },
    });
    const shape = area.parts[0].shape;
    if (shape.kind !== 'moved') throw new Error(shape.kind);
    // 100 px right is 0.05 of the wider picture, round its new place.
    expect(shape.matrix).toEqual([1, 0, 0, 1, 0.05, 0]);
  });
});
