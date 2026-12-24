import type { FormValues } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import {
  type AutoValues,
  heldOwn,
  type OwnValue,
  ownEnd,
  ownIndex,
  ownStep,
  ownStepsByTool,
  ownValue,
  type PhotoDocument,
  releaseOwn,
  resetOwnValues,
  runsModel,
  type Step,
  setAutoValues,
  setToolProp,
  startOver,
  straightenAlong,
  waitsForModel,
} from '../src';
import { after, EMPTY, layered, tools } from './fixtures';

const ADJUST = 'layer:adjust';
const TONE = 'layer:tone';

let count = 0;
const step = (
  toolId: string,
  values: FormValues = {},
  more: Partial<Step> = {},
): Step => ({ id: `s${++count}`, toolId, values, enabled: true, ...more });

const of = (...steps: Step[]): PhotoDocument => ({ ...EMPTY, steps });

/** One of the photo's own values moved, as its slider does. */
const moved = (
  photo: PhotoDocument,
  toolId: string,
  key: string,
  value: number,
) =>
  after(
    photo,
    setToolProp(photo, { toolId, path: `layer.${key}`, value, others: [] }),
  );

/** `steps` on a layer of their own over the photo's. */
function boarded(photo: PhotoDocument, ...steps: Step[]): PhotoDocument {
  const id = `b${++count}`;
  return {
    ...photo,
    steps: [
      ...photo.steps,
      step('layer:board', {}, { groupId: id }),
      ...steps.map((each) => ({ ...each, groupId: id })),
    ],
    groups: {
      ...photo.groups,
      [id]: { id, name: id, enabled: true, board: true },
    },
  };
}

const MASKED = { mask: 'subject' };

