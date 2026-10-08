import { describe, expect, it } from 'vitest';

import type { HistoryEntry } from '../../src/entities/photo';
import { makingFromHistory } from '../../src/features/making/lib/from-history';
import { momentOf } from '../../src/features/making/lib/moments';

const doc = (ids: string[]) => ({
  steps: ids.map((id) => ({
    id,
    toolId: 'layer:text',
    values: { text: id },
    enabled: true,
  })),
  groups: {},
  selection: { kind: 'output' as const },
});

const entry = (
  label: string,
  ids: string[],
  note?: HistoryEntry['note'],
): HistoryEntry => ({
  label,
  before: doc(ids.slice(0, -1)),
  after: {
    ...doc(ids),
    area: { parts: [], feather: 0, invert: false },
  } as HistoryEntry['after'],
  at: 0,
  ...(note ? { note } : {}),
});

describe('the making of a photo', () => {
  it('is nothing before anything was done', () => {
    expect(makingFromHistory([])).toBeNull();
  });

  it('is by hand from plain edits, without a request or the marching ants', () => {
    const making = makingFromHistory(
      [entry('Add text', ['a']), entry('Add text', ['a', 'b'])],
      'ignored',
    );
    expect(making?.by).toBe('hand');
    expect(making?.asked).toBeUndefined();
    expect(making?.steps.map((s) => s.document.steps.length)).toEqual([1, 2]);
    expect(making?.steps[0]?.document).not.toHaveProperty('area');
  });

  it('is by AI when an agent noted its edits, with what it said', () => {
    const making = makingFromHistory(
      [entry('Warm light', ['a'], { tool: 'add_tool', say: 'Warmer.' })],
      'Make it cosy',
    );
    expect(making).toMatchObject({
      by: 'ai',
      asked: 'Make it cosy',
      steps: [{ label: 'Warm light', tool: 'add_tool', say: 'Warmer.' }],
    });
  });

  it('finds the moment a layer came in', () => {
    const making = makingFromHistory([
      entry('A', ['a']),
      entry('B', ['a', 'b']),
    ]);
    if (!making) throw new Error('no making');
    expect(momentOf(making, { stepId: 'b' })).toBe(1);
    expect(momentOf(making, { stepId: 'zz' })).toBe(-1);
  });
});
