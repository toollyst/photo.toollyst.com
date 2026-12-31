import {
  type AnswerJob,
  type Area,
  type AreaAnswer,
  type AreaShape,
  normalizeArea,
  type SampledJob,
} from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addLayer,
  areaJob,
  areaLooks,
  changePick,
  featherArea,
  insertStep,
  invertArea,
  lastPick,
  type PhotoDocument,
  pickFlow,
  reframeArea,
  retakeFlow,
  selectArea,
  thingsCalled,
  transformSelection,
} from '../../src';
import { add, after, EMPTY, layered } from '../fixtures';

/*
 * Selections found in the picture: what they go on looking at, what they
 * keep of what was found, and their values changed once they are picked.
 */

const SKY: AreaShape = { kind: 'sky' };
const BACKGROUND: AreaShape = {
  kind: 'area',
  area: {
    parts: [{ op: 'add', shape: { kind: 'subject' } }],
    feather: 0,
    invert: true,
  },
};
const crop = (photo: PhotoDocument) =>
  add(photo, 'layer:crop', {
    values: { area: { x: 0, y: 0, width: 0.5, height: 1 }, aspect: 'free' },
  });
const fill = (photo: PhotoDocument) =>
  after(
    photo,
    addLayer(
      { ...photo, selection: { kind: 'output' } },
      { toolId: 'layer:fill', values: {}, name: 'Fill' },
      [],
    ),
  );
/** A layer put in under all there is. */
const addUnder = (photo: PhotoDocument, toolId: string) => {
  const edit = insertStep(
    { ...photo, selection: { kind: 'output' } },
    { toolId, index: 0, others: [] },
  );
  if (!edit) throw new Error('nothing to do');
  return edit;
};
const shapeOf = (photo: PhotoDocument) => photo.area?.parts.at(-1)?.shape;
/** The kinds of the steps a selection's last shape looks at; null: all that shows. */
const seen = (photo: PhotoDocument) => {
  const shape = areaJob(photo)?.parts.at(-1)?.shape;
  const looking = shape?.kind === 'area' ? shape.area.parts[0].shape : shape;
  const { under } = (looking ?? {}) as SampledJob;
  return under?.map(({ layers }) => layers[0]?.kind) ?? null;
};