describe('the photo’s own steps', () => {
  test('the first of a kind under the first layer, on no layer, without a mask', () => {
    const masked = step(ADJUST, { mask: 'ellipse' });
    const own = step(ADJUST);
    const second = step(ADJUST);
    const photo = boarded(of(masked, own, second), step(ADJUST));
    expect(ownStep(photo, ADJUST)).toBe(own);
    expect([...ownStepsByTool(photo).values()]).toEqual([own]);
    // Over a text it changes the text too: a layer of its own.
    const over = { ...boarded(of(), step('layer:text')) };
    const laid = { ...over, steps: [...over.steps, step(ADJUST)] };
    expect(ownStep(laid, ADJUST)).toBeUndefined();
    // Only its mix differs: still the photo's.
    const mixed = step(ADJUST, { opacity: 50, blend: 'screen' });
    expect(ownStep(of(mixed), ADJUST)).toBe(mixed);
  });

  test('go in one order, whatever was moved first', () => {
    const order: [string, string][] = [
      [ADJUST, 'exposure'],
      [TONE, 'highlights'],
      ['layer:presence', 'clarity'],
      ['layer:calibration', 'redHue'],
      ['layer:levels', 'gamma'],
      ['layer:curve', 'darks'],
      ['layer:vignette', 'amount'],
    ];
    const kinds = order.map(([tool]) => tool);
    for (const sequence of [
      order,
      [...order].reverse(),
      [2, 5, 6, 4, 0, 3, 1].map((at) => order[at]),
      [5, 4, 0].map((at) => order[at]),
    ]) {
      const photo = sequence.reduce(
        (now, [tool, key]) => moved(now, tool, key, 10),
        EMPTY,
      );
      const used = sequence.map(([tool]) => tool);
      expect(tools(photo)).toEqual(kinds.filter((tool) => used.includes(tool)));
    }
    // Auto puts what it adds there too.
    const shadowed = moved(EMPTY, TONE, 'shadows', 20);
    const values: AutoValues = { exposure: 10, shadows: 5 };
    expect(tools(after(shadowed, setAutoValues(shadowed, values)))).toEqual([
      ADJUST,
      TONE,
    ]);
  });

  test('a kind of no order, and one with nothing after it, goes last of the photo’s own', () => {
    const photo = boarded(of(step('layer:grain'), step(ADJUST)), step(TONE));
    expect(ownEnd(photo)).toBe(2);
    expect(ownIndex(photo, 'layer:cutout')).toBe(2);
    expect(ownIndex(photo, TONE)).toBe(2);
  });

  test('a document made before keeps its order: curves under levels stay there', () => {
    const before = of(step('layer:curve'), step('layer:levels'));
    const now = moved(before, 'layer:levels', 'gamma', 2);
    expect(tools(now)).toEqual(['layer:curve', 'layer:levels']);
  });

  test('never under a step that runs a model, so a slider moved doesn’t run it', () => {
    // Highlights, then the cutout: exposure goes over the cutout.
    const cut = of(step(TONE), step('layer:cutout'));
    expect(tools(moved(cut, ADJUST, 'exposure', 10))).toEqual([
      TONE,
      'layer:cutout',
      ADJUST,
    ]);
    // Over one with a subject mask, a fill by the model; among what is over it in order.
    const masked = of(
      step(TONE),
      step(ADJUST, MASKED),
      step('layer:vignette', { amount: 5 }),
    );
    expect(ownIndex(masked, ADJUST)).toBe(2);
    const filled = of(step(TONE), step('layer:inpaint', { fill: 'model' }));
    expect(ownIndex(filled, ADJUST)).toBe(2);
    const texture = of(step(TONE), step('layer:inpaint', { fill: 'texture' }));
    expect(ownIndex(texture, ADJUST)).toBe(0);
    // A hidden one runs nothing.
    const hidden = of(step(TONE), step('layer:cutout', {}, { enabled: false }));
    expect(ownIndex(hidden, ADJUST)).toBe(0);
  });

  test('Camera RAW comes first of all, turned or straightened after it', () => {
    const raw = step('layer:raw', { linear: 'camera', exposure: -1 });
    const turned = after(
      of(raw),
      setToolProp(of(raw), {
        toolId: 'layer:transform',
        path: 'layer.rotate',
        value: 90,
        index: 0,
        others: [],
      }),
    );
    expect(tools(turned)).toEqual(['layer:raw', 'layer:transform']);
    const level = after(
      of(raw),
      straightenAlong(
        of(raw),
        { x: 0, y: 0.5 },
        { x: 1, y: 0.55 },
        { width: 100, height: 100 },
      ),
    );
    expect(tools(level)).toEqual(['layer:raw', 'layer:transform']);
    // Cropped first, developed after: the same.
    const cropped = of(step('layer:crop'), raw);
    expect(tools(moved(cropped, ADJUST, 'contrast', 5))).toEqual([
      'layer:raw',
      'layer:crop',
      ADJUST,
    ]);
  });

  test('hidden or locked, itself or its group’s doing: it is held', () => {
    const photo = of(
      step(ADJUST, {}, { enabled: false }),
      step(TONE, {}, { locked: true }),
      step('layer:presence'),
    );
    expect(heldOwn(photo, [ADJUST, TONE, 'layer:presence'])).toEqual([
      { toolId: ADJUST, stepId: photo.steps[0].id, by: 'hidden' },
      { toolId: TONE, stepId: photo.steps[1].id, by: 'locked' },
    ]);
    expect(heldOwn(photo, ['layer:presence', 'layer:vignette'])).toEqual([]);
    const back = after(photo, releaseOwn(photo, [ADJUST, TONE]));
    expect(heldOwn(back, [ADJUST, TONE])).toEqual([]);
    expect(releaseOwn(back, [ADJUST, TONE])).toBeNull();
  });
});

