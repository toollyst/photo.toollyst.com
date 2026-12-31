import type { FormValues, LensProfile } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  CROP_TOOL,
  cropToRect,
  duplicate,
  editStepProp,
  groupIntoBoard,
  insertStep,
  LENS_TOOL,
  moveIntoBoard,
  noiseIsLate,
  ownPlace,
  type PhotoDocument,
  restoreSnapshot,
  type Step,
  setLensProfile,
  setToolProp,
  stepZone,
  switchOwn,
  syncSettings,
  TURN_TOOL,
  takeSnapshot,
  toggleStep,
  WIDE_ANGLE_TOOL,
  zoneSpans,
} from '../../src';
import { add, after, EMPTY, tools } from '../fixtures';

const RAW = 'layer:raw';
const DENOISE = 'layer:denoise';
const ADJUST = 'layer:adjust';
const RESIZE = 'layer:resize';
const FRAMING = 'layer:framing';
const PERSPECTIVE = 'layer:perspective-crop';

const step = (toolId: string, values: FormValues = {}, more = {}): Step => ({
  id: crypto.randomUUID(),
  toolId,
  values,
  enabled: true,
  ...more,
});

const photoOf = (...steps: (string | Step)[]): PhotoDocument => ({
  ...EMPTY,
  steps: steps.map((each) => (typeof each === 'string' ? step(each) : each)),
});

/** A layer put in as a tool, a slider or an agent does: at `index`, or last. */
const put = (
  photo: PhotoDocument,
  toolId: string,
  {
    index = photo.steps.length,
    values,
  }: { index?: number; values?: FormValues } = {},
) => after(photo, insertStep(photo, { toolId, index, values, others: [] }));

const OTHERS = { others: [] };

const sides = (photo: PhotoDocument) =>
  photo.steps.filter(({ photoSide }) => photoSide).map(({ toolId }) => toolId);

describe('the order of what is done to the photo itself', () => {
  it('is one, whichever comes in first', () => {
    const kinds = [CROP_TOOL, TURN_TOOL, PERSPECTIVE, LENS_TOOL, RESIZE];
    const order = [LENS_TOOL, PERSPECTIVE, TURN_TOOL, CROP_TOOL, RESIZE];
    for (let turn = 0; turn < kinds.length; turn++) {
      const given = [...kinds.slice(turn), ...kinds.slice(0, turn)];
      const start = photoOf(RAW, ADJUST);
      const made = given.reduce((photo, kind) => put(photo, kind), start);
      expect(tools(made)).toEqual([RAW, ...order, ADJUST]);
      expect(sides(made)).toEqual([LENS_TOOL]);
    }
  });

  it('puts a crop under what frames and sizes, over a canvas size and other pictures', () => {
    expect(tools(put(photoOf(FRAMING, RESIZE), CROP_TOOL))).toEqual([
      CROP_TOOL,
      FRAMING,
      RESIZE,
    ]);
    expect(
      tools(put(photoOf('layer:panorama', RESIZE), CROP_TOOL, { index: 0 })),
    ).toEqual(['layer:panorama', CROP_TOOL, RESIZE]);
    expect(
      tools(put(photoOf('layer:canvas'), TURN_TOOL, { index: 0 })),
    ).toEqual(['layer:canvas', TURN_TOOL]);
  });

  it('crops the picture as it is framed where the frame’s own picture was measured', () => {
    const framed = photoOf(FRAMING, RESIZE);
    const rect = { x: 0.1, y: 0.1, width: 0.5, height: 0.5 };
    const size = { width: 1000, height: 1000 };
    expect(tools(after(framed, cropToRect(framed, size, rect, [])))).toEqual([
      FRAMING,
      RESIZE,
      CROP_TOOL,
    ]);
    const sized = photoOf(RESIZE);
    expect(tools(after(sized, cropToRect(sized, size, rect, [])))).toEqual([
      CROP_TOOL,
      RESIZE,
    ]);
  });

  it('leaves what was there before as it was, but for the one that comes in', () => {
    // Made by an agent before: a crop, then a turn of what it left.
    const old = photoOf(CROP_TOOL, TURN_TOOL, ADJUST);
    const adjusted = after(
      old,
      setToolProp(old, {
        toolId: ADJUST,
        path: 'layer.exposure',
        value: 10,
        others: [],
      }),
    );
    expect(tools(adjusted)).toEqual([CROP_TOOL, TURN_TOOL, ADJUST]);
    expect(tools(put(old, PERSPECTIVE))).toEqual([
      PERSPECTIVE,
      CROP_TOOL,
      TURN_TOOL,
      ADJUST,
    ]);
    // One more of a kind stays where it was put.
    expect(tools(put(photoOf(CROP_TOOL, RESIZE), CROP_TOOL))).toEqual([
      CROP_TOOL,
      RESIZE,
      CROP_TOOL,
    ]);
  });
});

