import {
  eraseStrokes,
  insertStep,
  marginOf,
  type PhotoDocument,
  retouchOn,
  updateStepValues,
  withMargin,
  withStrokeMargin,
} from '@photo/doc';
import { historyOf, usePhotoStore } from '@photo/editor';
import type { Stroke } from '@photo/engine';
import { beforeEach, expect, test } from 'vitest';

import {
  isErasing,
  noteFillsDrawn,
  unseenHoles,
} from '../src/shared/model/tools/erasing';
import { stopLongLayer } from '../src/shared/model/tools/long-layer';

/*
 * Stopping a fill a hand asked for with a brush: only what was never seen
 * filled goes, whichever fill was at work (docs/build/items/S-30.md).
 */

const FRAME = { width: 3000, height: 2000 };
const blob = new Blob();
const store = () => usePhotoStore.getState();
const photo = () => store().photos.p;
const undos = () => historyOf(store(), 'p').undo.length;

const dot = (x: number, y: number, size = 3): Stroke =>
  withStrokeMargin({ size, points: [x, y] }, 0.5);

const erase = (...strokes: Stroke[]) =>
  store().edit('p', (now, others) =>
    eraseStrokes(
      now,
      { strokes, on: retouchOn(now), fill: 'model' },
      { frame: FRAME },
      others,
    ),
  );

/** The fills are drawn as the photo is now: their first, smaller pictures, or whole; `only` one of them. */
function drawn(how: 'first' | 'whole', only?: string) {
  noteFillsDrawn('p', (id) => (!only || id === only ? how : 'no'));
  if (how === 'first') return;
  const picture = {
    ...FRAME,
    thumbUrl: '',
    passthrough: false,
    summary: '',
    chain: '',
  };
  const ids = photo().steps.map(({ id }) => id);
  store().setStepResults(
    'p',
    Object.fromEntries(ids.map((id) => [id, { ...picture, chain: id }])),
    [],
  );
}

const atWork = (at: number) =>
  usePhotoStore.setState({
    computing: { p: true },
    progress: { p: { done: 1, total: 9, step: photo().steps[at].id } },
  });

const picture = (doc: Pick<PhotoDocument, 'steps'>) =>
  JSON.stringify(
    doc.steps.map(({ id, values, enabled }) => [id, values, enabled]),
  );

beforeEach(() => {
  store().removePhoto('p');
  store().addPhotos([
    {
      id: 'p',
      name: 'p',
      source: {
        blob,
        url: '',
        thumbUrl: '',
        thumbBlob: blob,
        ...FRAME,
        type: 'image/png',
        size: 0,
      },
      steps: [],
      groups: {},
      selection: { kind: 'output' },
      createdAt: 0,
      updatedAt: 0,
    },
  ]);
});

test('the third hole stopped as it is filled goes alone: the two before are as they were', () => {
  erase(dot(0.1, 0.1));
  drawn('whole');
  erase(dot(0.9, 0.1));
  drawn('whole');
  expect(isErasing('p')).toBe(false);
  const two = picture(photo());
  erase(dot(0.5, 0.9));
  expect(unseenHoles('p').size).toBe(1);
  expect(photo().steps).toHaveLength(1);
  atWork(0);
  stopLongLayer('p');
  expect(picture(photo())).toBe(two);
  expect(undos()).toBe(2);
});

test('painted on while it is filled and stopped, it is as it was before the first of them', () => {
  erase(dot(0.1, 0.1));
  drawn('whole');
  const one = picture(photo());
  erase(dot(0.7, 0.7));
  erase(dot(0.71, 0.7));
  erase(dot(0.72, 0.7));
  atWork(0);
  stopLongLayer('p');
  expect(picture(photo())).toBe(one);
  expect(undos()).toBe(1);
  expect(isErasing('p')).toBe(false);
});

test('a neighbor filled again for an edit is a part of it: stopped there, only that edit goes', () => {
  erase(dot(0.4, 0.5, 20));
  drawn('whole');
  // It reads the first: a layer over it.
  erase(dot(0.55, 0.5, 6));
  drawn('whole');
  expect(photo().steps).toHaveLength(2);
  const both = picture(photo());
  // The first made wider; its first picture is seen, the neighbor is at work.
  erase(dot(0.4, 0.66, 6));
  const [first] = photo().steps;
  drawn('first', first.id);
  atWork(photo().steps.length - 1);
  stopLongLayer('p');
  expect(picture(photo())).toBe(both);
  expect(undos()).toBe(2);
});

test('seen once, its full size stopped takes back the edit that asked for it', () => {
  erase(dot(0.1, 0.1));
  drawn('whole');
  const one = picture(photo());
  erase(dot(0.9, 0.9));
  drawn('first');
  expect(isErasing('p')).toBe(false);
  atWork(0);
  stopLongLayer('p');
  expect(picture(photo())).toBe(one);
});

test('something else done since stays: what was erased goes in an edit of its own', () => {
  erase(dot(0.1, 0.1));
  drawn('whole');
  erase(dot(0.9, 0.9));
  store().edit('p', (now, others) =>
    insertStep(now, {
      toolId: 'layer:adjust',
      index: now.steps.length,
      values: { exposure: 20 },
      others,
    }),
  );
  const before = undos();
  atWork(0);
  stopLongLayer('p');
  expect(undos()).toBe(before + 1);
  expect(photo().steps.map(({ toolId }) => toolId)).toEqual([
    'layer:inpaint',
    'layer:adjust',
  ]);
  const holes = photo().steps[0].values;
  store().undo('p');
  expect(photo().steps[0].values).not.toEqual(holes);
});

test('filled again for its margin, or what is under it, it is turned off, its holes kept', () => {
  erase(dot(0.1, 0.1));
  drawn('whole');
  store().edit('p', (now) => {
    const [step] = now.steps;
    expect(marginOf(step.values)).not.toBeNull();
    const values = withMargin(step.values, 2);
    return (
      values && updateStepValues(now, step.id, { ...step.values, ...values })
    );
  });
  const values = photo().steps[0].values;
  atWork(0);
  stopLongLayer('p');
  expect(photo().steps[0].enabled).toBe(false);
  expect(photo().steps[0].values).toEqual(values);
});