describe('a drag under a step that runs a model', () => {
  /** Whether dragging `key` of the step at `index` waits. */
  const waits = (photo: PhotoDocument, index: number) =>
    waitsForModel(photo, {
      ...photo,
      steps: photo.steps.map((each, i) =>
        i === index ? { ...each, values: { ...each.values, x: 1 } } : each,
      ),
    });

  test('waits under a cutout, a denoise, a subject mask, a model’s fill, on a layer too', () => {
    const own = step(ADJUST);
    for (const over of [
      step('layer:cutout'),
      step('layer:denoise'),
      step(ADJUST, MASKED),
      step('layer:inpaint', { fill: 'model' }),
    ]) {
      expect(waits(of(own, over), 0), over.toolId).toBe(true);
      expect(waits(boarded(of(own), over), 0), over.toolId).toBe(true);
      // The first one runs nothing, the second does.
      expect(
        waits(of(own, step('layer:inpaint', { fill: 'texture' }), over), 0),
      ).toBe(true);
      expect(runsModel(of(over), over)).toBe(true);
    }
  });

  test('not over it, not of the masked one itself, not under an enlarging or a hidden one', () => {
    expect(waits(of(step('layer:cutout'), step(ADJUST)), 1)).toBe(false);
    expect(waits(of(step(ADJUST, MASKED)), 0)).toBe(false);
    expect(waits(of(step('layer:raw'), step('layer:upscale')), 0)).toBe(false);
    expect(
      waits(of(step(ADJUST), step('layer:cutout', {}, { enabled: false })), 0),
    ).toBe(false);
    const photo = of(step(ADJUST), step('layer:cutout'));
    expect(waitsForModel(photo, photo)).toBe(false);
  });

  test('a step added under it by the first move waits too', () => {
    const cut = of(step('layer:cutout'));
    const raw = { ...cut, steps: [step('layer:raw'), ...cut.steps] };
    expect(waitsForModel(cut, raw)).toBe(true);
    const over = { ...cut, steps: [...cut.steps, step(ADJUST)] };
    expect(waitsForModel(cut, over)).toBe(false);
  });
});

describe('the photo’s own values put back', () => {
  const VALUES: OwnValue[] = [
    { toolId: ADJUST, key: 'exposure', value: 0 },
    { toolId: ADJUST, key: 'contrast', value: 0 },
    { toolId: TONE, key: 'highlights', value: 0 },
    { toolId: 'layer:vignette', key: 'amount', value: 0 },
    { toolId: 'layer:raw', key: 'exposure', value: 0 },
  ];

  test('several layers’ at once, one edit; each to the start it is given', () => {
    const photo = of(
      step(ADJUST, { exposure: 20, saturation: 9 }),
      step('layer:vignette', { amount: 30, size: 70 }),
    );
    const edit = resetOwnValues(photo, VALUES);
    const back = after(photo, edit);
    expect(edit?.key).toBeUndefined();
    expect(back.steps.map(({ values }) => values)).toEqual([
      { exposure: 0, saturation: 9 },
      { amount: 0, size: 70 },
    ]);
    expect(resetOwnValues(back, VALUES)).toBeNull();
    expect(resetOwnValues(EMPTY, VALUES)).toBeNull();
    expect(ownValue(back, 'layer:vignette', 'softness')).toBe(60);
    expect(ownValue(EMPTY, ADJUST, 'exposure')).toBeUndefined();
  });

  test('all of it: the layers go, but Camera RAW and one with another of its kind over it', () => {
    const raw = step('layer:raw', { linear: 'camera', exposure: -2 });
    const own = step(ADJUST, { exposure: 20, saturation: 9 });
    const second = step(ADJUST, { exposure: 5 });
    const photo = of(raw, own, second, step(TONE, { highlights: -5 }));
    const over = after(photo, startOver(photo, VALUES));
    expect(tools(over)).toEqual(['layer:raw', ADJUST, ADJUST]);
    expect(over.steps[0].values).toMatchObject({
      linear: 'camera',
      exposure: 0,
    });
    expect(over.steps[1].id).toBe(own.id);
    expect(over.steps[1].values).toMatchObject({ exposure: 0, saturation: 0 });
    expect(over.steps[2]).toEqual(second);
    expect(startOver(over, VALUES)).toBeNull();
    expect(startOver(EMPTY, VALUES)).toBeNull();
    // One selected goes: the photo is.
    const picked: PhotoDocument = {
      ...of(own),
      selection: { kind: 'step', stepId: own.id },
    };
    expect(after(picked, startOver(picked, VALUES)).selection).toEqual({
      kind: 'source',
    });
  });
});

test('a photo’s order is read as it is, however it was made', () => {
  const old = layered(of(step(TONE), step(ADJUST)), 'layer:text').photo;
  expect(tools(old).slice(0, 2)).toEqual([TONE, ADJUST]);
  // Moved in it, nothing else moves.
  expect(tools(moved(old, ADJUST, 'exposure', 5)).slice(0, 2)).toEqual([
    TONE,
    ADJUST,
  ]);
});
