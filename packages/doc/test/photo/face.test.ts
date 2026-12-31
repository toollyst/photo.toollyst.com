import type { AreaJob } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  changedSettings,
  FACE_TOOL,
  faceFlow,
  faceSettingsOf,
  faceShapeOf,
  isFlowProblem,
  orderFaces,
  type PhotoDocument,
  personOf,
  reshapeFace,
} from '../../src';
import { add, after, EMPTY, faceAt, tools } from '../fixtures';

const LEFT = faceAt(0.3, 0.5, 0.2);
const RIGHT = faceAt(0.7, 0.45, 0.2);

const faceSteps = (photo: PhotoDocument) =>
  photo.steps.filter((step) => step.toolId === FACE_TOOL);

describe('reshapeFace', () => {
  const [left, right] = orderFaces([RIGHT, LEFT]);

  it('numbers faces left to right', () => {
    expect(left.points).toBe(LEFT);
    expect(right.points).toBe(RIGHT);
    expect(left.box.width).toBeCloseTo(0.2, 3);
  });

  it('adds a face layer under every other layer, with the face and its settings', () => {
    const text = add(EMPTY, 'layer:text');
    const photo = add(text, 'layer:crop');
    const edit = reshapeFace(
      photo,
      { face: left, set: { width: -25, jawline: -20 } },
      [],
    );
    const done = after(photo, edit);
    expect(tools(done)).toEqual([
      'layer:crop',
      FACE_TOOL,
      'layer:board',
      'layer:text',
    ]);
    const [step] = faceSteps(done);
    expect(edit?.result).toBe(step.id);
    expect(edit?.label).toBe('Reshape face');
    expect(step.values.points).toEqual(LEFT);
    expect(faceShapeOf(step)).toMatchObject({
      width: -25,
      jawline: -20,
      chin: 0,
    });
  });

  it('changes the face layer a face already has, and adds to it with `by`', () => {
    const once = after(
      EMPTY,
      reshapeFace(EMPTY, { face: left, set: { width: -20 } }, []),
    );
    const twice = after(
      once,
      reshapeFace(once, { face: left, by: { width: -10, eyeSize: 15 } }, []),
    );
    expect(faceSteps(twice)).toHaveLength(1);
    expect(faceShapeOf(faceSteps(twice)[0])).toMatchObject({
      width: -30,
      eyeSize: 15,
    });
    // Another face gets a layer of its own.
    const both = after(
      twice,
      reshapeFace(twice, { face: right, set: { smile: 30 } }, []),
    );
    expect(faceSteps(both)).toHaveLength(2);
  });

  it('gives an eye its own settings from what both had, and both alike again', () => {
    const settings = (photo: PhotoDocument) =>
      changedSettings(faceShapeOf(faceSteps(photo)[0]));
    const go = (
      photo: PhotoDocument,
      change: Omit<Parameters<typeof reshapeFace>[1], 'face'>,
    ) => after(photo, reshapeFace(photo, { face: left, ...change }, []));
    const both = go(EMPTY, { set: { eyeSize: 20, eyeTilt: 10 } });
    // The right one alone, a little more: the left one stays.
    const own = go(both, { by: { rightEyeSize: 5 } });
    expect(settings(own)).toEqual({
      eyesApart: true,
      eyeSize: 20,
      eyeTilt: 10,
      rightEyeSize: 25,
      rightEyeTilt: 10,
    });
    // Then the left one alone.
    expect(settings(go(own, { set: { eyeSize: 0 } }))).toMatchObject({
      rightEyeSize: 25,
    });
    expect(settings(go(own, { set: { eyesApart: false } }))).toEqual({
      eyeSize: 20,
      eyeTilt: 10,
    });
  });

  it('leaves each eye what it had when the photo was mirrored since', () => {
    const own = after(
      EMPTY,
      reshapeFace(
        EMPTY,
        { face: left, set: { eyeSize: 30, rightEyeSize: -10 } },
        [],
      ),
    );
    // Its points go with the photo; found again, the other eye is the first.
    const flip = (points: readonly number[]) =>
      points.map((n, i) => (i % 2 ? n : 1 - n));
    const [step] = faceSteps(own);
    const mirrored = {
      ...own,
      steps: own.steps.map((each) =>
        each.id === step.id
          ? { ...each, values: { ...each.values, points: flip(LEFT) } }
          : each,
      ),
    };
    const [again] = orderFaces([faceAt(0.7, 0.5, 0.2)]);
    expect(faceSettingsOf(mirrored, again)).toMatchObject({
      eyeSize: -10,
      rightEyeSize: 30,
    });
    const more = after(
      mirrored,
      reshapeFace(mirrored, { face: again, set: { smile: 10 } }, []),
    );
    expect(faceShapeOf(faceSteps(more)[0])).toMatchObject({
      eyeSize: -10,
      rightEyeSize: 30,
      smile: 10,
    });
  });

  it('keeps settings within ±100, and does nothing when nothing changes', () => {
    const once = after(
      EMPTY,
      reshapeFace(EMPTY, { face: left, set: { chin: 90 } }, []),
    );
    const more = after(
      once,
      reshapeFace(once, { face: left, by: { chin: 40 } }, []),
    );
    expect(faceShapeOf(faceSteps(more)[0]).chin).toBe(100);
    expect(
      reshapeFace(more, { face: left, set: { chin: 100 } }, []),
    ).toBeNull();
    expect(reshapeFace(EMPTY, { face: left, set: {} }, [])).toBeNull();
  });

  it('smooths the skin in the same face layer, within 0–100, its texture kept unless asked', () => {
    const shaped = after(
      EMPTY,
      reshapeFace(EMPTY, { face: left, set: { width: -20 } }, []),
    );
    const smooth = after(
      shaped,
      reshapeFace(shaped, { face: left, set: { skin: 40 } }, []),
    );
    expect(faceSteps(smooth)).toHaveLength(1);
    const [step] = faceSteps(smooth);
    expect(faceShapeOf(step)).toMatchObject({
      width: -20,
      skin: 40,
      texture: 100,
    });
    expect(changedSettings(faceShapeOf(step))).toEqual({
      width: -20,
      skin: 40,
    });
    const softer = after(
      smooth,
      reshapeFace(
        smooth,
        { face: left, set: { texture: 70 }, by: { skin: -60 } },
        [],
      ),
    );
    expect(faceShapeOf(faceSteps(softer)[0])).toMatchObject({
      skin: 0,
      texture: 70,
    });
    expect(
      reshapeFace(softer, { face: left, set: { texture: 170 } }, []),
    ).not.toBeNull();
    expect(
      faceShapeOf(
        faceSteps(
          after(
            softer,
            reshapeFace(softer, { face: left, set: { texture: 170 } }, []),
          ),
        )[0],
      ).texture,
    ).toBe(100);
  });
});

