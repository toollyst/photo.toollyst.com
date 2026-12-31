import { describe, expect, test } from 'vitest';

import { type PhotoDocument, replayChange } from '../../src/index';

const document = (
  steps: Record<string, Record<string, unknown>>,
  groups: PhotoDocument['groups'] = {},
): PhotoDocument => ({
  steps: Object.entries(steps).map(([id, values]) => ({
    id,
    toolId: 'layer:shape',
    enabled: true,
    values,
  })),
  groups,
  selection: { kind: 'output' },
});

const valuesIn = (layers: Pick<PhotoDocument, 'steps'>) =>
  Object.fromEntries(layers.steps.map((step) => [step.id, step.values]));

const start = document({ a: { x: 0, color: 'red' }, b: { x: 5 } });
const dragged = document({ a: { x: 3, color: 'red' }, b: { x: 8 } });

describe('what a drag changed', () => {
  test('goes onto the photo as it is now, what was changed meanwhile kept', () => {
    const now = document({
      a: { x: 1, color: 'blue' },
      new: { x: 1 },
      b: { x: 6 },
    });
    expect(valuesIn(replayChange(start, dragged, now))).toEqual({
      a: { x: 3, color: 'blue' },
      new: { x: 1 },
      b: { x: 8 },
    });
  });

  test('comes off it the same way', () => {
    const now = document({ a: { x: 3, color: 'blue' }, b: { x: 8 } });
    expect(valuesIn(replayChange(dragged, start, now))).toEqual({
      a: { x: 0, color: 'blue' },
      b: { x: 5 },
    });
  });

  test('passes over a layer that is gone', () => {
    const now = document({ b: { x: 6 } });
    expect(valuesIn(replayChange(start, dragged, now))).toEqual({
      b: { x: 8 },
    });
  });

  test('a value the drag added goes when it is taken back', () => {
    const with2 = document({ a: { x: 0, color: 'red', y: 2 }, b: { x: 5 } });
    expect(valuesIn(replayChange(with2, start, with2))).toEqual(
      valuesIn(start),
    );
  });

  test('a layer moved as a whole keeps the name given meanwhile', () => {
    const group = { id: 'g', name: 'One', board: true } as never;
    const at = (more: object) =>
      document({}, { g: { ...(group as object), ...more } as never });
    expect(
      replayChange(at({}), at({ placement: 4 }), at({ name: 'Two' })).groups.g,
    ).toEqual({ id: 'g', name: 'Two', board: true, placement: 4 });
  });

  test('nothing changed: the same layers', () => {
    const now = document({ a: { x: 9 } });
    expect(replayChange(start, start, now).steps[0]).toBe(now.steps[0]);
  });
});
