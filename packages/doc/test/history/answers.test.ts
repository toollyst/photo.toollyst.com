import type { AnswerLook, StepAnswer } from '@photo/engine';
import { describe, expect, it } from 'vitest';
import {
  answerKeys,
  answersAfter,
  answersIn,
  answersOn,
  answersUnsaid,
  listed,
  NO_ANSWERS,
  type PhotoDocument,
  readAnswers,
  retargetAnswers,
  type Step,
  takeSnapshot,
} from '../../src';

const step = (id: string, more: Partial<Step> = {}): Step => ({
  id,
  toolId: 'layer:denoise',
  values: { strength: 50 },
  enabled: true,
  ...more,
});
const photo = (...ids: string[]) => ({
  steps: ids.map((id) => step(id)),
  groups: {},
  selection: { kind: 'output' as const },
});
const UNDER: AnswerLook = { saw: 'under' };
const answer = (
  step: string,
  key: string,
  more: Partial<StepAnswer> = {},
): StepAnswer => ({
  step,
  key,
  size: 'full',
  ask: 'subject',
  on: [30, 20],
  look: UNDER,
  ...more,
});
const drew = (
  answers: StepAnswer[],
  done: Record<string, readonly string[]> = {},
) => ({ answers, done: new Map(Object.entries(done)) });
const keys = (answers: { key: string }[]) => answers.map(({ key }) => key);