/** The window's people: `at` across, each with their face. */
const personAt = (x: number, width = 0.3) => ({
  box: { x: x - width / 2, y: 0.1, width, height: 0.9 },
  face: 0,
  head: { x: x - 0.1, y: 0.4, width: 0.2, height: 0.2 },
});

const portsOf = (
  faces: number[][],
  people: ReturnType<typeof personAt>[] = [],
) => {
  const asked: AreaJob[] = [];
  return {
    asked,
    frame: { width: 1000, height: 800 },
    faces: async () => faces,
    people: async () => people,
    maskAsset: async (job: AreaJob) => {
      asked.push(job);
      return { assetId: 'who', bounds: { x: 0, y: 0, width: 1, height: 1 } };
    },
  };
};

describe('personOf', () => {
  const at = (x: number) => ({
    head: { x: x - 0.08, y: 0.42, width: 0.16, height: 0.16 },
    box: { x: x - 0.08, y: 0.42, width: 0.16, height: 0.16 },
  });

  it('is whose face it is, however far another reaches over', () => {
    // The one on the left stretches an arm across the one on the right.
    const people = [personAt(0.4, 0.8), personAt(0.7)];
    expect(personOf(people, at(0.7))).toBe(1);
    expect(personOf(people, at(0.4))).toBe(0);
  });

  it('is who is there where no face of theirs was found, and else no one', () => {
    const { head: _, ...turned } = personAt(0.7);
    const people = [personAt(0.3), { ...turned, face: null }];
    expect(personOf(people, at(0.7))).toBe(1);
    expect(personOf([personAt(0.3)], at(0.7))).toBeNull();
    expect(personOf([], at(0.7))).toBeNull();
  });
});

