import type { Area, EdgeStroke } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addLayer,
  areaJob,
  areaLooks,
  beforeEdge,
  changeEdge,
  clearEdge,
  edgeNow,
  featherArea,
  invertArea,
  isEdgeRefined,
  maskWithArea,
  modifyArea,
  nudgeArea,
  type PhotoDocument,
  paintEdge,
  reframeArea,
  selectArea,
  transformSelection,
} from '../../src';
import { after as apply, EMPTY } from '../fixtures';

const FRAME = { width: 6000, height: 4000 };
const RECT = {
  kind: 'rect' as const,
  rect: { x: 0.2, y: 0.2, width: 0.5, height: 0.5 },
};
/** Pixels as a share of the shorter side. */
const px = (n: number) => n / 40;

const selected = (photo: PhotoDocument = EMPTY) =>
  apply(photo, selectArea(photo, RECT));
const refined = (
  photo: PhotoDocument,
  values: Parameters<typeof changeEdge>[1],
) => apply(photo, changeEdge(photo, values, FRAME));
const now = (photo: PhotoDocument) => edgeNow(photo.area as Area);

const STROKE: EdgeStroke = {
  brush: 'find',
  size: px(80),
  points: [0.2, 0.2, 0.3, 0.2],
};

describe('the edge of a selection refined', () => {
  it('has each value changed alone, and says them again', () => {
    let photo = refined(selected(), { move: px(-2) });
    photo = refined(photo, { feather: px(4) });
    photo = refined(photo, { radius: px(20) });
    expect(now(photo)).toEqual({
      specks: 0,
      even: 0,
      radius: px(20),
      contrast: 0,
      move: px(-2),
      strokes: [],
      feather: px(4),
      decontaminate: 0,
    });
    photo = refined(photo, { radius: px(10) });
    expect(photo.area?.modify).toHaveLength(1);
    expect(now(photo)).toMatchObject({ radius: px(10), move: px(-2) });
    // Back to nothing, one after another, it is the selection it was.
    photo = refined(photo, { radius: 0, move: 0, feather: 0 });
    expect(photo.area).toEqual(selected().area);
    expect(changeEdge(photo, { radius: 0 }, FRAME)).toBeNull();
    expect(changeEdge(EMPTY, { radius: 1 }, FRAME)).toBeNull();
  });

  it('is one undo for one value dragged; each stroke is its own', () => {
    const photo = selected();
    const key = (values: Parameters<typeof changeEdge>[1]) =>
      changeEdge(photo, values, FRAME)?.key;
    expect(key({ radius: 1 })).toBe(key({ radius: 2 }));
    expect(key({ radius: 1 })).not.toBe(key({ move: 1 }));
    expect(paintEdge(photo, STROKE)?.key).toBeUndefined();
  });

  it('stays refined when something is added; the values are then of both together', () => {
    const start = refined(selected(), { radius: px(20), decontaminate: 60 });
    const more = apply(start, selectArea(start, RECT, 'add'));
    expect(more.area?.parts[0].shape).toMatchObject({
      kind: 'area',
      area: { modify: [{ kind: 'edge', radius: px(20) }] },
    });
    expect(now(more)).toMatchObject({ radius: 0, move: 0, decontaminate: 60 });
    // Selected anew, nothing of it stays.
    expect(now(apply(more, selectArea(more, RECT)))).toMatchObject({
      decontaminate: 0,
    });
  });

  it('out is more of what is selected, inverted too', () => {
    const inverted = apply(selected(), invertArea(selected()));
    let photo = refined(inverted, { move: px(5) });
    expect(photo.area?.modify?.[0]).toMatchObject({ move: px(-5) });
    expect(photo.area?.invert).toBe(true);
    expect(now(photo).move).toBe(px(5));
    photo = apply(photo, paintEdge(photo, { ...STROKE, brush: 'add' }));
    photo = apply(photo, paintEdge(photo, { ...STROKE, brush: 'find' }));
    expect(
      photo.area?.modify?.[0].kind === 'edge' && photo.area.modify[0].strokes,
    ).toMatchObject([{ brush: 'take' }, { brush: 'find' }]);
    expect(now(photo).strokes.map(({ brush }) => brush)).toEqual([
      'add',
      'find',
    ]);
    const back = apply(photo, invertArea(photo));
    expect(now(back)).toMatchObject({ move: px(-5) });
  });

  it('is found again in the picture it was first found in, whatever is laid on it since', () => {
    const start = refined(selected(), { move: px(1) });
    // Only moved, it looks at nothing.
    expect(Object.keys(areaLooks(start, start.area as Area).at)).toEqual([]);
    const found = refined(start, { radius: px(20) });
    const from = found.area?.modify?.[0];
    expect(from).toMatchObject({ upTo: 'photo' });
    const darker = apply(
      found,
      addLayer(
        found,
        { toolId: 'layer:adjust', name: 'Dark', values: { exposure: -2 } },
        [],
      ),
    );
    const again = refined(darker, { radius: px(30) });
    const painted = apply(again, paintEdge(again, STROKE));
    expect(painted.area?.modify?.[0]).toMatchObject({ upTo: 'photo' });
    // Off and on again, too.
    const off = refined(refined(darker, { radius: 0 }), { radius: px(30) });
    expect(off.area?.modify?.[0]).toMatchObject({ upTo: 'photo' });
    expect(areaJob(off)?.modify?.[0]).toMatchObject({ under: [] });
    // Begun anew, it is the picture there is then.
    const anew = refined(apply(darker, clearEdge(darker)), { radius: px(30) });
    expect(anew.area?.modify?.[0]).not.toMatchObject({ upTo: 'photo' });
  });

  it('leaves an old refined edge, a widened one and one in a box as the shape they made', () => {
    const old = {
      kind: 'refine',
      radius: 1,
      smooth: 0,
      contrast: 0,
      shift: 0,
    } as const;
    const box = {
      kind: 'edge',
      specks: 0,
      even: 0,
      radius: 1,
      contrast: 0,
      move: 0,
      within: { x: 0, y: 0, width: 0.3, height: 0.3 },
    } as const;
    for (const change of [old, box, { kind: 'expand', amount: 1 } as const]) {
      const start = apply(selected(), modifyArea(selected(), change));
      expect(now(start)).toMatchObject({ radius: 0, move: 0 });
      const more = refined(start, { move: px(3) });
      expect(more.area?.modify).toHaveLength(2);
      expect(more.area?.modify?.[0]).toMatchObject(change);
      expect(now(more).move).toBe(px(3));
      expect(beforeEdge(more.area as Area).modify).toHaveLength(1);
    }
  });

  it('put back is the selection before any of it, one undo; with nothing refined there is none', () => {
    const start = refined(selected(), {
      radius: 1,
      feather: 1,
      decontaminate: 50,
    });
    expect(isEdgeRefined(start.area as Area)).toBe(true);
    expect(apply(start, clearEdge(start)).area).toEqual(selected().area);
    expect(clearEdge(selected())).toBeNull();
  });

  it('is given as much as Photoshop gives on a small picture; what a crop left is not cut', () => {
    const small = { width: 1000, height: 1000 };
    const photo = selected();
    const at = (values: Parameters<typeof changeEdge>[1]) =>
      now(apply(photo, changeEdge(photo, values, small)));
    expect(at({ radius: 25, even: 50, move: 50, feather: 100 })).toMatchObject({
      radius: 25,
      even: 50,
      move: 50,
      feather: 100,
    });
    expect(at({ move: -500, radius: 90 })).toMatchObject({
      move: -50,
      radius: 25,
    });
    const cut = {
      ...photo,
      area: reframeArea(
        apply(photo, changeEdge(photo, { even: 25, feather: 50 }, FRAME))
          .area as Area,
        {
          from: FRAME,
          to: { width: 900, height: 600 },
          at: { x: -1000, y: -900 },
        },
      ),
    };
    const then = refined(cut, { contrast: 10 });
    expect(now(then).even).toBeCloseTo(166.667, 3);
    expect(now(then).feather).toBeCloseTo(333.333, 3);
  });
});

