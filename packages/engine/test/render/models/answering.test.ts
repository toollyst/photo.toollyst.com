import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import {
  type Answering,
  type Asker,
  answered,
  type Keeping,
  NOT_KEPT,
  type Question,
  UNDER,
} from '../../../src/render/models/answering';
import {
  type KnownAnswers,
  type StepAnswer,
  slotOf,
} from '../../../src/render/models/kept-answer';
import {
  connectModels,
  forgetSessions,
  modelPort,
} from '../../../src/render/models/onnx';

/*
 * A model is asked only for what nobody has: an answer the photo's list
 * says still holds is taken whatever the pixels are, one the step had is
 * found by them whichever model gave it, and a new step gets the current
 * model's. Which model that is, is asked without opening it.
 */

/** The models the window names, and what else was asked of the model worker. */
let current = 'new-1';
const asked: string[] = [];

beforeAll(() => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = ({ data }) => {
    asked.push(data.type);
    port1.postMessage({ id: data.id, value: current });
  };
  (port1 as unknown as { unref?: () => void }).unref?.();
  (port2 as unknown as { unref?: () => void }).unref?.();
  connectModels(() => {});
  modelPort(port2);
});

afterEach(() => {
  asked.length = 0;
  current = 'new-1';
  forgetSessions('sky');
});

/** Answers by key, and how many times a model was run. */
function shelf(kept: Record<string, string> = {}) {
  const on = new Map(Object.entries(kept));
  let runs = 0;
  const keeping: Keeping<string> = {
    read: async (key) => on.get(key) ?? null,
    keep: (key, value) => void on.set(key, value),
  };
  return {
    on,
    keeping,
    runs: () => runs,
    run: async () => {
      runs++;
      await new Promise((done) => setTimeout(done, 5));
      return `run ${runs}`;
    },
  };
}

/** A sky looked for on a picture whose pixels hash to `hash`. */
const sky = (hash = 'aa', more: Partial<Question> = {}): Question => ({
  kind: 'sky',
  item: 'sky',
  on: { width: 40, height: 30 },
  hash: async () => hash,
  missing: 'No sky model.',
  ...more,
});

function asking(step: string, known?: KnownAnswers) {
  const used: StepAnswer[] = [];
  const answers: Answering = {
    photo: {},
    size: 'full',
    known: () => known,
    used: (answer) => used.push(answer),
  };
  return { used, asker: { answers, step, look: UNDER } satisfies Asker };
}

const place = { size: 'full', ask: 'sky', look: UNDER } as const;
const known = (more: Partial<KnownAnswers>): KnownAnswers => ({
  bound: {},
  keys: {},
  ...more,
});

describe('what a model said before', () => {
  it('that still holds is taken whatever its pixels, and no model is even named', async () => {
    const { on, keeping, run, runs } = shelf({ 'sky-old-1-zz': 'kept' });
    const bound = {
      [slotOf({ step: 's', ...place })]: {
        key: 'sky-old-1-zz',
        on: [40, 30] as const,
      },
    };
    const { asker, used } = asking('s', known({ bound }));
    // A picture a hair off: another hash.
    expect(await answered(sky('aa'), asker, keeping, run)).toBe('kept');
    expect(used).toEqual([
      { step: 's', key: 'sky-old-1-zz', on: [40, 30], ...place },
    ]);
    expect(asked).toEqual([]);
    expect(runs()).toBe(0);
    // Another step, another place asked about, or a picture of another size: not its.
    const other = asking('t', known({ bound }));
    expect(await answered(sky('aa'), other.asker, keeping, run)).toBe('run 1');
    const smaller = sky('bb', { on: { width: 20, height: 15 } });
    expect(await answered(smaller, asker, keeping, run)).toBe('run 2');
    // Gone from the disk: asked again, never drawn without.
    on.delete('sky-old-1-zz');
    expect(await answered(sky('cc'), asker, keeping, run)).toBe('run 3');
  });

  it('a step had of the same pixels is its own whichever model gave it; a new step gets the current one’s', async () => {
    const { keeping, run, runs } = shelf({ 'sky-old-1-aa': 'old' });
    const keys = { s: ['sky-old-1-aa'] };
    const mine = asking('s', known({ keys }));
    expect(await answered(sky(), mine.asker, keeping, run)).toBe('old');
    expect(asked).toEqual([]);
    const fresh = asking('t', known({ keys }));
    expect(await answered(sky(), fresh.asker, keeping, run)).toBe('run 1');
    expect(fresh.used[0].key).toBe('sky-new-1-aa');
    // Kept from now on, for whoever asks.
    expect(await answered(sky(), undefined, keeping, run)).toBe('run 1');
    expect(runs()).toBe(1);
    expect(asked).toEqual(['model-of']);
    // Another question about the same pixels is another answer.
    expect(
      await answered(
        sky('aa', { ask: '[1]', named: 'q1' }),
        mine.asker,
        keeping,
        run,
      ),
    ).toBe('run 2');
    expect(mine.used.at(-1)).toMatchObject({
      key: 'sky-new-1-q1-aa',
      ask: 'sky [1]',
    });
  });

  it('is worked out once for all who ask meanwhile, and again after a failure', async () => {
    const { keeping, run, runs } = shelf();
    const one = asking('s');
    const two = asking('t');
    const both = await Promise.all([
      answered(sky(), one.asker, keeping, run),
      answered(sky(), two.asker, keeping, run),
    ]);
    expect(both).toEqual(['run 1', 'run 1']);
    expect(runs()).toBe(1);
    expect([...one.used, ...two.used].map(({ step }) => step)).toEqual([
      's',
      't',
    ]);
    const failing = answered(sky('dd'), one.asker, keeping, async () => {
      throw new Error('no');
    });
    await expect(failing).rejects.toThrow('no');
    expect(await answered(sky('dd'), one.asker, keeping, run)).toBe('run 2');
  });

  it('asks which model it is once, until one is updated', async () => {
    const { keeping, run } = shelf();
    await answered(sky('aa'), undefined, keeping, run);
    await answered(sky('bb'), undefined, keeping, run);
    expect(asked).toEqual(['model-of']);
    current = 'new-2';
    forgetSessions('sky');
    const { asker, used } = asking('s');
    await answered(sky('aa'), asker, keeping, run);
    expect(used[0].key).toBe('sky-new-2-aa');
  });

  it('and nothing else is asked for a picture looked back at', async () => {
    const { keeping, run, runs, on } = shelf({ 'sky-new-1-aa': 'kept' });
    const back = asking('s', known({ keys: { s: ['sky-old-1-bb'] } }));
    const asker: Asker = {
      ...back.asker,
      answers: { ...back.asker.answers, keptOnly: {} },
    };
    expect(await answered(sky('aa'), asker, keeping, run)).toBe('kept');
    await expect(answered(sky('bb'), asker, keeping, run)).rejects.toBe(
      NOT_KEPT,
    );
    // One the photo's own run is having worked out isn't waited for.
    const working = answered(sky('cc'), asking('s').asker, keeping, run);
    await expect(answered(sky('cc'), asker, keeping, run)).rejects.toBe(
      NOT_KEPT,
    );
    expect(await working).toBe('run 1');
    expect(runs()).toBe(1);
    // Kept under another model's name: found, as for the photo itself.
    on.set('sky-old-1-bb', 'older');
    expect(await answered(sky('bb'), asker, keeping, run)).toBe('older');
  });
});
