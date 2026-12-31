import { describe, expect, it } from 'vitest';

import {
  customShape,
  defineCustomShape,
  libraryPart,
  type PhotoDocument,
  placeCustomShape,
  readDocument,
  removeCustomShape,
  savedDocument,
  saveToLibrary,
  takeFromLibrary,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 500 };

/** A wide rectangle and a circle beside it, both filled. */
function scene() {
  const rect = layered(EMPTY, 'layer:shape', {
    values: {
      shape: 'rect',
      placement: { x: 0.1, y: 0.2, width: 0.2, height: 0.2, rotation: 0 },
    },
  });
  const circle = layered(rect.photo, 'layer:shape', {
    values: {
      shape: 'ellipse',
      placement: { x: 0.3, y: 0.2, width: 0.1, height: 0.2, rotation: 0 },
    },
  });
  return { photo: circle.photo, rect: rect.id, circle: circle.id };
}

const valuesOf = (photo: PhotoDocument, id: string) => {
  const step = photo.steps.find((each) => each.id === id);
  if (!step) throw new Error(`no step ${id}`);
  return step.values as Record<string, unknown>;
};

describe('custom shapes', () => {
  it('keep the outlines chosen, in their box’s proportions', () => {
    const { photo, rect, circle } = scene();
    const edit = defineCustomShape(
      photo,
      { ids: [rect, circle], name: 'Key' },
      FRAME,
    );
    const defined = after(photo, edit);
    const [kept] = defined.library?.shapes ?? [];
    expect(kept.name).toBe('Key');
    // 300 × 100 px around both.
    expect(kept.style.aspect).toBeCloseTo(3, 4);
    expect(kept.style.path).toHaveLength(2);
    for (const subpath of kept.style.path) {
      for (const point of subpath.points) {
        expect(point.x).toBeGreaterThanOrEqual(-1e-6);
        expect(point.x).toBeLessThanOrEqual(1 + 1e-6);
      }
    }
    // The layers stay as they are.
    expect(defined.steps).toEqual(photo.steps);
    // Kept in a saved document, found by name.
    expect(readDocument(savedDocument(defined)).library?.shapes).toEqual(
      defined.library?.shapes,
    );
    expect(customShape(defined, 'Key')?.id).toBe(kept.id);
  });

  it('draw again as a path layer anywhere, at any size', () => {
    const { photo, rect, circle } = scene();
    const defined = after(
      photo,
      defineCustomShape(photo, { ids: [rect, circle], name: 'Key' }, FRAME),
    );
    const edit = placeCustomShape(
      defined,
      { shape: 'Key', x: 0.5, y: 0.7, size: 60, fill: '#ff0000' },
      FRAME,
    );
    const placed = after(defined, edit);
    const values = valuesOf(placed, edit?.result as string);
    expect(values.fill).toBe('#ff0000');
    // 60% of 500 px wide, a third as high, about its middle.
    expect(values.placement).toMatchObject({
      x: expect.closeTo(0.35, 4),
      y: expect.closeTo(0.6, 4),
      width: expect.closeTo(0.3, 4),
      height: expect.closeTo(0.2, 4),
    });
    expect(values.path).toEqual(defined.library?.shapes?.[0].style.path);
    expect(placeCustomShape(defined, { shape: 'None' }, FRAME)).toBeNull();
  });

  it('are redefined, deleted, and kept in a shared library', () => {
    const { photo, rect, circle } = scene();
    const defined = after(
      photo,
      defineCustomShape(photo, { ids: [rect], name: 'Box' }, FRAME),
    );
    const id = defined.library?.shapes?.[0].id as string;
    const again = after(
      defined,
      defineCustomShape(defined, { ids: [circle], id }, FRAME),
    );
    expect(again.library?.shapes).toHaveLength(1);
    expect(again.library?.shapes?.[0]).toMatchObject({ id, name: 'Box' });
    expect(again.library?.shapes?.[0].style.aspect).toBeCloseTo(1, 4);
    expect(
      defineCustomShape(defined, { ids: [circle], id: 'no' }, FRAME),
    ).toBeNull();
    // Nothing with an outline: nothing to keep.
    expect(defineCustomShape(defined, { ids: ['no'] }, FRAME)).toBeNull();

    const shared = saveToLibrary(
      {},
      libraryPart(again.library ?? {}, [id]),
    )?.library;
    expect(shared?.shapes).toHaveLength(1);
    const taken = after(EMPTY, takeFromLibrary(EMPTY, shared ?? {}));
    expect(taken.library?.shapes?.[0].name).toBe('Box');

    const gone = after(again, removeCustomShape(again, id));
    expect(gone.library?.shapes).toBeUndefined();
  });
});
