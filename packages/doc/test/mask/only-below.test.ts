import { type Area, stableStringify } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  BOARD_TOOL,
  clippedBy,
  clippedLayers,
  clipTo,
  correctionsOn,
  duplicate,
  jobsOf,
  layerName,
  maskNow,
  maskRows,
  onlyBelow,
  onlyThingOn,
  type PhotoDocument,
  releaseClip,
  removeStep,
  setOnlyBelow,
  settle,
  transformSteps,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const BOX = { x: 0.2, y: 0.2, width: 0.4, height: 0.4, rotation: 0 };
const MOVE = {
  from: { x: 0.2, y: 0.2, width: 0.4, height: 0.4 },
  to: { x: 0.3, y: 0.2, width: 0.4, height: 0.4 },
  size: { width: 1000, height: 500 },
};

const colored: Area = {
  parts: [
    {
      op: 'add',
      shape: {
        kind: 'pixels',
        asset: 'found',
        bounds: { x: 0.3, y: 0.3, width: 0.1, height: 0.1 },
        stays: true,
      },
    },
  ],
  feather: 0,
  invert: false,
};

const stepOf = (photo: PhotoDocument, id: string) => {
  const step = photo.steps.find((each) => each.id === id);
  if (!step) throw new Error(`no step ${id}`);
  return step;
};
const layerOf = (photo: PhotoDocument, id: string) => {
  const { groupId } = stepOf(photo, id);
  if (!groupId) throw new Error('on no layer');
  return groupId;
};

/** A logo on its layer, and a correction with a mask over all of it. */
function corrected(values: Record<string, unknown> = {}) {
  const logo = layered(EMPTY, 'layer:shape', {
    values: { shape: 'rect', placement: BOX },
    name: 'Logo',
  });
  const over = layered(logo.photo, 'layer:adjust', {
    values: {
      saturation: -100,
      mask: 'area',
      maskSelection: colored,
      ...values,
    },
  });
  return { photo: over.photo, logo: logo.id, adjust: over.id };
}

