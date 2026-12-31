import { type Placement, valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { describe, expect, it } from 'vitest';

import {
  type HistoryState,
  insertStep,
  type PhotoDocument,
  type StateUse,
  settleOn,
  statePicture,
  toggleStep,
} from '../../src';
import { add, after, EMPTY, layered, tools } from '../fixtures';

const SOURCE = { width: 200, height: 200 };

/** The photo's own step of a tool, put in by its place in the order. */
const own = (
  photo: PhotoDocument,
  toolId: string,
  values: Record<string, unknown> = {},
) => after(photo, insertStep(photo, { toolId, index: 0, others: [], values }));

/** The photo cropped to its lower right quarter, as the editor's store keeps it. */
function crop(photo: PhotoDocument): PhotoDocument {
  const made = insertStep(photo, {
    toolId: 'layer:crop',
    index: 0,
    others: [],
    values: {
      area: { x: 0.5, y: 0.5, width: 0.5, height: 0.5 },
      aspect: 'free',
    },
  });
  if (!made) throw new Error('nothing to do');
  return settleOn(photo, made, SOURCE);
}

const drawn = (
  photo: PhotoDocument,
  from: HistoryState,
  use: StateUse = 'compare',
  opened?: HistoryState,
) => {
  const made = statePicture(photo, from, { source: SOURCE, use, opened });
  if ('why' in made) throw new Error(made.why);
  return { ...made.document, selection: { kind: 'output' } } as PhotoDocument;
};

const placementOf = (photo: PhotoDocument, toolId: string) => {
  const step = photo.steps.find((each) => each.toolId === toolId);
  const tool = step && getTool(step.toolId);
  if (!step || !tool) throw new Error(`no ${toolId}`);
  return valuesOf(tool, step).placement as Placement;
};

const SQUARE = {
  placement: { x: 0.6, y: 0.6, width: 0.1, height: 0.1, rotation: 0 },
  fill: '#ff0000',
};

describe('the photo as it was opened', () => {
  it('has the places of now and nothing else done to it', () => {
    let photo = own(EMPTY, 'layer:raw', { exposure: 1 });
    photo = own(photo, 'layer:denoise');
    photo = crop(photo);
    photo = add(photo, 'layer:resize', {
      values: { mode: 'width', width: 80 },
    });
    photo = add(photo, 'layer:adjust', { values: { exposure: 40 } });
    photo = add(photo, 'layer:shape', { values: SQUARE });
    expect(tools(photo).slice(0, 4)).toEqual([
      'layer:raw',
      'layer:denoise',
      'layer:crop',
      'layer:resize',
    ]);
    for (const use of ['compare', 'paint'] as const) {
      const first = drawn(photo, null, use);
      expect(tools(first)).toEqual(['layer:crop', 'layer:resize']);
      expect(first.groups).toEqual({});
    }
  });

  it('is the very steps of now where only those are under it', () => {
    const photo = add(crop(EMPTY), 'layer:adjust');
    const first = drawn(photo, null);
    expect(first.steps[0]).toBe(photo.steps[0]);
  });

  it('has a lens that moves the picture, not one that only lightens it', () => {
    const light = own(EMPTY, 'layer:lens-correction', { vignette: 40 });
    expect(tools(drawn(light, null))).toEqual([]);
    const bent = own(EMPTY, 'layer:lens-correction', { distortion: 40 });
    expect(tools(drawn(bent, null))).toEqual(['layer:lens-correction']);
  });

  it('has the layers its file came with, where they are on the photo as cropped since', () => {
    const file = add(EMPTY, 'layer:shape', { values: SQUARE });
    const photo = add(crop(file), 'layer:adjust');
    const first = drawn(photo, null, 'compare', file);
    expect(tools(first)).toEqual(['layer:crop', 'layer:board', 'layer:shape']);
    expect(placementOf(first, 'layer:shape').x).toBeCloseTo(0.2, 9);
    expect(placementOf(first, 'layer:shape').width).toBeCloseTo(0.2, 9);
  });

  it('is only made larger where a model enlarged it, to be compared; painted, it is what the model drew', () => {
    for (const [factor, scale] of [
      ['2', 200],
      ['4', 400],
    ] as const) {
      const photo = own(EMPTY, 'layer:upscale', { factor });
      const [compared] = drawn(photo, null).steps;
      expect(compared.toolId).toBe('layer:resize');
      expect(compared.values).toMatchObject({ mode: 'scale', scale });
      expect(drawn(photo, null, 'paint').steps).toEqual(photo.steps);
    }
    const off = own(EMPTY, 'layer:upscale');
    const hidden = after(off, toggleStep(off, 0));
    expect(tools(drawn(hidden, null))).toEqual(['layer:upscale']);
  });
});

describe('the photo at a moment', () => {
  it('has the moment’s layers where they were on the photo, cropped and turned since', () => {
    const { photo: then } = layered(EMPTY, 'layer:shape', { values: SQUARE });
    const state = drawn(crop(EMPTY), then);
    expect(tools(state)).toEqual(['layer:crop', 'layer:board', 'layer:shape']);
    const box = placementOf(state, 'layer:shape');
    expect(box.x).toBeCloseTo(0.2, 9);
    expect(box.y).toBeCloseTo(0.2, 9);
    expect(box.width).toBeCloseTo(0.2, 9);
    // As the photo's own layers go with the same crop.
    expect(placementOf(crop(then), 'layer:shape')).toEqual(box);
  });

  it('has its own RAW values and noise reduction, and none it hadn’t', () => {
    const then = own(own(EMPTY, 'layer:raw', { exposure: 1 }), 'layer:denoise');
    const now = crop(own(EMPTY, 'layer:raw', { exposure: -2 }));
    const state = drawn(now, then);
    expect(tools(state)).toEqual(['layer:raw', 'layer:denoise', 'layer:crop']);
    expect(state.steps[0].values.exposure).toBe(1);
    // Before the noise was taken out, painted back: with it.
    expect(tools(drawn(then, now, 'paint'))).toEqual(['layer:raw']);
  });

  it('keeps the model’s enlarging of a moment after it, whatever is under it then', () => {
    const large = own(EMPTY, 'layer:upscale');
    const now = own(large, 'layer:denoise');
    expect(tools(drawn(now, large))).toEqual(['layer:upscale']);
    expect(tools(drawn(now, EMPTY))).toEqual(['layer:resize']);
    expect(tools(drawn(now, EMPTY, 'paint'))).toEqual(['layer:upscale']);
  });

  it('says when its layers can’t follow, and draws one without any all the same', () => {
    const now = own(EMPTY, 'layer:lens-correction', { distortion: 40 });
    const then = add(EMPTY, 'layer:shape', { values: SQUARE });
    const how = { source: SOURCE, use: 'compare' } as const;
    expect(statePicture(now, then, how)).toEqual({ why: 'moved' });
    const plain = add(EMPTY, 'layer:adjust');
    expect(statePicture(now, plain, how)).toMatchObject({
      document: { groups: plain.groups },
    });
  });

  it('says when a step that judges the picture would see another', () => {
    const how = { source: SOURCE, use: 'compare' } as const;
    const trimmed = add(EMPTY, 'layer:trim');
    expect(statePicture(trimmed, null, how)).toMatchObject({ document: {} });
    const raw = own(trimmed, 'layer:raw', { exposure: 1 });
    expect(statePicture(raw, null, how)).toEqual({ why: 'judged' });
    // A moment with the same RAW values: the trim sees what it saw.
    expect(statePicture(raw, raw, how)).toMatchObject({ document: {} });
    // The lens straightening by itself looks too; set by hand it doesn't.
    const lens = (upright: string) =>
      own(own(EMPTY, 'layer:denoise'), 'layer:lens-correction', {
        upright,
        distortion: 10,
      });
    expect(statePicture(lens('level'), null, how)).toEqual({ why: 'judged' });
    expect(statePicture(lens('off'), null, how)).toMatchObject({
      document: {},
    });
  });
});