describe('what a selection looks at', () => {
  it('on a photo with no layer is the photo, whatever is put on it later', () => {
    const picked = after(EMPTY, selectArea(EMPTY, SKY));
    expect(shapeOf(picked)).toEqual({ kind: 'sky', upTo: 'photo' });
    // Nothing on it yet: the photo is all that shows.
    expect(seen(picked)).toBeNull();
    expect(seen(fill(picked))).toEqual([]);
    // Its name stays the same, so no model looks again.
    const before = areaLooks(picked, picked.area as never);
    const filled = fill(picked);
    expect(areaLooks(filled, filled.area as never)).toEqual(before);
  });

  it('is through every crop and turn there is now, made before or after', () => {
    const cropped = crop(EMPTY);
    const picked = after(cropped, selectArea(cropped, SKY));
    // A crop on top is no layer: it is the photo that was looked at.
    expect(shapeOf(picked)).toEqual({ kind: 'sky', upTo: 'photo' });
    const more = add(fill(picked), 'layer:resize', {
      values: { width: 100, height: 100 },
    });
    expect(seen(more)).toEqual(['crop', 'resize']);
    // One picked before, and kept with the crop's own id, is read the same.
    const kept: PhotoDocument = {
      ...more,
      area: {
        parts: [
          { op: 'add', shape: { kind: 'sky', upTo: cropped.steps[0].id } },
        ],
        feather: 0,
        invert: false,
      },
    };
    expect(seen(kept)).toEqual(['crop', 'resize']);
    expect(Object.values(areaLooks(kept, kept.area as never).at)[0]).toEqual(
      Object.values(areaLooks(more, more.area as never).at)[0],
    );
  });

  it('is what showed inside another selection too: the background’s subject', () => {
    const text = layered(EMPTY, 'layer:text');
    const picked = after(text.photo, selectArea(text.photo, BACKGROUND));
    expect(shapeOf(picked)).toMatchObject({
      kind: 'area',
      area: { parts: [{ shape: { kind: 'subject', upTo: text.id } }] },
    });
    expect(seen(fill(picked))).toEqual(['board', 'text']);
    const moved = after(
      EMPTY,
      selectArea(EMPTY, {
        kind: 'moved',
        matrix: [1, 0, 0, 1, 0.1, 0],
        area: { parts: [{ op: 'add', shape: SKY }], feather: 0, invert: false },
      }),
    );
    expect(shapeOf(moved)).toMatchObject({
      area: { parts: [{ shape: { upTo: 'photo' } }] },
    });
  });

  it('is not what was put in under it since by what was done with it (`without`), kept, cropped or read again', () => {
    const filled = fill(EMPTY);
    const picked = after(filled, selectArea(filled, BACKGROUND));
    const under = after(picked, {
      ...addUnder(picked, 'layer:inpaint'),
      result: undefined,
    });
    expect(seen(under)).toEqual(null);
    const erase = under.steps[0].id;
    const { shape } = under.area?.parts[0] ?? {};
    if (shape?.kind !== 'area') throw new Error('Not kept whole.');
    const [inner] = shape.area.parts;
    const without: PhotoDocument = {
      ...under,
      area: {
        parts: [
          {
            op: 'add',
            shape: {
              kind: 'area',
              area: {
                ...shape.area,
                parts: [
                  {
                    op: 'add',
                    shape: {
                      ...inner.shape,
                      without: [erase],
                    } as AreaShape,
                  },
                ],
              },
            },
          },
        ],
        feather: 0,
        invert: false,
      },
    };
    expect(seen(without)).toEqual(['board', 'fill']);
    expect(areaLooks(without, without.area as never).at).toEqual(
      Object.fromEntries(
        Object.values(areaLooks(picked, picked.area as never).at).map(
          (jobs) => [`up to ${picked.steps.at(-1)?.id} without ${erase}`, jobs],
        ),
      ),
    );
    // As it is written and read again, and cropped.
    const again = normalizeArea(JSON.parse(JSON.stringify(without.area)));
    expect(again).toEqual(without.area);
    expect(seen(crop(without))).toEqual(['crop', 'board', 'fill']);
  });

  it('is all that shows for one kept from before that said nothing', () => {
    const old: PhotoDocument = {
      ...fill(EMPTY),
      area: {
        parts: [{ op: 'add', shape: SKY }],
        feather: 0,
        invert: false,
      },
    };
    expect(seen(old)).toBeNull();
    expect(Object.keys(areaLooks(old, old.area as never).at)).toEqual(['all']);
  });
});

const view = { x: 0, y: 0, width: 1, height: 1 };
const box = { x: 0.2, y: 0.2, width: 0.4, height: 0.4 };
const larger = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 };
/** Answers as the engine gives them, and what was asked. */
function answering(over: Partial<Record<string, AreaAnswer>> = {}) {
  const asked: AnswerJob[] = [];
  const masks = [new Uint8ClampedArray(1), new Uint8ClampedArray(1)];
  return {
    asked,
    answer: async (job: AnswerJob): Promise<AreaAnswer> => {
      asked.push(job);
      const given = over[job.ask.kind];
      if (given) return given;
      switch (job.ask.kind) {
        case 'object':
          return {
            kind: 'object',
            answers: {
              width: 1,
              height: 1,
              view,
              masks: [masks[0], masks[0], masks[1]],
              boxes: [box, box, larger],
              first: 'part',
              takes: ['part', 'whole'],
            },
          };
        case 'people':
          return {
            kind: 'people',
            found: {
              width: 1,
              height: 1,
              classes: new Float32Array(6),
              faces: [],
            },
            people: {
              labels: new Int32Array(1),
              persons: [
                { box, face: null },
                { box: larger, face: null },
              ],
            },
          };
        case 'color':
          return { kind: 'color', color: '#102030' };
        default:
          throw new Error(`Not asked here: ${job.ask.kind}.`);
      }
    },
  };
}