describe('a correction for the layer under it only', () => {
  it('goes with its mask on top of that layer, and back right above it, each one edit', () => {
    const { photo, logo, adjust } = corrected();
    const top = layered(photo, 'layer:text', { values: { text: 'Over' } });
    const start = top.photo;
    expect(onlyBelow(start, adjust)).toMatchObject({
      how: 'correct',
      on: false,
      name: 'Logo',
    });
    const on = after(start, setOnlyBelow(start, adjust, { on: true }));
    const board = layerOf(on, logo);
    expect(layerOf(on, adjust)).toBe(board);
    expect(on.steps.map(({ id }) => id).indexOf(adjust)).toBe(
      on.steps.map(({ id }) => id).indexOf(logo) + 1,
    );
    expect(stepOf(on, adjust).values).toEqual(stepOf(start, adjust).values);
    expect(onlyBelow(on, adjust)).toMatchObject({ on: true, name: 'Logo' });
    // Still the one thing it is.
    expect(onlyThingOn(on, board)?.id).toBe(logo);
    expect(layerName(on, stepOf(on, logo))).toBe('Logo');
    expect(correctionsOn(on, board).map(({ id }) => id)).toEqual([adjust]);

    const off = after(on, setOnlyBelow(on, adjust, { on: false }));
    // Where it was: under what is laid over the logo.
    expect(off.steps.map(({ id }) => id)).toEqual(
      start.steps.map(({ id }) => id),
    );
    expect(stableStringify(jobsOf(off))).toBe(stableStringify(jobsOf(start)));
  });

  it('is laid with the layer it is on, not on what shows through it', () => {
    const { photo, logo, adjust } = corrected();
    const on = after(photo, setOnlyBelow(photo, adjust, { on: true }));
    const board = layerOf(on, logo);
    const job = jobsOf(on).find(({ id }) => id === adjust);
    expect(job?.board).toBe(board);
    expect(job?.boardFrom).toBeUndefined();
  });

  it('puts a thing on no layer of its own on one, laid as it was', () => {
    const logo = layered(EMPTY, 'layer:shape', { values: { placement: BOX } });
    const loose: PhotoDocument = settle(logo.photo, {
      groups: {},
      steps: [
        {
          ...stepOf(logo.photo, logo.id),
          groupId: undefined,
          values: {
            ...stepOf(logo.photo, logo.id).values,
            opacity: 50,
            blend: 'multiply',
          },
        },
      ],
      selection: { kind: 'output' },
    });
    const { photo, id } = layered(loose, 'layer:adjust');
    const on = after(photo, setOnlyBelow(photo, id, { on: true }));
    const board = layerOf(on, logo.id);
    const own = on.steps.find(
      (step) => step.groupId === board && step.toolId === BOARD_TOOL,
    );
    expect(own?.values).toMatchObject({ opacity: 50, blend: 'multiply' });
    expect(stepOf(on, logo.id).values.opacity).toBeUndefined();
    expect(layerOf(on, id)).toBe(board);
  });

  it('has no switch over the photo, and says why where it can’t be on', () => {
    const alone = layered(EMPTY, 'layer:adjust');
    expect(onlyBelow(alone.photo, alone.id)).toBeNull();

    const { photo, logo, adjust } = corrected();
    const second = layered(photo, 'layer:tone');
    expect(onlyBelow(second.photo, second.id)).toMatchObject({
      on: false,
      held: 'correction',
    });
    expect(setOnlyBelow(second.photo, second.id, { on: true })).toBeNull();

    const board = layerOf(photo, logo);
    const change = (group: Record<string, unknown>): PhotoDocument => ({
      ...photo,
      groups: {
        ...photo.groups,
        [board]: { ...photo.groups[board], ...group },
      },
    });
    expect(onlyBelow(change({ passThrough: true }), adjust)?.held).toBe(
      'through',
    );
    expect(onlyBelow(change({ locked: true }), adjust)?.held).toBe('locked');
    const both = layered(
      { ...photo, selection: { kind: 'step', stepId: logo } },
      'layer:text',
      { onSelected: true },
    ).photo;
    expect(onlyBelow(both, adjust)?.held).toBe('several');
  });

  it('is held over a layer moved as one picture', () => {
    const { photo, logo, adjust } = corrected();
    const board = layerOf(photo, logo);
    const moved: PhotoDocument = {
      ...photo,
      steps: photo.steps.map((step) =>
        step.groupId === board && step.toolId === BOARD_TOOL
          ? {
              ...step,
              values: {
                ...step.values,
                source: { x: 0, y: 0, width: 1, height: 1 },
                placement: {
                  ...BOX,
                  corners: [0, 0, 0.1, 0.1, 0, 0, 0, 0],
                },
              },
            }
          : step,
      ),
    };
    expect(onlyBelow(moved, adjust)?.held).toBe('moved');
  });

  it('goes where the thing goes, what was found in it too', () => {
    const { photo, logo, adjust } = corrected();
    const on = after(photo, setOnlyBelow(photo, adjust, { on: true }));
    const moved = after(on, transformSteps(on, [logo], MOVE));
    const mask = stepOf(moved, adjust).values.maskSelection as Area;
    expect(JSON.stringify(mask)).toContain('"moved"');
    // Not on that layer, what is of the photo stays there.
    const stays = after(photo, transformSteps(photo, [logo], MOVE));
    expect(stepOf(stays, adjust).values.maskSelection).toEqual(colored);
  });

  it('is taken away and copied with it', () => {
    const { photo, logo, adjust } = corrected();
    const on = after(photo, setOnlyBelow(photo, adjust, { on: true }));
    const at = on.steps.findIndex(({ id }) => id === logo);
    const gone = after(on, removeStep(on, at));
    expect(gone.steps).toEqual([]);
    const copied = after(on, duplicate(on, { kind: 'step', stepId: logo }));
    expect(Object.values(copied.groups)).toHaveLength(2);
    expect(copied.steps).toHaveLength(6);
    // The correction alone, as any layer.
    const less = after(
      on,
      removeStep(
        on,
        on.steps.findIndex(({ id }) => id === adjust),
      ),
    );
    expect(less.steps.map(({ id }) => id)).toContain(logo);
  });
});

