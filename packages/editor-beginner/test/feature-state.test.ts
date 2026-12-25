import { FEATURES } from '@photo/doc';
import { describe, expect, test } from 'vitest';

import { FEATURE_STATE, isOn } from '../src/shared/model/feature-state';

/** The features that are not a layer of their own. */
const named = FEATURES.filter(({ id }) => !id.startsWith('layer:'));

describe('which features the editor offers', () => {
  test('every one is on, has a screen of its own or waits for its item, once', () => {
    expect(named).toHaveLength(174);
    expect(Object.keys(FEATURE_STATE).sort()).toEqual(
      named.map(({ id }) => id).sort(),
    );
    const on = Object.keys(FEATURE_STATE).filter(isOn);
    expect(on).toHaveLength(35);
    // The photo's values and their dropper, and the tools that draw a
    // selection: not a line in the lists too.
    expect(
      Object.entries(FEATURE_STATE).flatMap(([id, state]) =>
        state === 'screen' ? [id] : [],
      ),
    ).toEqual([
      'camera-raw',
      'pick-white-balance',
      'lens-profile',
      'focus-blur',
      'straighten',
      'select-rect',
      'select-ellipse',
      'select-lasso',
      'magnetic-lasso',
      'select-people',
      'select-object',
      'select-color',
      'depth-range',
      'history-brush',
      'feather-area',
      'transform-selection',
      'decontaminate',
    ]);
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
      area: on('area'),
    }).toEqual({
      photo: 9,
      text: 1,
      shape: 7,
      layer: 8,
      several: 7,
      photos: 1,
      area: 2,
    });
  });

  test('matting is put on a layer by a press, not laid over the photo', () => {
    expect(isOn('layer:matting')).toBe(true);
    expect(isOn('layer:decontaminate')).toBe(false);
    expect(FEATURES.find(({ id }) => id === 'layer:matting')).toMatchObject({
      on: 'layer',
    });
  });

  test('none yet that uses an area', () => {
    for (const id of [
      'fill-area',
      'stroke-area',
      'retouch-area',
      'delete-area',
      'mask-from-area',
      'copy-area',
      'crop-to-selection',
    ]) {
      expect(isOn(id), id).toBe(false);
    }
  });
});