/** Picks a shape as a hand or an agent does; the document after. */
async function pick(
  photo: PhotoDocument,
  shape: AreaShape,
  ports = answering(),
  change: 'replace' | 'add' = 'replace',
) {
  const flow = await pickFlow(photo, shape, change, ports);
  if ('problem' in flow) throw new Error(flow.problem);
  return after(photo, flow.make(photo, []));
}
const at = { x: 0.3, y: 0.4 };
const POINT = { kind: 'object', at, rect: view } as AreaShape;

describe('what is kept of what was found', () => {
  it('is the answer and the box of a thing pressed on', async () => {
    const ports = answering();
    const photo = await pick(EMPTY, POINT, ports);
    expect(shapeOf(photo)).toEqual({
      kind: 'object',
      at,
      take: 'part',
      rect: box,
      upTo: 'photo',
    });
    expect(ports.asked).toEqual([
      { ask: { kind: 'object', at }, look: {}, shown: [] },
    ]);
    // The one asked for, when one is.
    const whole = await pick(EMPTY, { ...POINT, take: 'whole' } as AreaShape);
    expect(shapeOf(whole)).toMatchObject({ take: 'whole', rect: larger });
  });

  it('is the box of one person, and the color picked; of everyone, a box or the sky, nothing', async () => {
    const person = { kind: 'people', person: 1, parts: ['hair'] } as AreaShape;
    expect(shapeOf(await pick(EMPTY, person))).toEqual({
      ...person,
      box: larger,
      upTo: 'photo',
    });
    const color = {
      kind: 'color',
      x: 0.1,
      y: 0.2,
      tolerance: 60,
      contiguous: true,
    } as AreaShape;
    expect(shapeOf(await pick(EMPTY, color))).toEqual({
      ...color,
      color: '#102030',
      upTo: 'photo',
    });
    const ports = answering();
    for (const shape of [
      SKY,
      BACKGROUND,
      { kind: 'people', person: null, parts: ['person'] },
      { kind: 'object', rect: box },
    ] as AreaShape[]) {
      await pick(EMPTY, shape, ports);
    }
    expect(ports.asked).toEqual([]);
  });

  it('is looked for in what showed when it was asked, though a layer comes meanwhile', async () => {
    const text = layered(EMPTY, 'layer:text');
    const flow = await pickFlow(text.photo, POINT, 'replace', answering());
    if ('problem' in flow) throw new Error(flow.problem);
    expect(flow.takes).toEqual(['part', 'whole']);
    const now = fill(text.photo);
    expect(shapeOf(after(now, flow.make(now, [])))).toMatchObject({
      upTo: text.id,
    });
    // What it looked at changed: nothing is made of it.
    const [first] = text.photo.steps;
    const other: PhotoDocument = {
      ...text.photo,
      steps: [{ ...first, values: { ...first.values, text: 'Other' } }],
    };
    expect(flow.make(other, [])).toBeNull();
    expect(flow.still?.(other)).toBe(false);
  });

  it('is nothing where nothing was found', async () => {
    const none = answering({
      object: {
        kind: 'object',
        answers: {
          width: 1,
          height: 1,
          view,
          masks: [],
          boxes: [null, null, null],
          first: 'part',
          takes: [],
        },
      },
    });
    expect(await pickFlow(EMPTY, POINT, 'replace', none)).toEqual({
      problem: 'empty',
    });
    const fifth = { kind: 'people', person: 4, parts: ['person'] } as AreaShape;
    expect(await pickFlow(EMPTY, fifth, 'replace', answering())).toEqual({
      problem: 'empty',
    });
    // Taking from nothing: there is no edit to look for.
    expect(await pickFlow(EMPTY, SKY, 'subtract', answering())).toEqual({
      problem: 'nothing',
    });
  });

  it('goes with the photo as it is cropped, and is whole again after', async () => {
    const how = {
      from: { width: 640, height: 480 },
      to: { width: 199, height: 113 },
      at: { x: -301, y: -7 },
    };
    const back = {
      from: how.to,
      to: how.from,
      at: { x: -how.at.x, y: -how.at.y },
    };
    for (const shape of [
      POINT,
      { kind: 'people', person: 0, parts: ['person'] },
      { kind: 'color', x: 0.1, y: 1 / 3, tolerance: 32, contiguous: true },
    ] as AreaShape[]) {
      const { area } = await pick(EMPTY, shape);
      if (!area) throw new Error('Nothing selected.');
      const cropped = reframeArea(area, how).parts[0].shape;
      const [x, y] =
        cropped.kind === 'object' && cropped.at
          ? [cropped.at.x, cropped.at.y]
          : cropped.kind === 'color'
            ? [cropped.x, cropped.y]
            : cropped.kind === 'people' && cropped.box
              ? [cropped.box.x, cropped.box.y]
              : [];
      expect([x, y].every((value) => value !== undefined)).toBe(true);
      expect(x).toBeLessThan(0);
      const again = reframeArea(reframeArea(area, how), back).parts[0].shape;
      const close = (value: unknown): unknown =>
        typeof value === 'number'
          ? Math.round(value * 1e8) / 1e8
          : value && typeof value === 'object'
            ? Object.fromEntries(
                Object.entries(value).map(([key, each]) => [key, close(each)]),
              )
            : value;
      expect(close(again)).toEqual(close(area.parts[0].shape));
    }
  });
});

