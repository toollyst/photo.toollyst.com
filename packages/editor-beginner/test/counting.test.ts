import type { CountAsk, CountReport } from '@photo/engine';
import { beforeEach, describe, expect, test, vi } from 'vitest';

/*
 * What the window asks the render worker to count: one picture at a time,
 * the newest there is, never one that was left behind.
 */

type Asked = {
  ask: CountAsk;
  answer: (chain: string, preview?: boolean) => Promise<void>;
  refuse: () => Promise<void>;
};
const asked: Asked[] = [];

vi.mock('@photo/engine', async (original) => ({
  ...(await original<typeof import('@photo/engine')>()),
  renderEngine: {
    count: (_photoId: string, ask: CountAsk) =>
      new Promise<CountReport>((resolve, reject) => {
        const settled = () => new Promise<void>((done) => setTimeout(done));
        asked.push({
          ask,
          answer: (chain, preview = false) => {
            const marks = { close: () => {}, chain } as unknown as ImageBitmap;
            resolve({ chain, preview, width: 10, height: 10, marks });
            return settled();
          },
          refuse: () => {
            reject(new Error('not calculated yet'));
            return settled();
          },
        });
      }),
  },
}));

const { usePhotoStore } = await import('@photo/editor');
const { watchMarks } = await import('../src/shared/model/stage/counting');

/** The photo's picture after its one step, as the worker last reported it. */
const picture = (chain: string | null, computing = false, preview = false) =>
  usePhotoStore.setState({
    computing: { p: computing },
    results: {
      p: {
        steps: chain && !preview ? { s: { chain } } : {},
        previews: chain && preview ? { s: { chain } } : undefined,
      },
    },
  } as unknown as ReturnType<typeof usePhotoStore.getState>);

const VIEW = 'highlights' as const;
let given: string[] = [];
let stop = () => {};
const watch = (view: Parameters<typeof watchMarks>[2]['view'] = VIEW) => {
  const watched = watchMarks('p', 's', { view }, (marks, of) =>
    given.push(
      typeof of === 'object' && 'range' in of
        ? `${(marks as unknown as { chain: string }).chain} ${of.range}`
        : (marks as unknown as { chain: string }).chain,
    ),
  );
  stop = watched.stop;
  return watched;
};
const reach = (range: number) =>
  ({ reach: 'point', color: '#336699', range }) as const;

beforeEach(async () => {
  stop();
  for (const { refuse } of asked.splice(0)) await refuse();
  asked.length = 0;
  given = [];
  picture(null);
});

describe('counting what is shown', () => {
  test('asks for one picture at a time, then for the newest there is', async () => {
    picture('a', true, true);
    watch();
    expect(asked).toHaveLength(1);
    expect(asked[0].ask.marks).toEqual({ view: VIEW, side: 1024 });
    // Two more pictures while it is counted: only the last is asked for.
    picture('b', true, true);
    picture('c', true, true);
    expect(asked).toHaveLength(1);
    await asked[0].answer('a', true);
    expect(asked).toHaveLength(2);
    await asked[1].answer('c', true);
    expect(given).toEqual(['a', 'c']);
    expect(asked).toHaveLength(2);
  });

  test('once it rests, counts the full picture larger, and then nothing more', async () => {
    picture('a', true, true);
    watch();
    await asked[0].answer('a', true);
    picture('a', false);
    expect(asked).toHaveLength(2);
    expect(asked[1].ask.marks?.side).toBe(2048);
    await asked[1].answer('a');
    picture('a', false);
    expect(asked).toHaveLength(2);
  });

  test('an answer about a picture left behind (undone meanwhile) is let go', async () => {
    picture('a');
    watch();
    await asked[0].answer('a');
    picture('b');
    expect(asked).toHaveLength(2);
    picture('a');
    await asked[1].answer('b');
    expect(given).toEqual(['a']);
    expect(asked).toHaveLength(2);
  });

  test('one the worker didn’t have yet is asked for again once the photo changes, not before', async () => {
    picture('a', true, true);
    watch();
    await asked[0].refuse();
    expect(asked).toHaveLength(1);
    picture('a', true, true);
    expect(asked).toHaveLength(2);
    await asked[1].answer('a', true);
    expect(given).toEqual(['a']);
  });

  test('what is looked for moves without a stop: each answer is shown, then the newest asked', async () => {
    picture('a', true, true);
    const { look } = watch(reach(50));
    look(reach(51));
    look(reach(52));
    // The hand moves on before the first is in: it is shown all the same.
    expect(asked).toHaveLength(1);
    await asked[0].answer('a', true);
    expect(given).toEqual(['a 50']);
    expect(asked).toHaveLength(2);
    expect(asked[1].ask.marks?.view).toEqual(reach(52));
    look(reach(53));
    await asked[1].answer('a', true);
    await asked[2].answer('a', true);
    expect(given).toEqual(['a 50', 'a 52', 'a 53']);
    // The same again: it is there.
    look(reach(53));
    expect(asked).toHaveLength(3);
  });

  test('stopped, asks for nothing', async () => {
    picture('a');
    watch();
    await asked[0].answer('a');
    stop();
    picture('b');
    expect(asked).toHaveLength(1);
  });
});
