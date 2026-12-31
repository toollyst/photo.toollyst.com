import { type Guide, type Slant, snapRect } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import {
  addGuides,
  addSlants,
  guidePlace,
  guidesFromLayers,
  layoutGuides,
  moveGuide,
  readDocument,
  removeGuides,
  resizeCanvas,
  savedDocument,
  setGrid,
  setGuide,
  setMeasure,
  snapSceneOf,
} from '../../src';
import { mapLayout } from '../../src/canvas/layout-moved';
import { layoutOf } from '../../src/history/version';
import { after, EMPTY, layered } from '../fixtures';

const canvas = { width: 1000, height: 800 };
const at = (photo: typeof EMPTY) =>
  (photo.layout?.guides ?? []).map(({ axis, at }) => `${axis}${at}`);

describe('guides', () => {
  test('added once each, moved, taken away', () => {
    const made = addGuides(EMPTY, [
      { axis: 'x', at: 100 },
      { axis: 'y', at: 50.0004 },
      { axis: 'x', at: 100 },
    ]);
    expect(made?.result).toHaveLength(2);
    const guided = after(EMPTY, made);
    expect(at(guided)).toEqual(['x100', 'y50']);
    expect(addGuides(guided, [{ axis: 'x', at: 100 }])).toBe(null);
    const [first] = made?.result ?? [];
    const moved = after(guided, moveGuide(guided, first, 120));
    expect(at(moved)).toEqual(['x120', 'y50']);
    expect(moveGuide(moved, first, 140)?.key).toBe(`guide:${first}`);
    const one = after(moved, removeGuides(moved, [first]));
    expect(at(one)).toEqual(['y50']);
    const none = after(one, removeGuides(one, null));
    expect(none.layout).toBeUndefined();
    expect(removeGuides(none, null)).toBe(null);
  });

  test('a guide layout: margins, columns with gutters, rows', () => {
    const made = layoutGuides(EMPTY, canvas, {
      columns: 4,
      gutter: 20,
      margin: { left: 40, right: 40, top: 30, bottom: 30 },
    });
    expect(at(after(EMPTY, made))).toEqual([
      'x40',
      'x255',
      'x275',
      'x490',
      'x510',
      'x725',
      'x745',
      'x960',
      // Margins only, across: no rows asked.
      'y30',
      'y770',
    ]);
    const grid = after(
      EMPTY,
      layoutGuides(EMPTY, canvas, { columns: 2, rows: 2 }),
    );
    expect(at(grid)).toEqual(['x0', 'x500', 'x1000', 'y0', 'y400', 'y800']);
    // Clearing first replaces what there was.
    const again = after(
      grid,
      layoutGuides(grid, canvas, { columns: 4, clear: true }),
    );
    expect(at(again)).toEqual(['x0', 'x250', 'x500', 'x750', 'x1000']);
  });

  test('guides from a layer’s edges, and snapping to them and the layer', () => {
    const { photo, id } = layered(EMPTY, 'layer:shape', {
      values: {
        placement: { x: 0.1, y: 0.25, width: 0.2, height: 0.5, rotation: 0 },
      },
    });
    const guided = after(photo, guidesFromLayers(photo, canvas, [id]));
    expect(at(guided)).toEqual(['x100', 'x300', 'y200', 'y600']);
    const scene = snapSceneOf(guided, canvas);
    expect(scene?.objects).toEqual([
      { x: 100, y: 200, width: 200, height: 400 },
    ]);
    // The shape moving is no target of its own.
    expect(snapSceneOf(guided, canvas, [id])?.objects).toEqual([]);
    const snapped = snapRect(
      { x: 303, y: 0, width: 50, height: 50 },
      scene ?? { canvas },
      5,
    );
    expect(snapped.dx).toBe(-3);
    const off = after(guided, setMeasure(guided, { snap: false }));
    expect(snapSceneOf(off, canvas)).toBe(null);
  });

  test('the grid, units and resolution are kept with the document and read back', () => {
    let photo = after(EMPTY, setGrid(EMPTY, { every: 100, subdivisions: 4 }));
    photo = after(photo, setMeasure(photo, { units: 'mm', ppi: 300 }));
    photo = after(photo, addGuides(photo, [{ axis: 'x', at: 10 }]));
    expect(photo.layout).toMatchObject({
      grid: { every: 100, subdivisions: 4, visible: true },
      units: 'mm',
      ppi: 300,
    });
    expect(snapSceneOf(photo, canvas)?.grid).toMatchObject({ every: 100 });
    expect(setMeasure(photo, { ppi: 300 })).toBe(null);
    expect(setMeasure(photo, { ppi: -1 })).toBe(null);
    photo = after(photo, setMeasure(photo, { bleed: 36 }));
    expect(photo.layout?.bleed).toBe(36);
    expect(setMeasure(photo, { bleed: -1 })).toBe(null);
    const kept = JSON.parse(JSON.stringify(savedDocument(photo)));
    kept.layout.guides.push({ id: 'bad', axis: 'z', at: 1 });
    kept.layout.units = 'furlong';
    const read = readDocument(kept);
    expect(read.layout).toEqual({
      guides: photo.layout?.guides,
      grid: photo.layout?.grid,
      ppi: 300,
      bleed: 36,
    });
    expect(
      after(photo, setMeasure(photo, { bleed: 0 })).layout?.bleed,
    ).toBeUndefined();
    const hidden = after(
      photo,
      setGrid(photo, { every: 100, subdivisions: 4, visible: false }),
    );
    expect(snapSceneOf(hidden, canvas)?.grid).toBe(null);
  });

  test('guides move with the picture when the canvas grows around it', () => {
    const photo = after(
      EMPTY,
      addGuides(EMPTY, [
        { axis: 'x', at: 100 },
        { axis: 'y', at: 100 },
      ]),
    );
    const grown = after(
      photo,
      resizeCanvas(photo, canvas, { width: 1200, height: 1000 }),
    );
    expect(at(grown)).toEqual(['x200', 'y200']);
  });
});

