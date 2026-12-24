import { FEATURES } from '@photo/doc';
import { describe, expect, test } from 'vitest';

import { FEATURE_STATE, isOn } from '../src/shared/model/feature-state';

/** The features that are not a layer of their own. */
const named = FEATURES.filter(({ id }) => !id.startsWith('layer:'));

describe('which features the editor offers', () => {
  test('every one is on, has a screen of its own or waits for its item, once', () => {
    expect(named).toHaveLength(173);
    expect(Object.keys(FEATURE_STATE).sort()).toEqual(
      named.map(({ id }) => id).sort(),
    );
    const on = Object.keys(FEATURE_STATE).filter(isOn);
    expect(on).toHaveLength(31);
    // The photo's values and their dropper: not a line in the lists too.
    expect(
      Object.entries(FEATURE_STATE).flatMap(([id, state]) =>
        state === 'screen' ? [id] : [],
      ),
    ).toEqual(['camera-raw', 'pick-white-balance']);
  });

  test('those on, by what they are for', () => {
    const on = (target: string) =>
      named.filter(({ id, on }) => isOn(id) && on === target).length;
    expect({
      photo: on('photo'),
      text: on('text'),
      shape: on('shape'),
      layer: on('layer'),
      several: on('several'),
      photos: on('photos'),
    }).toEqual({
      photo: 7,
      text: 1,
      shape: 7,
      layer: 8,
      several: 7,
      photos: 1,
    });
  });

  test('none that works on an area: the area isn’t drawn yet', () => {
    for (const id of [
      'select-all',
      'select-sky',
      'deselect',
      'invert-area',
      'delete-area',
      'mask-from-area',
      'copy-area',
      'crop-to-selection',
    ]) {
      expect(isOn(id), id).toBe(false);
    }
  });
});