describe('what models answered for a photo', () => {
  it('is what each step was last drawn with, all of it once the step is drawn', () => {
    const steps = photo('a', 'b');
    const first = answersAfter(
      [],
      steps,
      drew([
        answer('a', 'f1'),
        answer('a', 'c1', { size: 'copy' }),
        answer('a', 'hole-1', { ask: 'erase 1' }),
        answer('b', 'sky-1', { ask: 'sky' }),
      ]),
    );
    // Something under it changed: its copy is there, its full size not yet.
    const part = answersAfter(
      first,
      steps,
      drew([answer('a', 'c2', { size: 'copy' })]),
    );
    expect(keys(part)).toEqual(['f1', 'hole-1', 'sky-1', 'c2']);
    // All of it: one hole fewer, and nothing left of what it was.
    const now = drew([answer('a', 'f2'), answer('a', 'c2', { size: 'copy' })], {
      a: [],
    });
    expect(keys(answersAfter(part, steps, now))).toEqual(['sky-1', 'f2', 'c2']);
    // Drawn, and with nothing a model said: its mask was taken off.
    expect(keys(answersAfter(first, steps, drew([], { a: [] })))).toEqual([
      'sky-1',
    ]);
  });

  it('stays for a step that is hidden, failed, or gone till it is brought back', () => {
    const before = [answer('a', 'f1'), answer('b', 'f2'), answer('c', 'f3')];
    const now = {
      ...photo(),
      steps: [step('a', { enabled: false }), step('b')],
    };
    const done = drew([], { a: [], b: ['b'] });
    expect(keys(answersAfter(before, now, done))).toEqual(['f1', 'f2', 'f3']);
    // What is kept is what the photo has.
    expect(
      answerKeys(answersIn(now, { document: listed(before), snapshots: {} })),
    ).toEqual(['f1', 'f2']);
  });

  it('is a layer’s as one, by its last step, and a hidden layer’s that others draw by it is theirs', () => {
    const groups = {
      g: { id: 'g', name: 'G', enabled: true, board: true },
      m: { id: 'm', name: 'M', enabled: false, board: true },
    };
    const steps = [
      step('m0', { toolId: 'layer:board', values: {}, groupId: 'm' }),
      step('g0', {
        toolId: 'layer:board',
        values: { mask: 'layer', maskLayer: 'm' },
        groupId: 'g',
      }),
      step('g1', { groupId: 'g' }),
      step('g2', { groupId: 'g', enabled: false }),
    ];
    const now = { ...photo(), steps, groups };
    const before = [
      answer('g0', 'own'),
      answer('g1', 'on'),
      answer('g2', 'hidden'),
      answer('m0', 'sky', { by: 'g0' }),
      answer('m0', 'part', { for: 'g1' }),
    ];
    // Only its last step tells that all of the layer is drawn.
    const some = drew([], { g1: [] });
    expect(answersAfter(before, now, some)).toHaveLength(5);
    const whole = drew([answer('m0', 'sky', { by: 'g0' })], { g2: [] });
    expect(keys(answersAfter(before, now, whole))).toEqual(['hidden', 'sky']);
    // One on it failed: what it had stays, the others' goes.
    const failed = drew([], { g2: ['g0'] });
    expect(keys(answersAfter(before, now, failed))).toEqual([
      'own',
      'hidden',
      'sky',
    ]);
    // The layer they are for gone, so are they.
    const without = { ...now, steps: steps.slice(0, 1) };
    expect(
      answerKeys(
        answersIn(without, { document: listed(before), snapshots: {} }),
      ),
    ).toEqual([]);
  });

  it('loses what is gone from the photo, and keeps a snapshot’s own', () => {
    const [snapshot] = takeSnapshot([], photo('a', 'b'), 'Before', 0, 's1');
    const answers = {
      document: listed([answer('a', 'new'), answer('gone', 'old')]),
      snapshots: {
        s1: listed([answer('a', 'old')]),
        s0: listed([answer('a', 'older')]),
      },
    };
    const kept = answersIn({ ...photo('a'), snapshots: [snapshot] }, answers);
    expect(answerKeys(kept)).toEqual(['new', 'old']);
    expect(Object.keys(kept.snapshots)).toEqual(['s1']);
    // The layer deleted: nothing of the document's; the snapshot still has it.
    expect(
      answerKeys(answersIn({ ...photo(), snapshots: [snapshot] }, answers)),
    ).toEqual(['old']);
    // Its snapshots not read: as they were kept.
    expect(answersIn(photo(), answers).snapshots).toBe(answers.snapshots);
  });

  it('reads back as it was kept, and nothing that is no key', () => {
    const answers = {
      document: listed([
        { ...answer('a', 'subject-u2netp-320-1-12x8-0af'), now: { p2: 17 } },
        answer('a', 'object-sam2.1-1f-12x8-0af', {
          size: 'copy',
          ask: 'object [1]',
          look: { saw: 'own', to: 'b', through: true, with: ['m'] },
          by: 'h',
        }),
        answer('m', 'sky-1', { ask: 'sky', for: 'a' }),
      ]),
      snapshots: { s: listed([answer('a', 'c')]) },
    };
    expect(readAnswers(JSON.parse(JSON.stringify(answers)))).toEqual(answers);
    const { document } = readAnswers({
      document: {
        a: { full: '../work.json', copy: 3 },
        b: 'x',
        c: {
          more: [
            { ...answer('c', '../x') },
            { ...answer('c', 'k'), look: { saw: 'elsewhere' } },
            { ...answer('c', 'k'), on: [0, 3] },
            { ...answer('c', 'k'), size: 'half' },
          ],
        },
      },
      snapshots: [],
    });
    expect(document).toEqual({});
    expect(readAnswers(undefined)).toEqual(NO_ANSWERS);
  });

  it('reads the first lists, the noise model’s by their pixels, and says them so still', () => {
    const first = {
      document: { a: { full: 'denoise-scunet-12x8-0af', copy: 'c' } },
      snapshots: { s: { a: { copy: 'c' } } },
    };
    const read = readAnswers(JSON.parse(JSON.stringify(first)));
    expect(read).toEqual(first);
    expect(answerKeys(read)).toEqual(['denoise-scunet-12x8-0af', 'c']);
    // As kept again, the same; drawn, with what it is of beside.
    expect(listed(answersOn(read.document))).toEqual(first.document);
    const drawn = answersAfter(
      answersOn(read.document),
      photo('a'),
      drew([answer('a', 'denoise-scunet-12x8-0af', { ask: 'denoise' })], {
        a: [],
      }),
    );
    expect(listed(drawn).a).toMatchObject({
      full: 'denoise-scunet-12x8-0af',
      more: [{ look: UNDER }],
    });
    expect(listed(drawn).a.copy).toBeUndefined();
  });

  it('names the photos it saw by the ids they have when a project opens', () => {
    const list = {
      document: listed([{ ...answer('a', 'k'), now: { p: 5, q: 6 } }]),
      snapshots: { s: listed([{ ...answer('a', 'l'), now: { p: 5 } }]) },
    };
    const moved = retargetAnswers(list, { p: 'new' });
    expect(answersOn(moved.document)[0].now).toEqual({ new: 5, q: 6 });
    expect(answersOn(moved.snapshots.s)[0].now).toEqual({ new: 5 });
  });

  it('is said to hold nowhere once it is on other files, and is all there still', () => {
    const said = listed([{ ...answer('a', 'f1'), now: { p: 5 } }]);
    const { document, snapshots } = answersUnsaid({
      document: said,
      snapshots: { s: said },
    });
    expect(document).toEqual(listed([answer('a', 'f1')]));
    expect(snapshots).toEqual({ s: document });
  });
});