describe('the values of what was just picked', () => {
  const depth: AreaShape = { kind: 'depth', near: 0, far: 30, feather: 5 };

  it('change the last shape alone: what it was added to, the soft edge and the inversion stay', () => {
    let photo = after(
      EMPTY,
      selectArea(EMPTY, {
        kind: 'rect',
        rect: { x: 0, y: 0, width: 0.5, height: 1 },
      }),
    );
    photo = after(photo, selectArea(photo, depth, 'subtract'));
    photo = after(photo, featherArea(photo, 7));
    photo = after(photo, invertArea(photo));
    expect(lastPick(photo.area)).toEqual({ ...depth, upTo: 'photo' });
    const filled = fill(photo);
    const edit = changePick(filled, { near: 10, far: 45 });
    expect(edit?.key).toBe('area:values');
    const now = after(filled, edit);
    expect(now.area).toEqual({
      ...photo.area,
      parts: [
        photo.area?.parts[0],
        {
          op: 'subtract',
          // What it looks at stays the picture it was picked on.
          shape: { ...depth, near: 10, far: 45, upTo: 'photo' },
        },
      ],
    });
    // The same values: nothing to do.
    expect(changePick(now, { near: 10, far: 45 })).toBeNull();
  });

  it('are found inside one moved as a whole, or kept whole inside another', () => {
    let photo = after(EMPTY, selectArea(EMPTY, depth));
    photo = after(
      photo,
      transformSelection(photo, { x: 0.1, y: 0 }, { width: 100, height: 50 }),
    );
    expect(photo.area?.parts[0].shape.kind).toBe('moved');
    expect(lastPick(photo.area)).toMatchObject({ kind: 'depth', far: 30 });
    const now = after(photo, changePick(photo, { far: 60 }));
    expect(now.area?.parts[0].shape).toMatchObject({
      kind: 'moved',
      area: { parts: [{ shape: { kind: 'depth', far: 60, upTo: 'photo' } }] },
    });
    const background = after(EMPTY, selectArea(EMPTY, BACKGROUND));
    expect(lastPick(background.area)).toMatchObject({ kind: 'subject' });
  });

  it('are none of a selection there isn’t, or one with none to change', () => {
    expect(lastPick(undefined)).toBeNull();
    expect(changePick(EMPTY, { far: 10 })).toBeNull();
    const sky = after(EMPTY, selectArea(EMPTY, SKY));
    expect(changePick(sky, { far: 10 })).toBeNull();
  });

  it('take another of a thing’s answers, its box with it, on the picture it was picked on', async () => {
    const picked = fill(await pick(EMPTY, POINT));
    const ports = answering();
    const flow = await retakeFlow(picked, 'whole', ports);
    if ('problem' in flow) throw new Error(flow.problem);
    expect(ports.asked[0]).toMatchObject({
      ask: { kind: 'object', at },
      look: { under: [] },
    });
    expect(shapeOf(after(picked, flow.make(picked, [])))).toEqual({
      kind: 'object',
      at,
      take: 'whole',
      rect: larger,
      upTo: 'photo',
    });
    // Nothing pressed on: nothing to take more or less of.
    const sky = after(EMPTY, selectArea(EMPTY, SKY));
    expect(await retakeFlow(sky, 'whole', ports)).toEqual({
      problem: 'nothing',
    });
  });
});

