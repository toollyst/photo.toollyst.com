import type { FormValues } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import {
  type AutoValues,
  heldOwn,
  isGrayedOut,
  isStepOn,
  jobsOf,
  measuredSettings,
  type OwnValue,
  ownEnd,
  ownIndex,
  ownPlace,
  ownStep,
  ownStepsByTool,
  ownStepsOf,
  ownValue,
  type PhotoDocument,
  pickPointColor,
  releaseOwn,
  resetOwnValues,
  runsModel,
  type Step,
  setAutoValues,
  setToolProp,
  startOver,
  straightenAlong,
  switchGray,
  switchOwn,
  waitsForModel,
} from '../../src';
import { after, EMPTY, layered, tools } from '../fixtures';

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
const DENOISE = 'layer:denoise';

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
      ['layer:denoise', 'strength'],
      ['layer:noise-reduction', 'luminance'],
      ['layer:sharpen', 'amount'],
      [ADJUST, 'exposure'],
      [TONE, 'highlights'],
      ['layer:presence', 'clarity'],
      ['layer:calibration', 'redHue'],
      ['layer:black-white', 'blues'],
      ['layer:mixer', 'blueHue'],
      ['layer:point-color', 'hue'],
      ['layer:levels', 'gamma'],
      ['layer:curve', 'darks'],
      ['layer:color-grading', 'shadowsHue'],
      ['layer:lut', 'opacity'],
      ['layer:vignette', 'amount'],
      ['layer:grain', 'amount'],
    ];
    const kinds = order.map(([tool]) => tool);
    for (const sequence of [
      order,
      [...order].reverse(),
      [2, 8, 15, 5, 10, 13, 4, 0, 11, 9, 14, 7, 3, 6, 12, 1].map(
        (at) => order[at],
      ),
      [15, 11, 9, 6, 4, 0].map((at) => order[at]),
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
    const photo = boarded(of(step('layer:blur'), step(ADJUST)), step(TONE));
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

  test('AI noise reduction goes right over Camera RAW, under the crop and a model too', () => {
    const photo = of(
      step('layer:raw', { linear: 'camera' }),
      step('layer:crop'),
      step(ADJUST),
      step('layer:cutout'),
    );
    expect(ownIndex(photo, DENOISE)).toBe(1);
    expect(ownIndex(of(step('layer:cutout')), DENOISE)).toBe(0);
    expect(ownIndex(of(step('layer:crop')), DENOISE)).toBe(0);
    // What is moved after it goes over it: its model never runs for them.
    const clean = after(photo, switchOwn(photo, DENOISE, { others: [] }));
    expect(tools(clean).slice(1)).toEqual([
      DENOISE,
      'layer:crop',
      ADJUST,
      'layer:cutout',
    ]);
    expect(ownIndex(of(step(DENOISE)), 'layer:sharpen')).toBe(1);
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

const GRAY = 'layer:black-white';
const MIXER = 'layer:mixer';
const POINT = 'layer:point-color';

describe('colors picked on the photo: as many as there are', () => {
  test('all under the first layer without a mask are its own, a new one after them', () => {
    const [one, two] = [step(POINT), step(POINT)];
    const masked = step(POINT, { mask: 'ellipse' });
    const curve = step('layer:curve');
    const photo = boarded(of(one, masked, two, curve), step(POINT));
    expect(ownStepsOf(photo, POINT)).toEqual([one, two]);
    expect(ownStepsOf(of(step(MIXER), step(MIXER)), MIXER)).toHaveLength(1);
    const more = after(photo, pickPointColor(photo, '#336699', { others: [] }));
    expect(more.steps[3]).toMatchObject({
      toolId: POINT,
      values: { color: '#336699' },
    });
    expect(more.selection).toEqual(photo.selection);
    // Black & white goes under every one of them, but over a model.
    expect(ownIndex(more, GRAY)).toBe(0);
    const cut = of(one, step('layer:cutout'), two);
    expect(ownIndex(cut, GRAY)).toBe(2);
  });

  test('one picked again keeps all it is set to', () => {
    const own = step(POINT, { color: '#ff0000', hue: 20, range: 10 });
    const photo = of(own, step(POINT, { color: '#00ff00' }));
    const edit = pickPointColor(photo, '#0000ff', {
      into: own.id,
      others: [],
    });
    expect(edit?.key).toBeUndefined();
    expect(edit?.live).toBeUndefined();
    expect(after(photo, edit).steps.map(({ values }) => values)).toEqual([
      { color: '#0000ff', hue: 20, range: 10 },
      { color: '#00ff00' },
    ]);
  });

  test('held by a lock alone, each of them: off by its eye is as it is meant to be', () => {
    const photo = of(
      step(POINT, {}, { enabled: false }),
      step(POINT, {}, { locked: true, enabled: false }),
      step(POINT, {}, { locked: true }),
      step(GRAY, {}, { enabled: false }),
    );
    const held = heldOwn(photo, [GRAY, POINT]);
    expect(held.map(({ stepId, by }) => [stepId, by])).toEqual([
      [photo.steps[1].id, 'locked'],
      [photo.steps[2].id, 'locked'],
    ]);
    const back = after(photo, releaseOwn(photo, [GRAY, POINT]));
    expect(back.steps.map(({ enabled, locked }) => [enabled, locked])).toEqual([
      [false, undefined],
      [false, undefined],
      [true, undefined],
      [false, undefined],
    ]);
  });

  test('all go when the photo’s values start over, Black & white with them, one undo', () => {
    const laid = step(POINT, MASKED);
    const photo = of(step(GRAY), step(POINT), step(POINT), laid, step(MIXER));
    const values: OwnValue[] = [
      { toolId: POINT, key: 'hue', value: 0 },
      { toolId: GRAY, key: 'blues', value: 20 },
      { toolId: MIXER, key: 'redHue', value: 0 },
    ];
    expect(after(photo, startOver(photo, values)).steps).toEqual([laid]);
    // The colors alone, as their group is put back.
    const colors = after(photo, startOver(photo, values.slice(0, 1)));
    expect(tools(colors)).toEqual([GRAY, POINT, MIXER]);
  });
});

describe('AI noise reduction, on and off by its button', () => {
  test('is added once with the strength given, hidden and shown after, that kept', () => {
    const photo = of(step(ADJUST));
    const on = after(
      photo,
      switchOwn(photo, DENOISE, { others: [], values: { strength: 70 } }),
    );
    expect(tools(on)).toEqual([DENOISE, ADJUST]);
    expect(on.steps[0]).toMatchObject({
      enabled: true,
      values: { strength: 70 },
    });
    expect(on.selection).toEqual(photo.selection);
    const set = moved(on, DENOISE, 'strength', 40);
    const off = after(set, switchOwn(set, DENOISE, { others: [] }));
    expect(off.steps[0]).toMatchObject({
      enabled: false,
      values: { strength: 40 },
    });
    // Off is as it is meant to be: nothing holds it.
    expect(heldOwn(off, [DENOISE])).toEqual([]);
    const again = after(off, switchOwn(off, DENOISE, { others: [] }));
    expect(again.steps).toEqual(set.steps);
  });

  test('the light is measured without it, without sharpening and grain', () => {
    const photo = of(
      step(DENOISE),
      step('layer:noise-reduction'),
      step('layer:sharpen', MASKED),
      step(ADJUST),
      step('layer:grain'),
    );
    expect(measuredSettings(photo).steps.map(({ toolId }) => toolId)).toEqual([
      'layer:noise-reduction',
      ADJUST,
    ]);
  });
});

describe('the photo in black and white', () => {
  const on = (photo: PhotoDocument) =>
    photo.steps.map((each) => isStepOn(photo, each));

  test('is its own layer, added once and then only hidden, what was set in it kept', () => {
    const photo = of(step(ADJUST), step(MIXER), step('layer:curve'));
    const gray = after(photo, switchGray(photo, []));
    expect(tools(gray)).toEqual([ADJUST, GRAY, MIXER, 'layer:curve']);
    expect(gray.selection).toEqual(photo.selection);
    const set = moved(gray, GRAY, 'blues', -40);
    const color = after(set, switchGray(set, []));
    expect(color.steps[1]).toMatchObject({ enabled: false });
    const again = after(color, switchGray(color, []));
    expect(again.steps).toEqual(set.steps);
  });

  test('leaves the photo’s own colors over it nothing: they aren’t drawn, nor hidden', () => {
    const photo = of(
      step(GRAY),
      step(MIXER, { blueSaturation: 50 }),
      step(POINT, { lightness: -60 }),
      step(POINT),
      step('layer:color-grading', { shadowsSaturation: 40 }),
    );
    expect(on(photo)).toEqual([true, false, false, false, true]);
    expect(photo.steps.map((each) => isGrayedOut(photo, each))).toEqual([
      false,
      true,
      true,
      true,
      false,
    ]);
    expect(jobsOf(photo).map(({ enabled }) => enabled)).toEqual(on(photo));
    const color = after(photo, switchGray(photo, []));
    expect(on(color)).toEqual([false, true, true, true, true]);
  });

  test('not those under it, laid over the photo, masked or on a layer', () => {
    const under = of(step(MIXER), step(GRAY), step(MIXER), step(POINT, MASKED));
    expect(on(under)).toEqual([true, true, true, true]);
    const board = boarded(of(step(GRAY)), step(MIXER), step(POINT));
    expect(on(board)).toEqual([true, true, true, true]);
  });

  test('only where it takes the color out: not faded, nor blended another way', () => {
    for (const values of [{ opacity: 60 }, { blend: 'luminosity' }, MASKED]) {
      expect(on(of(step(GRAY, values), step(MIXER)))).toEqual([true, true]);
    }
  });
});

test('a new setting of the photo’s own has its place; a second one, or one with a mask, is laid over', () => {
  const photo = of(step(MIXER), step('layer:color-grading'));
  expect(ownPlace(photo, GRAY)).toBe(0);
  expect(ownPlace(photo, 'layer:curve')).toBe(1);
  expect(ownPlace(photo, GRAY, { mask: 'subject' })).toBeNull();
  expect(ownPlace(photo, GRAY, { mask: 'none' })).toBe(0);
  expect(ownPlace(photo, MIXER)).toBeNull();
  expect(ownPlace(photo, 'layer:high-pass')).toBeNull();
  // Picked colors go one after another.
  const picked = of(step(POINT), step('layer:levels'));
  expect(ownPlace(picked, POINT)).toBe(1);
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