describe('a lens correction on the photo’s side', () => {
  it('is a canvas step to everything that asks, under the crop', () => {
    const photo = after(
      photoOf(CROP_TOOL, ADJUST),
      setToolProp(photoOf(CROP_TOOL, ADJUST), {
        toolId: LENS_TOOL,
        path: 'layer.vertical',
        value: 20,
        others: [],
      }),
    );
    expect(tools(photo)).toEqual([LENS_TOOL, CROP_TOOL, ADJUST]);
    expect(stepZone(photo.steps[0])).toBe('canvas');
    expect(zoneSpans(photo)).toEqual({
      canvas: [0, 2],
      layer: [2, 3],
      export: [3, 3],
    });
  });

  it('is only the photo’s first, without a mask and on no layer', () => {
    const own = put(EMPTY, WIDE_ANGLE_TOOL);
    expect(sides(own)).toEqual([WIDE_ANGLE_TOOL]);
    expect(sides(put(own, WIDE_ANGLE_TOOL))).toEqual([WIDE_ANGLE_TOOL]);
    expect(
      sides(put(EMPTY, LENS_TOOL, { values: { mask: 'ellipse' } })),
    ).toEqual([]);
    const layered = add(EMPTY, 'layer:text');
    expect(tools(put(layered, LENS_TOOL))).toEqual([
      'layer:board',
      'layer:text',
      LENS_TOOL,
    ]);
    // A copy of it is laid over the photo.
    const copy = after(
      own,
      duplicate(own, { kind: 'step', stepId: own.steps[0].id }),
    );
    expect(copy.steps.map(({ photoSide }) => !!photoSide)).toEqual([
      true,
      false,
    ]);
  });

  it('is a layer once it has a mask', () => {
    const photo = put(photoOf(CROP_TOOL), LENS_TOOL);
    const masked = after(
      photo,
      editStepProp(photo, photo.steps[0].id, 'layer.mask', 'ellipse'),
    );
    expect(tools(masked)).toEqual([CROP_TOOL, LENS_TOOL]);
    expect(sides(masked)).toEqual([]);
  });

  it('is a layer once it is put on one, by itself or with others', () => {
    const photo = put(photoOf(CROP_TOOL, ADJUST), LENS_TOOL);
    const [lens, , adjust] = photo.steps;
    const alone = after(photo, groupIntoBoard(photo, [lens.id], 'Lens'));
    expect(tools(alone)).toEqual([CROP_TOOL, 'layer:board', LENS_TOOL, ADJUST]);
    expect(sides(alone)).toEqual([]);
    const both = after(
      photo,
      groupIntoBoard(photo, [lens.id, adjust.id], 'Both'),
    );
    expect(tools(both)).toEqual([CROP_TOOL, 'layer:board', LENS_TOOL, ADJUST]);
    const layered = add(photo, 'layer:shape');
    const board = Object.keys(layered.groups)[0];
    const moved = after(layered, moveIntoBoard(layered, lens.id, board));
    expect(tools(moved)).toEqual([
      CROP_TOOL,
      ADJUST,
      'layer:board',
      'layer:shape',
      LENS_TOOL,
    ]);
    expect(sides(moved)).toEqual([]);
  });

  it('stays among the layers in a document made before, whatever it is set to', () => {
    const old = photoOf(CROP_TOOL, DENOISE, ADJUST, LENS_TOOL);
    const profile: LensProfile = {
      name: 'Sony E 16mm f/2.8',
      distortion: [0, -0.05, 0, 0],
      red: [1, 0, 0],
      blue: [1, 0, 0],
      vignetting: [-0.3, 0, 0],
    };
    const set = after(old, setLensProfile(old, profile));
    expect(tools(set)).toEqual([CROP_TOOL, DENOISE, ADJUST, LENS_TOOL]);
    const hidden = after(set, toggleStep(set, 3));
    expect(tools(hidden)).toEqual([CROP_TOOL, DENOISE, ADJUST, LENS_TOOL]);
  });
});