describe('guides on a slant', () => {
  const canvas = { width: 1000, height: 600 };
  const one = () => {
    const edit = addGuides(EMPTY, [{ axis: 'x', at: 400 }]);
    if (!edit) throw new Error('no guide');
    return { photo: after(EMPTY, edit), id: edit.result[0] };
  };

  test('is a guide turned, and a guide again once it is upright or level; it stays the same one', () => {
    const { photo, id } = one();
    const { through } = guidePlace(photo.layout?.guides?.[0] as Guide, canvas);
    expect(through).toEqual({ x: 400, y: 300 });
    const turned = after(photo, setGuide(photo, id, through, 60));
    expect(turned.layout).toEqual({
      slants: [{ id, x: 400, y: 300, angle: 60 }],
    });
    const slant = turned.layout?.slants?.[0] as Slant;
    expect(guidePlace(slant, canvas)).toEqual({ axis: 'x', through });
    // Half a turn more is the same line.
    expect(setGuide(turned, id, through, 240)).toBeNull();
    const level = after(turned, setGuide(turned, id, through, 180));
    expect(level.layout).toEqual({ guides: [{ id, axis: 'y', at: 300 }] });
    const none = after(turned, removeGuides(turned, [id]));
    expect(none.layout?.slants).toBeUndefined();
  });

  test('is where the picture went once the canvas is cropped, scaled or turned', () => {
    const layout = { slants: [{ id: 'a', x: 100, y: 200, angle: 30 }] };
    const from = canvas;
    const moved = mapLayout(layout, [2, 0, 0, 2, -50, 0], from);
    expect(moved.slants?.[0]).toEqual({ id: 'a', x: 150, y: 400, angle: 30 });
    // A quarter turn clockwise: (x, y) goes to (h − y, x).
    const turned = mapLayout(layout, [0, 1, -1, 0, 600, 0], from);
    expect(turned.slants?.[0]).toEqual({ id: 'a', x: 400, y: 100, angle: -60 });
    const mirrored = mapLayout(layout, [-1, 0, 0, 1, 1000, 0], from);
    expect(mirrored.slants?.[0]).toMatchObject({ x: 900, angle: -30 });
  });

  test('is what a moved box lands on, and kept with the document', () => {
    const photo = after(
      EMPTY,
      addSlants(EMPTY, [{ x: 500, y: 300, angle: -45 }]),
    );
    expect(snapSceneOf(photo, canvas)?.slants).toHaveLength(1);
    expect(layoutOf(JSON.parse(JSON.stringify(photo.layout)))).toEqual(
      photo.layout,
    );
  });
});
