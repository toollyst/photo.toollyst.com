import { describe, expect, it } from 'vitest';

import {
  changedSettings,
  FACE_TOOL,
  faceFlow,
  faceShapeOf,
  isFlowProblem,
  orderFaces,
  type PhotoDocument,
  reshapeFace,
} from '../src';
import { add, after, EMPTY, faceAt, tools } from './fixtures';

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

describe('faceFlow', () => {
  it('reshapes the face asked for, from the faces the window finds', async () => {
    const flow = await faceFlow(
      EMPTY,
      { face: 2, set: { eyeSize: 20 } },
      {
        faces: async () => [RIGHT, LEFT],
      },
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const done = after(EMPTY, flow.make(EMPTY, []));
    expect(faceSteps(done)[0].values.points).toEqual(RIGHT);
  });

  it('says how many faces there are when there is no such face', async () => {
    expect(
      await faceFlow(
        EMPTY,
        { face: 3, set: { width: -10 } },
        {
          faces: async () => [LEFT],
        },
      ),
    ).toEqual({ problem: 'no-face', count: 1 });
  });
});
