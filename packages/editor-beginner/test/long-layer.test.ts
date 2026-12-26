import { removeStep } from '@photo/doc';
import { historyOf, usePhotoStore } from '@photo/editor';
import { beforeEach, expect, test } from 'vitest';

import { stopLongLayer } from '../src/shared/model/long-layer';

/*
 * Stopping a layer that takes long: a fill drawn for the first time goes,
 * the photo as it was before it was asked for; one worked out again is
 * turned off, all it is set to kept.
 */

const blob = new Blob();
const store = () => usePhotoStore.getState();
const steps = () => store().photos.p.steps;
const undo = () => historyOf(store(), 'p').undo;

const fill = {
  id: 'fill',
  toolId: 'layer:inpaint',
  values: { fill: 'texture', sample: 'all' },
  overrides: {},
  enabled: true,
};

/** The fill put in as an edit, and at work on the photo itself. */
function filling() {
  store().edit('p', (photo) => ({
    label: 'Erase selection',
    steps: [...photo.steps, fill],
    selection: photo.selection,
    result: undefined,
  }));
  usePhotoStore.setState({
    progress: { p: { done: 3, total: 100, step: 'fill' } },
  });
}

/** The fill has been drawn once: its picture is there. */
const drawn = () =>
  usePhotoStore.setState((s) => ({
    results: {
      ...s.results,
      p: { ...s.results.p, steps: { fill: { width: 100, height: 100 } } },
    } as unknown as typeof s.results,
  }));

beforeEach(() => {
  usePhotoStore.setState({ photos: {}, order: [], tabs: [], results: {} });
  store().addPhotos([
    {
      id: 'p',
      name: 'p',
      source: {
        blob,
        url: '',
        thumbUrl: '',
        thumbBlob: blob,
        width: 100,
        height: 100,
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

test('a fill stopped while it is first drawn leaves the photo as it was', () => {
  filling();
  expect(steps()).toHaveLength(1);
  stopLongLayer('p');
  expect(steps()).toEqual([]);
  expect(undo()).toEqual([]);
});

test('it goes by itself when something else was done since', () => {
  filling();
  store().edit('p', (photo) => ({
    label: 'Add',
    steps: [...photo.steps, { ...fill, id: 'other', toolId: 'layer:adjust' }],
    selection: photo.selection,
    result: undefined,
  }));
  stopLongLayer('p');
  expect(steps().map(({ id }) => id)).toEqual(['other']);
});

test('one worked out again is turned off, all it is set to kept', () => {
  filling();
  drawn();
  store().edit('p', (photo) => ({
    label: 'Change',
    steps: photo.steps.map((step) => ({
      ...step,
      values: { ...step.values, seed: 2 },
    })),
    selection: photo.selection,
    result: undefined,
  }));
  stopLongLayer('p');
  expect(steps()).toHaveLength(1);
  expect(steps()[0].enabled).toBe(false);
  expect(steps()[0].values.seed).toBe(2);
});

test('nothing at work is nothing to stop', () => {
  filling();
  store().edit('p', (photo) => removeStep(photo, 0));
  const before = undo().length;
  stopLongLayer('p');
  expect(undo()).toHaveLength(before);
});
