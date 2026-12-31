import { describe, expect, test } from 'vitest';

import {
  addCountGroup,
  addCounts,
  changeCountGroup,
  clearCounts,
  measuredInUnits,
  measureLine,
  readDocument,
  removeCount,
  resizeCanvas,
  savedDocument,
  setMeasure,
  straightenAlong,
} from '../../src';
import { after, EMPTY } from '../fixtures';

const FRAME = { width: 1000, height: 500 };

describe('the ruler', () => {
  test('a line in the document’s units', () => {
    const inches = after(EMPTY, setMeasure(EMPTY, { units: 'in', ppi: 100 }));
    expect(
      measureLine(inches, { x: 0, y: 0 }, { x: 0.3, y: 0.8 }, FRAME),
    ).toEqual({ dx: 3, dy: 4, length: 5, angle: -53.13, unit: 'in' });
    expect(
      measureLine(EMPTY, { x: 0, y: 0 }, { x: 0.3, y: 0.8 }, FRAME).unit,
    ).toBe('px');
  });

  test('a selection’s measurements in the document’s units', () => {
    const cm = after(EMPTY, setMeasure(EMPTY, { units: 'in', ppi: 10 }));
    const said = measuredInUnits(cm, {
      area: 400,
      perimeter: 80,
      circularity: 0.785,
      bounds: { x: 10, y: 20, width: 20, height: 20 },
      integratedDensity: 4000,
    });
    expect(said).toMatchObject({
      area: 4,
      perimeter: 8,
      bounds: { x: 1, y: 2, width: 2, height: 2 },
      integratedDensity: 40,
      unit: 'in',
    });
  });

  test('straightens the canvas along a line, adding to its turn', () => {
    // Up to the right: 50 px over 500, 5.71°; the canvas turns clockwise.
    const made = straightenAlong(
      EMPTY,
      { x: 0, y: 0.6 },
      { x: 0.5, y: 0.5 },
      FRAME,
    );
    expect(made?.label).toBe('Straighten');
    expect(made?.result).toBeCloseTo(5.71, 1);
    const turned = after(EMPTY, made);
    const step = turned.steps.find((s) => s.toolId === 'layer:transform');
    expect(step?.values.angle).toBeCloseTo(5.71, 1);
    // Measured again on the turned picture a little off: added to it.
    const more = straightenAlong(
      turned,
      { x: 0, y: 0.5 },
      { x: 1, y: 0.49 },
      FRAME,
    );
    const again = after(turned, more);
    expect(
      again.steps.filter((s) => s.toolId === 'layer:transform'),
    ).toHaveLength(1);
    expect(
      again.steps.find((s) => s.toolId === 'layer:transform')?.values.angle,
    ).toBeCloseTo(5.71 + 0.29, 1);
    expect(
      straightenAlong(EMPTY, { x: 0, y: 0.5 }, { x: 1, y: 0.5 }, FRAME),
    ).toBeNull();
    // Nearly upright: made upright.
    expect(
      straightenAlong(EMPTY, { x: 0.5, y: 0 }, { x: 0.51, y: 1 }, FRAME)
        ?.result,
    ).toBeCloseTo(1.15, 1);
  });
});

describe('the count tool', () => {
  test('numbers marks in groups, takes one away, clears', () => {
    const first = addCounts(EMPTY, [
      { x: 10, y: 10 },
      { x: 20, y: 20 },
    ]);
    expect(first?.result.numbers).toEqual([1, 2]);
    let photo = after(EMPTY, first);
    expect(photo.layout?.counts?.[0]).toMatchObject({
      name: 'Count Group 1',
      color: '#ff0000',
      visible: true,
    });
    const more = addCounts(photo, [{ x: 30, y: 30 }]);
    expect(more?.result.numbers).toEqual([3]);
    photo = after(photo, more);
    photo = after(photo, removeCount(photo, 'Count Group 1', 1));
    expect(photo.layout?.counts?.[0].points).toEqual([
      { x: 20, y: 20 },
      { x: 30, y: 30 },
    ]);
    const group = addCountGroup(photo, { name: 'Birds' });
    photo = after(photo, group);
    expect(photo.layout?.counts?.[1].color).toBe('#00a0ff');
    photo = after(photo, addCounts(photo, [{ x: 5, y: 5 }], 'Birds'));
    expect(addCounts(photo, [{ x: 5, y: 5 }], 'Fish')).toBeNull();
    photo = after(
      photo,
      changeCountGroup(photo, 'Birds', {
        color: '#000000',
        visible: false,
        marker: 99,
      }),
    );
    expect(photo.layout?.counts?.[1]).toMatchObject({
      color: '#000000',
      visible: false,
      marker: 10,
    });
    photo = after(photo, clearCounts(photo, 'Count Group 1'));
    expect(photo.layout?.counts?.map((g) => g.points.length)).toEqual([0, 1]);
    photo = after(photo, changeCountGroup(photo, 'Birds', { remove: true }));
    expect(photo.layout?.counts).toHaveLength(1);
  });

  test('kept in the file, and moved with the canvas', () => {
    const photo = after(EMPTY, addCounts(EMPTY, [{ x: 10, y: 20 }]));
    expect(readDocument(savedDocument(photo)).layout?.counts).toEqual(
      photo.layout?.counts,
    );
    const grown = after(
      photo,
      resizeCanvas(
        photo,
        { width: 1000, height: 600 },
        { width: 1200, height: 800 },
      ),
    );
    expect(grown.layout?.counts?.[0].points).toEqual([{ x: 110, y: 120 }]);
  });
});
