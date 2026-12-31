import type { Area, EdgeStroke } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  areaJob,
  beforeEdge,
  changeEdge,
  clearEdge,
  dropHair,
  edgeGround,
  edgeNow,
  findHair,
  hairNow,
  insertStep,
  invertArea,
  isEdgeRefined,
  type PhotoDocument,
  paintEdge,
  piecesToDraw,
  selectArea,
  settleOn,
  underEdge,
} from '../../src';
import { after as apply, EMPTY } from '../fixtures';

const FRAME = { width: 6000, height: 4000 };
const RECT = {
  kind: 'rect' as const,
  rect: { x: 0.2, y: 0.2, width: 0.5, height: 0.5 },
};
const selected = apply(EMPTY, selectArea(EMPTY, RECT));
const found = apply(selected, findHair(selected, FRAME));
const stroke = (brush: EdgeStroke['brush']): EdgeStroke => ({
  brush,
  size: 2,
  points: [0.2, 0.2, 0.3, 0.2],
});
const paint = (photo: PhotoDocument, brush: EdgeStroke['brush']) =>
  apply(photo, paintEdge(photo, stroke(brush)));
const kinds = ({ area }: PhotoDocument) => area?.modify?.map((c) => c.kind);

describe('the hair along a selection’s edge', () => {
  it('is looked for as far as the picture is large, once', () => {
    // 3.2% of the longer side, as a share of the shorter.
    expect(hairNow(found.area as Area)).toEqual({
      kind: 'hair',
      reach: expect.closeTo(4.8, 6),
      // In the photo as it shows, whatever is put on it after.
      upTo: 'photo',
    });
    expect(findHair(found, FRAME)).toBeNull();
    expect(findHair(EMPTY, FRAME)).toBeNull();
    expect(isEdgeRefined(found.area as Area)).toBe(true);
  });

  it('is under the edge’s own values: they change as before, the radius and specks gone for it', () => {
    let photo = apply(
      selected,
      changeEdge(selected, { radius: 1, specks: 1, move: -0.5 }, FRAME),
    );
    photo = apply(photo, findHair(photo, FRAME));
    expect(kinds(photo)).toEqual(['hair', 'edge']);
    expect(edgeNow(photo.area as Area)).toMatchObject({
      radius: 0,
      specks: 0,
      move: -0.5,
    });
    photo = apply(photo, changeEdge(photo, { move: 0.25 }, FRAME));
    expect(kinds(photo)).toEqual(['hair', 'edge']);
    // What the edge's values go on from has the hair; before any refining, not.
    expect(edgeGround(photo.area as Area).modify).toHaveLength(1);
    expect(beforeEdge(photo.area as Area)).toEqual(selected.area);
    expect(apply(photo, clearEdge(photo)).area).toEqual(selected.area);
    const without = apply(photo, dropHair(photo));
    expect(kinds(without)).toEqual(['edge']);
    expect(edgeNow(without.area as Area).move).toBe(0.25);
    expect(dropHair(without)).toBeNull();
  });

  it('is found farther where a brush finds, and put back where one does', () => {
    const farther = paint(paint(found, 'find'), 'back');
    expect(kinds(farther)).toEqual(['hair']);
    expect(hairNow(farther.area as Area)?.strokes).toEqual([
      stroke('find'),
      stroke('back'),
    ]);
    // Added to by hand it is the edge's own, and found again there it is the model's.
    const added = paint(found, 'add');
    expect(kinds(added)).toEqual(['hair', 'edge']);
    const again = paint(added, 'find');
    expect(hairNow(again.area as Area)?.strokes).toHaveLength(1);
    expect(edgeNow(again.area as Area).strokes.map((s) => s.brush)).toEqual([
      'add',
      'back',
    ]);
  });

  it('goes on when it is turned inside out', () => {
    const inverted = apply(found, invertArea(found));
    expect(hairNow(inverted.area as Area)).not.toBeNull();
    expect(kinds(paint(inverted, 'find'))).toEqual(['hair']);
  });

  it('has a picture of its own under an edge that looks at the photo too', () => {
    const both = apply(found, changeEdge(found, { radius: 1 }, FRAME));
    const [ground, whole, ...more] = piecesToDraw(both);
    expect(more).toEqual([]);
    expect([ground, whole].map(({ area }) => area.modify?.length)).toEqual([
      1, 2,
    ]);
    const pictures = [ground, whole].map(({ name }) => ({
      of: name,
      shape: { kind: 'pixels' as const, asset: name },
    }));
    const drawn = { ...both, drawn: pictures };
    expect(areaJob(drawn)?.modify).toBeUndefined();
    // What a hand on the edge goes on from: the hair as it was found, never the edge itself.
    expect(underEdge(drawn)).toEqual([pictures[0]]);
    expect(
      areaJob({ ...drawn, drawn: underEdge(drawn) })?.modify?.map(
        ({ kind }) => kind,
      ),
    ).toEqual(['edge']);
    expect(underEdge({ ...found, drawn: [pictures[0]] })).toHaveLength(1);
  });

  it('once drawn is its picture, whatever crops come after', () => {
    const [piece, ...more] = piecesToDraw(found);
    expect(more).toEqual([]);
    const drawn: PhotoDocument = {
      ...found,
      drawn: [
        {
          of: piece.name,
          shape: {
            kind: 'pixels',
            asset: 'a',
            bounds: { x: 0.2, y: 0.2, width: 0.5, height: 0.5 },
          },
        },
      ],
    };
    expect(piecesToDraw(drawn)).toEqual([]);
    expect(areaJob(drawn)?.modify).toBeUndefined();
    const crop = insertStep(drawn, {
      toolId: 'layer:crop',
      index: 0,
      others: [],
      values: { area: { x: 0.1, y: 0, width: 0.9, height: 1 } },
    });
    if (!crop) throw new Error('no crop');
    const cropped = settleOn(drawn, crop, FRAME);
    expect(cropped.steps).toHaveLength(1);
    expect(piecesToDraw(cropped)).toEqual([]);
    expect(areaJob(cropped)?.modify).toBeUndefined();
  });
});