describe('a thing inside the shape of the one under it', () => {
  const masked = () => {
    const shape = layered(EMPTY, 'layer:shape', {
      values: { shape: 'ellipse', placement: BOX },
      name: 'Shape',
    });
    const picture = layered(shape.photo, 'layer:fill', {
      values: {
        mask: 'brush',
        maskStrokes: [{ erase: false, size: 20, points: [0.3, 0.3, 0.4, 0.4] }],
      },
      name: 'Picture',
    });
    return { photo: picture.photo, shape: shape.id, picture: picture.id };
  };

  it('keeps the mask it has, where both are; put off, that mask is left', () => {
    const { photo, shape, picture } = masked();
    expect(onlyBelow(photo, picture)).toMatchObject({
      how: 'inside',
      on: false,
      name: 'Shape',
      brightnessHeld: 'masked',
    });
    const on = after(photo, setOnlyBelow(photo, picture, { on: true }));
    const mask = maskNow(on, picture);
    if (!mask || mask === 'brightness') throw new Error('no mask');
    expect(maskRows(mask).map(({ op, shape }) => [op, shape.kind])).toEqual([
      ['add', 'paint'],
      ['intersect', 'layer'],
    ]);
    expect(clippedBy(on, picture)).toBe(layerOf(photo, shape));
    expect(clippedLayers(on, layerOf(on, shape))).toEqual([picture]);
    expect(onlyBelow(on, picture)).toMatchObject({ on: true, name: 'Shape' });
    // The other drawn for it: what it is clipped by is there for the worker.
    const job = jobsOf(on).find(({ id }) => id === picture);
    expect(Object.keys(job?.clips ?? {})).toEqual([layerOf(photo, shape)]);

    const off = after(on, setOnlyBelow(on, picture, { on: false }));
    const left = maskNow(off, picture);
    if (!left || left === 'brightness') throw new Error('no mask');
    expect(maskRows(left).map(({ op, shape }) => [op, shape.kind])).toEqual([
      ['add', 'paint'],
    ]);
  });

  it('without a mask is clipped as ever, by its shape or by how light it is', () => {
    const shape = layered(EMPTY, 'layer:shape', { name: 'Shape' });
    const { photo, id } = layered(shape.photo, 'layer:text');
    const on = after(photo, setOnlyBelow(photo, id, { on: true }));
    expect(stepOf(on, id).values).toMatchObject({
      mask: 'layer',
      maskLayer: layerOf(photo, shape.id),
      maskLuminance: false,
    });
    const light = after(
      on,
      setOnlyBelow(on, id, { on: true, brightness: true }),
    );
    expect(stepOf(light, id).values.maskLuminance).toBe(true);
    expect(onlyBelow(light, id)).toMatchObject({ on: true, brightness: true });
    const off = after(light, setOnlyBelow(light, id, { on: false }));
    expect(stepOf(off, id).values.mask).toBe('none');
  });

  it('clipped on its layer by an agent before, it is put off in the same place', () => {
    const { photo, shape, picture } = masked();
    const clip = after(
      photo,
      clipTo(photo, { ids: [layerOf(photo, picture)], by: shape }),
    );
    expect(onlyBelow(clip, picture)).toMatchObject({ on: true, name: 'Shape' });
    const off = after(clip, setOnlyBelow(clip, picture, { on: false }));
    expect(clippedBy(off, layerOf(photo, picture))).toBeNull();
    expect(stepOf(off, picture).values.mask).toBe('brush');
  });

  it('a correction clipped before keeps its picture, and is let go there', () => {
    const { photo, logo, adjust } = corrected({ mask: 'none' });
    const clip = after(photo, clipTo(photo, { ids: [adjust], by: logo }));
    expect(onlyBelow(clip, adjust)).toMatchObject({
      how: 'correct',
      on: true,
      name: 'Logo',
    });
    const off = after(clip, setOnlyBelow(clip, adjust, { on: false }));
    expect(stepOf(off, adjust).values.mask).toBe('none');
    expect(releaseClip(off, [adjust])).toBeNull();
  });
});