describe('faceFlow', () => {
  it('keeps who the face is of, with a soft edge, once they are moved', async () => {
    const ports = portsOf([LEFT, RIGHT], [personAt(0.3), personAt(0.7)]);
    const flow = await faceFlow(EMPTY, { face: 2, set: { width: -20 } }, ports);
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    expect(flow.assets).toEqual(['who']);
    const done = after(EMPTY, flow.make(EMPTY, []));
    const [step] = faceSteps(done);
    expect(step.values.person).toEqual({
      parts: [
        {
          op: 'add',
          shape: {
            kind: 'pixels',
            asset: 'who',
            bounds: { x: 0, y: 0, width: 1, height: 1 },
          },
        },
      ],
      feather: 0,
      invert: false,
    });
    // Drawn as the second of the people, their edge found in the photo.
    expect(ports.asked[0]).toMatchObject({
      parts: [{ shape: { kind: 'people', person: 1 } }],
      modify: [{ kind: 'edge' }],
    });
    // They are known now: not asked for again.
    const more = await faceFlow(done, { face: 2, by: { width: -5 } }, ports);
    if (isFlowProblem(more)) throw new Error(more.problem);
    expect(ports.asked).toHaveLength(1);
    const again = faceSteps(after(done, more.make(done, [])));
    expect(again).toHaveLength(1);
    expect(again[0].values).toMatchObject({
      width: -25,
      person: step.values.person,
    });
  });

  it('asks for no one where no one moves, or what is behind may', async () => {
    const ports = portsOf([LEFT], [personAt(0.3)]);
    for (const set of [{ skin: 40 }, { width: -20, background: false }]) {
      const flow = await faceFlow(EMPTY, { face: 1, set }, ports);
      if (isFlowProblem(flow)) throw new Error(flow.problem);
      expect(flow.assets).toEqual([]);
      const [step] = faceSteps(after(EMPTY, flow.make(EMPTY, [])));
      expect(faceShapeOf(step)).toMatchObject(set);
    }
    expect(ports.asked).toHaveLength(0);
  });

  it('reshapes the face all the same without the model of people', async () => {
    const flow = await faceFlow(
      EMPTY,
      { face: 1, set: { width: -20 } },
      {
        ...portsOf([LEFT]),
        people: async () => {
          throw new Error('offline');
        },
      },
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const [step] = faceSteps(after(EMPTY, flow.make(EMPTY, [])));
    expect(faceShapeOf(step).width).toBe(-20);
    expect(step.values.person ?? null).toBeNull();
  });

  it('reshapes the face asked for, from the faces the window finds', async () => {
    const flow = await faceFlow(
      EMPTY,
      { face: 2, set: { eyeSize: 20 } },
      portsOf([RIGHT, LEFT]),
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const done = after(EMPTY, flow.make(EMPTY, []));
    expect(faceSteps(done)[0].values.points).toEqual(RIGHT);
  });

  it('says how many faces there are when there is no such face', async () => {
    expect(
      await faceFlow(EMPTY, { face: 3, set: { width: -10 } }, portsOf([LEFT])),
    ).toEqual({ problem: 'no-face', count: 1 });
  });
});
