import { removeStep } from '@photo/doc';
import { historyOf, usePhotoStore } from '@photo/editor';
import { beforeEach, expect, test } from 'vitest';

import { stopLongLayer } from '../src/shared/model/tools/long-layer';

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

/** The fill is at work on the photo itself. */
const atWork = () =>
  usePhotoStore.setState({
    progress: { p: { done: 3, total: 100, step: 'fill' } },
  });

/** The fill put in as an edit, and at work. */
function filling() {
  store().edit('p', (photo) => ({
    label: 'Erase selection',
    steps: [...photo.steps, fill],
    selection: photo.selection,
    result: undefined,
  }));
  atWork();
}

/** The fill has been drawn once: its picture is there. */
const drawn = () =>
  store().setStepResults(
    'p',
    {
      fill: {
        width: 100,
        height: 100,
        thumbUrl: '',
        passthrough: false,
        summary: '',
        chain: 'fill',
      },
    },
    [],
  );

/** The photo opens in the window, with the layers it has. */
const opens = (steps: (typeof fill)[] = []) =>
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
      steps,
      groups: {},
      selection: { kind: 'output' },
      createdAt: 0,
      updatedAt: 0,
    },
  ]);

beforeEach(() => {
  store().removePhoto('p');
  opens();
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

test('one a work opened again has is turned off, though this window never drew it', () => {
  store().removePhoto('p');
  opens([fill]);
  atWork();
  stopLongLayer('p');
  expect(steps()).toEqual([{ ...fill, enabled: false }]);
});

test('one closed before it was drawn, and opened again, is turned off', () => {
  filling();
  store().removePhoto('p');
  opens([fill]);
  atWork();
  stopLongLayer('p');
  expect(steps()).toEqual([{ ...fill, enabled: false }]);
});

test('one removed and brought back is turned off', () => {
  filling();
  drawn();
  store().edit('p', (photo) => removeStep(photo, 0));
  store().undo('p');
  atWork();
  stopLongLayer('p');
  expect(steps()).toEqual([{ ...fill, enabled: false }]);
});

test('one undone and done again is turned off', () => {
  filling();
  drawn();
  store().undo('p');
  store().redo('p');
  atWork();
  stopLongLayer('p');
  expect(steps()).toEqual([{ ...fill, enabled: false }]);
});

test('nothing at work is nothing to stop', () => {
  filling();
  store().edit('p', (photo) => removeStep(photo, 0));
  const before = undo().length;
  stopLongLayer('p');
  expect(undo()).toHaveLength(before);
});
