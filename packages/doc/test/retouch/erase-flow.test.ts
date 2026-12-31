import type { AreaJob, Stroke } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  type EraseStrokes,
  eraseInsteadFlow,
  eraseStrokesFlow,
  layPatch,
  marginOf,
  movePatch,
  type PhotoDocument,
  paintRetouch,
  retouchOn,
  sentStep,
  settle,
  shapePatch,
  stepHoles,
  syncSettings,
  takeBackFlow,
} from '../../src';
import { after, EMPTY } from '../fixtures';

/* Erasing with a brush where the window looks first, and patches (docs/build/items/S-30.md). */

const FRAME = { width: 3000, height: 2000 };

const line = (y: number, more: Partial<Stroke> = {}): Stroke => ({
  erase: false,
  size: 4,
  points: [0.3, y, 0.4, y],
  ...more,
});

const dot = (y: number) => line(y, { points: [0.35, y] });

/** Ports that say how much of the picture each area asked of covers, and what was asked. */
function ports(shares: (job: AreaJob) => number) {
  const asked: AreaJob[] = [];
  return {
    asked,
    frame: FRAME,
    areaShare: async (job: AreaJob) => {
      asked.push(job);
      return shares(job);
    },
  };
}

async function erase(
  photo: PhotoDocument,
  strokes: Stroke[],
  shares: (job: AreaJob) => number = () => 0,
  more: Partial<EraseStrokes> = {},
) {
  const window = ports(shares);
  const flow = await eraseStrokesFlow(
    photo,
    { strokes, margin: 'brush', on: retouchOn(photo), fill: 'model', ...more },
    window,
  );
  if (!('make' in flow)) return { flow, asked: window.asked, photo };
  const edit = flow.make(photo, []);
  if (!edit) throw new Error('nothing made');
  return { flow, asked: window.asked, photo: settle(photo, edit) };
}

const parts = (job: AreaJob) => job.parts.length;

describe('erasing with a brush', () => {
  it('keeps each stroke with its brush’s margin, and asks nothing for one apart from any', async () => {
    const { photo, asked } = await erase(EMPTY, [line(0.5)]);
    expect(asked).toHaveLength(0);
    expect(marginOf(photo.steps[0].values)).toBe('brush');
  });

  it('fills again over a hole a stroke is all inside of, and makes it wider else', async () => {
    const one = (await erase(EMPTY, [line(0.5)])).photo;
    // Of the stroke, all; of it inside the hole, as much as given.
    const inside = (share: number) => (job: AreaJob) =>
      parts(job) > 1 ? share : 1;
    const again = await erase(one, [line(0.5, { size: 3 })], inside(0.95));
    expect(again.photo.steps).toHaveLength(2);
    expect(again.photo.steps[0]).toEqual(one.steps[0]);
    const wider = await erase(one, [line(0.5, { size: 3 })], inside(0.8));
    expect(wider.photo.steps).toHaveLength(1);
    expect(stepHoles(wider.photo.steps[0])?.strokes).toHaveLength(2);
    // One not seen filled yet is the same hole still.
    const same = await erase(one, [line(0.5, { size: 3 })], inside(1), {
      unseen: () => true,
    });
    expect(same.photo.steps).toHaveLength(1);
    expect(same.asked).toHaveLength(0);
  });

  it('doesn’t fill more than half the picture', async () => {
    const wide = line(0.5, { size: 90, points: [0.1, 0.5, 0.9, 0.5] });
    const { flow } = await erase(EMPTY, [wide], () => 0.7);
    expect(flow).toMatchObject({ problem: 'too-wide' });
    expect((await erase(EMPTY, [wide], () => 0.4)).photo.steps).toHaveLength(1);
  });

  it('goes in place of a stroke that was healed, as one edit', async () => {
    const heal = (photo: PhotoDocument, stroke: Stroke) =>
      after(
        photo,
        paintRetouch(
          photo,
          { kind: 'heal', stroke, on: retouchOn(photo) },
          { frame: FRAME },
          [],
        ),
      );
    const one = heal(EMPTY, line(0.5, { soft: 20, cover: 60 }));
    const { id } = one.steps[0];
    const how = { margin: 'brush', fill: 'model' } as const;
    const flow = await eraseInsteadFlow(
      one,
      { stepId: id, index: 0 },
      { ...how, on: (photo) => retouchOn(photo) },
      ports(() => 0),
    );
    if (!('make' in flow)) throw new Error('nothing made');
    const erased = settle(one, flow.make(one, []) as never);
    expect(erased.steps.map(({ toolId }) => toolId)).toEqual(['layer:inpaint']);
    expect(marginOf(erased.steps[0].values)).toBe('brush');
    // Another edit of what is retouched came between.
    expect(flow.make(heal(one, line(0.8)), [])).toBeNull();
    const two = heal(one, line(0.8));
    const second = await eraseInsteadFlow(
      two,
      { stepId: id, index: 1 },
      { ...how, on: (photo) => retouchOn(photo) },
      ports(() => 0),
    );
    if (!('make' in second)) throw new Error('nothing made');
    const both = settle(two, second.make(two, []) as never);
    expect(both.steps.map(({ toolId }) => toolId)).toEqual([
      'layer:heal',
      'layer:inpaint',
    ]);
  });

  it('takes back just where the brush goes, and the layer with the last of it', async () => {
    const { photo } = await erase(EMPTY, [line(0.5)]);
    const back = (share: number) =>
      takeBackFlow(
        photo,
        {
          kind: 'inpaint',
          stroke: { size: 0.5, points: [0.35, 0.5] },
          on: retouchOn(photo),
        },
        ports(() => share),
      );
    const some = await back(0.01);
    if (!('make' in some)) throw new Error('nothing');
    const left = after(photo, some.make(photo, []));
    expect(stepHoles(left.steps[0])?.strokes.at(-1)).toEqual({
      erase: true,
      size: 0.5,
      points: [0.35, 0.5],
    });
    expect(marginOf(left.steps[0].values)).toBe('brush');
    const none = await back(0);
    if (!('make' in none)) throw new Error('nothing');
    expect(after(photo, none.make(photo, [])).steps).toHaveLength(0);
  });

  it('stays inside a selection, its margins too', async () => {
    const within = {
      parts: [
        {
          op: 'add' as const,
          shape: {
            kind: 'rect' as const,
            rect: { x: 0.2, y: 0.2, width: 0.3, height: 0.4 },
          },
        },
      ],
      feather: 0,
      invert: false,
    };
    const one = (await erase(EMPTY, [dot(0.5)], () => 0, { within })).photo;
    const mask = stepHoles(one.steps[0]);
    expect(mask?.within?.kind).toBe('area');
    expect(mask?.strokes).toHaveLength(1);
    const two = (await erase(one, [dot(0.3)], () => 0, { within })).photo;
    // Far enough, on the same layer; without the selection, on another.
    expect(two.steps.map((step) => stepHoles(step)?.strokes.length)).toEqual([
      2,
    ]);
    expect(
      (await erase(two, [dot(0.9)])).photo.steps.map(
        (step) => stepHoles(step)?.strokes.length,
      ),
    ).toEqual([2, 1]);
  });
});