describe('AI noise reduction, its model on the whole photo', () => {
  const lensOn = (photo: PhotoDocument) => put(photo, LENS_TOOL);
  const cropped = (photo: PhotoDocument) => put(photo, CROP_TOOL);

  it('goes right over Camera RAW, under the lens, the crop and the size', () => {
    const photo = photoOf(RAW, CROP_TOOL, RESIZE, ADJUST, 'layer:cutout');
    const on = after(lensOn(photo), switchOwn(lensOn(photo), DENOISE, OTHERS));
    expect(tools(on)).toEqual([
      RAW,
      DENOISE,
      LENS_TOOL,
      CROP_TOOL,
      RESIZE,
      ADJUST,
      'layer:cutout',
    ]);
    expect(sides(on)).toEqual([DENOISE, LENS_TOOL]);
    // An agent's too, and one with a mask is a layer.
    const all = photo.steps.length;
    expect(ownPlace(photo, DENOISE)).toBe(1);
    expect(ownPlace(photo, DENOISE, { mask: 'ellipse' })).toBeNull();
    expect(
      sides(put(photo, DENOISE, { index: all, values: { mask: 'sky' } })),
    ).toEqual([]);
  });

  it('made before, goes there with the first that would have its model run again', () => {
    const old = () => photoOf(RAW, DENOISE, ADJUST, 'layer:text');
    const first = [RAW, DENOISE];
    for (const make of [
      cropped,
      lensOn,
      (photo: PhotoDocument) => put(photo, TURN_TOOL),
      (photo: PhotoDocument) => put(photo, RESIZE),
      (photo: PhotoDocument) => put(photo, PERSPECTIVE),
      (photo: PhotoDocument) =>
        after(photo, syncSettings(photo, photoOf(CROP_TOOL), ['crop'], 'a')),
    ]) {
      const photo = old();
      const made = make(photo);
      expect(tools(made).slice(0, 2)).toEqual(first);
      expect(made.steps[1]).toEqual({ ...photo.steps[1], photoSide: true });
      expect(stepZone(made.steps[1])).toBe('canvas');
      expect(tools(made).slice(-2)).toEqual([ADJUST, 'layer:text']);
    }
    // One that was off, turned on.
    const hidden = photoOf(step(CROP_TOOL, {}, { enabled: false }), DENOISE);
    expect(tools(hidden)).toEqual([CROP_TOOL, DENOISE]);
    const shown = after(hidden, toggleStep(hidden, 0));
    expect(tools(shown)).toEqual([DENOISE, CROP_TOOL]);
  });

  it('stays where it is while nothing under it changes', () => {
    const old = photoOf(RAW, DENOISE, ADJUST);
    const moved = after(
      old,
      setToolProp(old, {
        toolId: ADJUST,
        path: 'layer.exposure',
        value: 10,
        others: [],
      }),
    );
    expect(sides(moved)).toEqual([]);
    expect(moved.steps[1]).toBe(old.steps[1]);
    // An export's settings are under nothing.
    expect(sides(put(old, 'layer:encode'))).toEqual([]);
  });

  it('stays on what it was made on when that isn’t the photo itself', () => {
    // A crop, a turn, or a value set under it.
    for (const under of [CROP_TOOL, TURN_TOOL, ADJUST]) {
      const old = photoOf(RAW, under, DENOISE);
      const made = lensOn(old);
      expect(sides(made)).toEqual([LENS_TOOL]);
      expect(tools(made)).toEqual([RAW, LENS_TOOL, under, DENOISE]);
    }
    // Hidden, it is under nothing's picture.
    const over = photoOf(step(ADJUST, {}, { enabled: false }), DENOISE);
    expect(tools(cropped(over))).toEqual([DENOISE, CROP_TOOL, ADJUST]);
    // On a layer, or with a mask, it is no setting of the photo's own.
    const masked = photoOf(step(DENOISE, { mask: 'ellipse' }), ADJUST);
    expect(sides(cropped(masked))).toEqual([]);
  });

  it('is one undo with what brought it there, and says when it stays behind', () => {
    const old = photoOf(DENOISE, ADJUST);
    expect(tools(cropped(old))).toEqual([DENOISE, CROP_TOOL, ADJUST]);
    expect(noiseIsLate(old)).toBe(false);
    expect(noiseIsLate(cropped(old))).toBe(false);
    expect(noiseIsLate(photoOf(CROP_TOOL, DENOISE))).toBe(true);
    expect(noiseIsLate(photoOf(ADJUST, DENOISE))).toBe(true);
    expect(noiseIsLate(photoOf(CROP_TOOL, ADJUST))).toBe(false);
    const off = photoOf(CROP_TOOL, step(DENOISE, {}, { enabled: false }));
    expect(noiseIsLate(off)).toBe(false);
  });
});

