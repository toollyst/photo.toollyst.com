import { type Photo, usePhotoStore, useProposalStore } from '@photo/editor';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import {
  endLooks,
  type Look,
  lookOver,
  pressLook,
  useLooks,
  watchLooks,
} from '../src/shared/model/stage/looks';

/*
 * What a grid offers, seen on the photo before it is put on: one drawn at a
 * time, only the last of those passed over, the one before it there until
 * then, and the photo itself the moment nothing is looked at.
 */

/** Pictures asked for and not given yet, in order. */
const asked = vi.hoisted(
  () => [] as { key: string; give: () => void; fail: () => void }[],
);
vi.mock('@photo/editor', async (original) => ({
  ...(await original<typeof import('@photo/editor')>()),
  pictureWith: (_: string, { steps }: { steps: { id: string }[] }) =>
    new Promise((resolve, reject) => {
      const key = steps[0].id;
      asked.push({
        key,
        give: () => resolve({ key, close: () => closed.push(key) }),
        fail: () => reject(new Error('calculated in between')),
      });
    }),
  stepPictureSoon: async () => null,
}));
vi.stubGlobal('requestAnimationFrame', (next: () => void) => setTimeout(next));

const closed: string[] = [];
const P = 'p';
const settled = () => new Promise((next) => setTimeout(next, 0));
const look = (key: string): Look => ({
  photoId: P,
  key,
  make: () => ({
    steps: [{ id: key, toolId: 'layer:lut', values: {}, enabled: true }],
    groups: {},
  }),
});
/** The photo as it is. */
const same = (key: string): Look => ({ photoId: P, key, make: () => null });

const shown: (string | null)[] = [];
let stop = () => {};

beforeEach(() => {
  asked.length = 0;
  closed.length = 0;
  shown.length = 0;
  useLooks.setState({ over: null, pressed: null });
  useProposalStore.setState({ proposals: {} });
  usePhotoStore.setState({
    photos: { [P]: { id: P, steps: [], groups: {} } as unknown as Photo },
  });
  stop = watchLooks(P, (looked) => {
    shown.push(looked?.image ? looked.look.key : null);
  });
});
afterEach(() => stop());

describe('looking over a grid', () => {
  test('draws one at a time and skips those only passed over; the last stays until the next is there', async () => {
    lookOver(look('a'));
    await settled();
    expect(asked.map(({ key }) => key)).toEqual(['a']);
    for (const key of ['b', 'c', 'd']) lookOver(look(key));
    await settled();
    expect(asked).toHaveLength(1);
    asked[0].give();
    await settled();
    // The one asked for shows; then the last, the two between never drawn.
    expect(asked.map(({ key }) => key)).toEqual(['a', 'd']);
    expect(shown).toEqual(['a']);
    asked[1].give();
    await settled();
    expect(shown).toEqual(['a', 'd']);
  });

  test('left, the photo is back at once, and a picture on its way is let go', async () => {
    lookOver(look('a'));
    await settled();
    asked[0].give();
    await settled();
    lookOver(look('b'));
    await settled();
    lookOver(null);
    expect(shown).toEqual(['a', null]);
    asked[1].give();
    await settled();
    expect(shown).toEqual(['a', null]);
    expect(closed).toEqual(['b']);
  });

  test('on what the photo has already, the photo itself shows', async () => {
    lookOver(look('a'));
    await settled();
    asked[0].give();
    await settled();
    lookOver(same('on'));
    await settled();
    expect(shown).toEqual(['a', null]);
  });

  test('an agent’s proposal is what shows', async () => {
    lookOver(look('a'));
    await settled();
    asked[0].give();
    await settled();
    useProposalStore.setState({ proposals: { [P]: {} as never } });
    expect(shown).toEqual(['a', null]);
    lookOver(look('b'));
    await settled();
    expect(asked).toHaveLength(1);
  });

  test('asked again when the photo was calculated in between', async () => {
    lookOver(look('a'));
    await settled();
    asked[0].fail();
    await vi.waitFor(() => expect(asked).toHaveLength(2));
    asked[1].give();
    await settled();
    expect(shown).toEqual(['a']);
  });

  test('closed, nothing more is looked at', async () => {
    lookOver(look('a'));
    await settled();
    asked[0].give();
    await settled();
    endLooks(P);
    expect(shown).toEqual(['a', null]);
  });
});

test('one pressed stays on the stage until the photo itself has it', async () => {
  let put = () => {};
  const done = pressLook(
    look('a'),
    () =>
      new Promise<void>((resolve) => {
        put = resolve;
      }),
  );
  await settled();
  asked[0].give();
  await settled();
  // The mouse leaves while the file is read.
  lookOver(look('a'));
  lookOver(null);
  expect(shown).toEqual(['a']);
  put();
  await done;
  expect(shown).toEqual(['a', null]);
});
