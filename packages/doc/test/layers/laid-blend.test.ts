import { describe, expect, it } from 'vitest';

import {
  BOARD_TOOL,
  bakeLayers,
  bakePlan,
  editStepProp,
  groupIntoBoard,
  jobsOf,
  type PhotoDocument,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const blends = (photo: PhotoDocument) =>
  jobsOf(photo).map(({ layers }) => layers[0].props.blend);
const shape = (values = {}) =>
  layered(EMPTY, 'layer:shape', { values: { blend: 'multiply', ...values } });

describe('how the only thing on a layer is laid', () => {
  it('its blend is how its layer mixes with what is under it', () => {
    const { photo } = shape();
    expect(photo.steps.map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      'layer:shape',
    ]);
    expect(blends(photo)).toEqual(['multiply', 'source-over']);
  });

  it('a layer’s own blend stays', () => {
    const { photo } = shape();
    const own = after(
      photo,
      editStepProp(photo, photo.steps[0].id, 'layer.blend', 'screen'),
    );
    expect(blends(own)).toEqual(['screen', 'multiply']);
  });

  it('two things on one layer mix with each other there', () => {
    const { photo } = shape();
    const two = layered(photo, 'layer:shape', { onSelected: true }).photo;
    expect(blends(two)).toEqual(['source-over', 'multiply', 'source-over']);
    // Each on a layer of its own in one: that layer's, on what is under it there.
    const first = shape();
    const second = layered(first.photo, 'layer:shape', {
      values: { blend: 'screen' },
    });
    const both = after(
      second.photo,
      groupIntoBoard(second.photo, [first.id, second.id], 'Both'),
    );
    expect(
      both.steps.filter((step) => step.toolId === BOARD_TOOL),
    ).toHaveLength(3);
    expect(blends(both)).toEqual([
      'source-over',
      'multiply',
      'source-over',
      'screen',
      'source-over',
    ]);
  });

  it('is on the pixels it is made into', () => {
    const { photo } = shape();
    const bake = {
      kind: 'rasterize',
      id: photo.steps[0].groupId ?? '',
    } as const;
    const plan = bakePlan(photo, bake);
    if (!plan) throw new Error('nothing to draw');
    const pixels = after(
      photo,
      bakeLayers(photo, bake, {
        assetId: 'made',
        placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
        plan,
      }),
    );
    expect(blends(pixels)).toEqual(['multiply', 'source-over']);
  });
});