describe('patches', () => {
  const shape = {
    kind: 'rect' as const,
    rect: { x: 0.3, y: 0.3, width: 0.1, height: 0.1 },
  };
  const laid = after(
    EMPTY,
    layPatch(
      EMPTY,
      { shape, by: { x: 20, y: 0 }, on: retouchOn(EMPTY) },
      { frame: FRAME },
      [],
    ),
  );

  it('are laid with a selection’s margin, moved and made larger after', () => {
    const [step] = laid.steps;
    expect(step.values).toMatchObject({ mode: 'patch', byX: 20, byY: 0 });
    expect(marginOf(step.values)).toBeCloseTo(1.2, 6);
    const moved = after(laid, movePatch(laid, step.id, { x: 5, y: -5 }));
    expect(moved.steps[0].values).toMatchObject({ byX: 5, byY: -5 });
    const larger = after(
      moved,
      shapePatch(
        moved,
        step.id,
        'add',
        { kind: 'rect', rect: { x: 0.38, y: 0.3, width: 0.1, height: 0.1 } },
        FRAME,
      ),
    );
    expect(marginOf(larger.steps[0].values)).toBeCloseTo(1.2, 6);
    const again = after(
      larger,
      shapePatch(
        larger,
        step.id,
        'subtract',
        { kind: 'rect', rect: { x: 0.3, y: 0.3, width: 0.02, height: 0.1 } },
        FRAME,
      ),
    );
    const base = stepHoles(again.steps[0])?.base[0].shape;
    if (base?.kind !== 'area') throw new Error('no area');
    const [part] = base.area.parts;
    expect(part.shape.kind === 'area' && part.shape.area.parts).toHaveLength(3);
  });

  it('go to other photos with the rest of what is retouched', () => {
    const synced = syncSettings(EMPTY, laid, ['retouch'], 'a');
    expect(after(EMPTY, synced).steps.map(({ toolId }) => toolId)).toEqual([
      'layer:patch',
    ]);
  });
});

describe('healing that goes to another photo', () => {
  it('finds its place there again, but for one put there by hand', () => {
    const step = {
      id: 'a',
      toolId: 'layer:heal',
      enabled: true,
      values: {
        strokes: [
          line(0.5, { from: { x: 0.1, y: 0.1 }, found: 1 }),
          line(0.6, { from: { x: 0.2, y: 0.2 } }),
        ],
      },
    };
    const photo = { ...EMPTY, steps: [step] };
    const sent = sentStep(photo, step)?.values.strokes as Stroke[];
    expect(sent[0]).toEqual(line(0.5));
    expect(sent[1].from).toEqual({ x: 0.2, y: 0.2 });
    const hand = { ...step, values: { strokes: [step.values.strokes[1]] } };
    expect(sentStep(photo, hand)).toBe(hand);
  });
});