describe('the ways in but the tools', () => {
  const lens = () => put(photoOf(CROP_TOOL, ADJUST), LENS_TOOL);

  it('syncs a lens to its place, keeping where the other’s own was', () => {
    const lead = lens();
    // It has none: it comes in under the crop.
    const bare = photoOf(CROP_TOOL, ADJUST);
    expect(tools(after(bare, syncSettings(bare, lead, ['lens'], 'a')))).toEqual(
      [LENS_TOOL, CROP_TOOL, ADJUST],
    );
    // It has one from before: only its values change.
    const old = photoOf(CROP_TOOL, ADJUST, step(LENS_TOOL, { vertical: 30 }));
    const synced = after(old, syncSettings(old, lead, ['lens'], 'a'));
    expect(tools(synced)).toEqual([CROP_TOOL, ADJUST, LENS_TOOL]);
    expect(sides(synced)).toEqual([]);
    // And the other way round.
    const from = photoOf(ADJUST, step(LENS_TOOL, { vertical: 30 }));
    const kept = after(lead, syncSettings(lead, from, ['lens'], 'b'));
    expect(tools(kept)).toEqual([LENS_TOOL, CROP_TOOL, ADJUST]);
    expect(kept.steps[0].values.vertical).toBe(30);
    expect(sides(kept)).toEqual([LENS_TOOL]);
  });

  it('syncs a crop under the size that is there', () => {
    const target = photoOf(RESIZE);
    const made = after(
      target,
      syncSettings(target, photoOf(TURN_TOOL, CROP_TOOL), ['crop'], 'a'),
    );
    expect(tools(made)).toEqual([TURN_TOOL, CROP_TOOL, RESIZE]);
  });

  it('goes back to a snapshot in the order it was taken in', () => {
    const before = photoOf(CROP_TOOL, TURN_TOOL);
    const snapshots = takeSnapshot([], before, 'Before', 0);
    const now: PhotoDocument = { ...before, steps: [before.steps[1]] };
    const back = after(now, restoreSnapshot(now, snapshots, snapshots[0].id));
    expect(tools(back)).toEqual([CROP_TOOL, TURN_TOOL]);
  });
});
