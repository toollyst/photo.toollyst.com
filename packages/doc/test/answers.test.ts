import { describe, expect, it } from 'vitest';
import {
  answered,
  answerKeys,
  answersIn,
  NO_ANSWERS,
  readAnswers,
  type Step,
  takeSnapshot,
} from '../src';

const step = (id: string): Step => ({
  id,
  toolId: 'layer:denoise',
  values: { strength: 50 },
  enabled: true,
});
const photo = (...ids: string[]) => ({
  steps: ids.map(step),
  groups: {},
  selection: { kind: 'output' as const },
});

describe('what models drew for a photo', () => {
  it('is by step the last it was finished with; a step not told of keeps its last', () => {
    const first = answered(NO_ANSWERS, { a: { copy: 'c1' } });
    const both = answered(first, { a: { full: 'f1' } });
    expect(both.document).toEqual({ a: { copy: 'c1', full: 'f1' } });
    // Drawn again on a crop: only the copy is there so far.
    const again = answered(both, { a: { copy: 'c2' } });
    expect(again.document).toEqual({ a: { copy: 'c2', full: 'f1' } });
    // The same said again is the same list; a step off or running is not told of.
    expect(answered(again, { a: { full: 'f1' } })).toBe(again);
    expect(answered(again, {})).toBe(again);
  });

  it('loses what is gone from the photo, and keeps a snapshot’s own', () => {
    const [snapshot] = takeSnapshot([], photo('a', 'b'), 'Before', 0, 's1');
    const answers = {
      document: { a: { full: 'new' }, gone: { full: 'old' } },
      snapshots: { s1: { a: { full: 'old' } }, s0: { a: { full: 'older' } } },
    };
    const kept = answersIn({ ...photo('a'), snapshots: [snapshot] }, answers);
    expect(kept).toEqual({
      document: { a: { full: 'new' } },
      snapshots: { s1: { a: { full: 'old' } } },
    });
    expect(answerKeys(kept)).toEqual(['new', 'old']);
    // The layer deleted: nothing of the document's; the snapshot still has it.
    expect(
      answerKeys(answersIn({ ...photo(), snapshots: [snapshot] }, answers)),
    ).toEqual(['old']);
    // Its snapshots not read: as they were kept.
    expect(answersIn(photo(), answers).snapshots).toBe(answers.snapshots);
  });

  it('reads back as it was kept, and nothing that is no key', () => {
    const answers = {
      document: { a: { full: 'denoise-scunet-12x8-0af', copy: 'c' } },
      snapshots: { s: { a: { copy: 'c' } } },
    };
    expect(readAnswers(JSON.parse(JSON.stringify(answers)))).toEqual(answers);
    expect(
      readAnswers({
        document: { a: { full: '../work.json', copy: 3 }, b: 'x' },
        snapshots: [],
      }),
    ).toEqual(NO_ANSWERS);
    expect(readAnswers(undefined)).toEqual(NO_ANSWERS);
  });
});