describe('what was found for no layer', () => {
  const answer = (ask: string, key: string) => ({
    key,
    ask,
    size: 'full' as const,
    on: [100, 80] as const,
    look: { saw: 'apart' as const },
  });
  const selecting = (kind: 'sky' | 'subject'): PhotoDocument => ({
    steps: [],
    groups: {},
    selection: { kind: 'output' },
    area: {
      parts: [{ op: 'add', shape: { kind, upTo: 'photo' } }],
      feather: 0,
      invert: false,
    },
  });
  const list = (asked: ReturnType<typeof answer>[]) => ({
    ...NO_ANSWERS,
    asked,
  });

  it('is kept while something selected is found by it, those of the last pictures', () => {
    const all = list([
      answer('sky', 'sky-1'),
      answer('subject', 'subject-1'),
      answer('sky', 'sky-2'),
      answer('sky', 'sky-3'),
    ]);
    expect(
      answersIn(selecting('sky'), all).asked?.map(({ key }) => key),
    ).toEqual(['sky-2', 'sky-3']);
    expect(answerKeys(answersIn(selecting('subject'), all))).toEqual([
      'subject-1',
    ]);
    const { area: _, ...nothing } = selecting('sky');
    expect(answersIn(nothing, all)).toEqual(NO_ANSWERS);
    // Of a mask's own, to be found again with other values.
    const masked: PhotoDocument = {
      ...nothing,
      steps: [
        {
          id: 'a',
          toolId: 'layer:adjust',
          enabled: true,
          values: {
            mask: 'area',
            maskSelection: {
              parts: [
                {
                  op: 'add',
                  shape: {
                    kind: 'pixels',
                    asset: 'x',
                    found: { kind: 'subject' },
                  },
                },
              ],
              feather: 0,
              invert: false,
            },
          },
        },
      ],
    };
    expect(answerKeys(answersIn(masked, all))).toEqual(['subject-1']);
  });

  it('of things found by their name is kept for each of them, however many', () => {
    const boxes = Array.from({ length: 20 }, (_, i) => ({
      x: i / 20,
      y: 0,
      width: 0.04,
      height: 0.1,
    }));
    const all = list([
      answer('names', 'names-1'),
      ...boxes.map((_, i) => answer(`object ${i}`, `object-${i}`)),
    ]);
    const { area: _, ...photo } = selecting('sky');
    const named: PhotoDocument = {
      ...photo,
      area: {
        parts: [{ op: 'add', shape: { kind: 'named', words: 'chair', boxes } }],
        feather: 0,
        invert: false,
      },
    };
    expect(answersIn(named, all).asked).toHaveLength(21);
  });

  it('is read as it was written', () => {
    const all = list([answer('thing abc', 'thing-1')]);
    expect(readAnswers(JSON.parse(JSON.stringify(all)))).toEqual(all);
  });
});
