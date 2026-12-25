import { describe, expect, it } from 'vitest';

import { traveled } from '../../src/features/area-selection/model/find';

/* Undo or Redo while something is looked for in the photo ends that: told from an edit by the photo's history. */

type Stacks = Parameters<typeof traveled>[1];

const entry = (label: string) =>
  ({ label }) as unknown as Stacks['undoStack'][string][number];
const [a, b, c] = ['a', 'b', 'c'].map(entry);
const stacks = (
  undo: Stacks['undoStack'][string],
  redo: Stacks['redoStack'][string],
): Stacks => ({
  undoStack: { p: undo },
  redoStack: { p: redo },
  leftStack: {},
  historyCut: {},
});

describe('a photo’s history between two states', () => {
  it('knows an Undo and a Redo', () => {
    expect(traveled('p', stacks([a, b], []), stacks([a], [b]))).toBe(true);
    expect(traveled('p', stacks([a], [b]), stacks([a, b], []))).toBe(true);
  });

  it('knows a step of many edits at once', () => {
    expect(traveled('p', stacks([a, b, c], []), stacks([], [c, b, a]))).toBe(
      true,
    );
    expect(traveled('p', stacks([], [c, b, a]), stacks([a, b, c], []))).toBe(
      true,
    );
  });

  it('knows an edit is neither, one that ends what could be redone too', () => {
    expect(traveled('p', stacks([a], []), stacks([a, b], []))).toBe(false);
    expect(traveled('p', stacks([a], [b]), stacks([a, c], []))).toBe(false);
    expect(traveled('p', stacks([], []), stacks([a], []))).toBe(false);
  });

  it('knows nothing of a photo with none, or of another photo’s', () => {
    expect(traveled('q', stacks([a, b], []), stacks([a], [b]))).toBe(false);
  });
});