describe('a refined edge elsewhere', () => {
  it('moved by a pixel, its two values are still there and change alone', () => {
    const start = refined(selected(), {
      radius: px(20),
      move: px(-2),
      feather: px(4),
    });
    const pushed = apply(
      start,
      nudgeArea(start, start.area as Area, { x: 1, y: 0 }, FRAME),
    );
    expect(now(pushed)).toMatchObject({
      radius: 0,
      move: px(-2),
      feather: px(4),
    });
    const then = refined(pushed, { feather: px(6) });
    expect(now(then)).toMatchObject({ move: px(-2), feather: px(6) });
    expect(then.area?.parts).toEqual(pushed.area?.parts);
    const larger = apply(
      then,
      transformSelection(then, { scaleX: 200, scaleY: 200 }, FRAME),
    );
    expect(now(larger)).toMatchObject({ move: px(-2), feather: px(6) });
  });

  it('is as many pixels wide on a cropped photo, and as it was once the crop goes', () => {
    let photo = refined(selected(), {
      specks: px(12),
      even: px(7),
      radius: px(47),
      move: px(-3),
      feather: px(9),
    });
    photo = apply(photo, paintEdge(photo, STROKE));
    photo = apply(
      photo,
      modifyArea(photo, {
        kind: 'edge',
        specks: 0,
        even: 0,
        radius: 1,
        contrast: 0,
        move: 0,
        within: { x: 0.123, y: 0.234, width: 0.345, height: 0.456 },
      }),
    );
    const area = photo.area as Area;
    for (const share of [0.61, 0.15]) {
      const to = {
        width: Math.round(FRAME.width * share),
        height: Math.round(FRAME.height * 0.7),
      };
      const at = { x: -1234, y: -321 };
      const cropped = reframeArea(area, { from: FRAME, to, at });
      const inner = cropped.parts[0].shape;
      if (inner.kind !== 'area') throw new Error(inner.kind);
      const [edge] = inner.area.modify ?? [];
      if (edge.kind !== 'edge') throw new Error(edge.kind);
      const short = Math.min(to.width, to.height);
      expect((edge.radius * short) / 100).toBeCloseTo(47, 3);
      expect((edge.move * short) / 100).toBeCloseTo(-3, 3);
      expect(((edge.strokes?.[0].size ?? 0) * short) / 100).toBeCloseTo(80, 3);
      // Worked out by the same squares of the photo as before.
      expect((edge.corner?.x ?? 0) * to.width).toBeCloseTo(at.x, 6);
      expect((edge.corner?.y ?? 0) * to.height).toBeCloseTo(at.y, 6);
      const back = reframeArea(cropped, {
        from: to,
        to: FRAME,
        at: { x: -at.x, y: -at.y },
      });
      const again = back.parts[0].shape;
      if (again.kind !== 'area') throw new Error(again.kind);
      const values = again.area.modify?.[0];
      const were =
        area.parts[0].shape.kind === 'area' && area.parts[0].shape.area.modify;
      if (values?.kind !== 'edge' || !were || were[0].kind !== 'edge') {
        throw new Error('no edge');
      }
      expect(values.strokes?.[0].points).toEqual(were[0].strokes?.[0].points);
      expect(values).not.toHaveProperty('corner');
      for (const key of ['specks', 'even', 'radius', 'move'] as const) {
        expect(values[key]).toBeCloseTo(were[0][key], 5);
      }
      // The box a change is made in is on whole pixels: the very same again.
      expect(back.modify?.[0].within).toEqual(area.modify?.[0].within);
    }
  });

  it('as a mask, the color it loses is the mask’s', () => {
    const start = refined(selected(), { decontaminate: 70 });
    const photo = apply(
      start,
      addLayer(start, { toolId: 'layer:fill', name: 'Fill', values: {} }, []),
    );
    const id = photo.steps.at(-1)?.id as string;
    const mask = { kind: 'pixels', assetId: 'mask' } as const;
    const with70 = apply(
      photo,
      maskWithArea(photo, { ids: [id], mask, decontaminate: 70 }),
    );
    const values = (doc: PhotoDocument) =>
      doc.steps.find((step) => step.id === id)?.values;
    expect(values(with70)?.maskDecontaminate).toBe(70);
    // Another mask in its place has its own.
    const other = apply(with70, maskWithArea(with70, { ids: [id], mask }));
    expect(values(other)?.maskDecontaminate).toBe(0);
  });

  it('an old soft edge changes as before', () => {
    const photo = apply(selected(), featherArea(selected(), 60));
    expect(photo.area?.feather).toBe(50);
    expect(
      apply(
        selected(),
        featherArea(selected(), 60, { width: 900, height: 900 }),
      ).area?.feather,
    ).toBe(60);
  });
});