describe('things found by their name', () => {
  const RED = { x: 0.6, y: 0.1, width: 0.2, height: 0.2 };
  const TALL = { x: 0.1, y: 0.1, width: 0.3, height: 0.8 };
  /** The model's answer, surest first, and what it was asked. */
  const names = (...boxes: (typeof RED)[]) => {
    const asked: AnswerJob[] = [];
    const answer = async (job: AnswerJob): Promise<AreaAnswer> => {
      asked.push(job);
      return {
        kind: 'named',
        color: null,
        things: boxes.map((box, i) => ({ box, sure: 0.9 - i / 10 })),
      };
    };
    return { asked, answer };
  };
  const WORDS: AreaShape = { kind: 'named', words: 'umbrella', boxes: [] };

  it('are kept with the words, from left to right, on the photo they were found in', async () => {
    const ports = names(RED, TALL);
    const made = await pickFlow(EMPTY, WORDS, 'replace', ports);
    if ('problem' in made) throw new Error(made.problem);
    expect(shapeOf(after(EMPTY, made.make(EMPTY, [])))).toEqual({
      kind: 'named',
      words: 'umbrella',
      boxes: [TALL, RED],
      upTo: 'photo',
    });
    expect(ports.asked.map(({ ask }) => ask)).toEqual([
      { kind: 'named', words: 'umbrella' },
    ]);
    // The same, told and not selected.
    expect(
      (await thingsCalled(EMPTY, { words: 'umbrella' }, ports)).map(
        ({ box }) => box,
      ),
    ).toEqual([TALL, RED]);
  });

  it('asked for in a color, are those of it; all of them where none is', async () => {
    const asking = (is: (at: number) => boolean) => async (job: AnswerJob) => {
      const { ask } = job;
      if (ask.kind === 'outline') {
        expect(ask.color).toBe('red');
        return { kind: 'outline' as const, is: is(ask.at) };
      }
      const said = await names(RED, TALL).answer(job);
      return { ...said, color: 'red' } as AreaAnswer;
    };
    const boxes = async (is: (at: number) => boolean) => {
      const answer = asking(is);
      const made = await pickFlow(EMPTY, WORDS, 'replace', { answer });
      return 'problem' in made ? made : made.shape;
    };
    expect(await boxes((at) => at === 1)).toMatchObject({
      boxes: [{ ...TALL, off: true }, RED],
    });
    expect(await boxes(() => false)).toMatchObject({ boxes: [TALL, RED] });
  });

  it('that are none are nothing to select', async () => {
    expect(await pickFlow(EMPTY, WORDS, 'replace', names())).toEqual({
      problem: 'empty',
    });
  });

  it('are left out and put back as one edit after another, and stay out when they are found again and as the canvas turns', async () => {
    const made = await pickFlow(EMPTY, WORDS, 'replace', names(RED, TALL));
    if ('problem' in made) throw new Error(made.problem);
    const both = after(EMPTY, made.make(EMPTY, []));
    const without = after(
      both,
      changePick(both, { boxes: [TALL, { ...RED, off: true }] }),
    );
    expect(shapeOf(without)).toMatchObject({
      boxes: [{ x: 0.1 }, { off: true }],
    });
    // Found a little apart, and one more.
    const near = { ...RED, x: 0.61 };
    const more = { x: 0.85, y: 0.5, width: 0.1, height: 0.1 };
    const again = await pickFlow(
      without,
      shapeOf(without) as AreaShape,
      'replace',
      names(near, TALL, more),
    );
    if ('problem' in again) throw new Error(again.problem);
    expect(again.shape).toMatchObject({
      boxes: [TALL, { ...near, off: true }, more],
    });
    const cropped = reframeArea(without.area as Area, {
      from: { width: 200, height: 100 },
      to: { width: 100, height: 100 },
      at: { x: -100, y: 0 },
    });
    expect(lastPick(cropped)).toMatchObject({
      words: 'umbrella',
      boxes: [{ x: -0.8 }, { x: 0.2, off: true }],
    });
  });
});
