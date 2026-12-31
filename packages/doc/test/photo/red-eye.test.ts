import { faceParts, type Size } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  type EyePlace,
  type EyesMarked,
  type EyesOf,
  eyesOf,
  isFlowProblem,
  type PhotoDocument,
  type Prepared,
  RED_EYE_TOOL,
  type RedEyePorts,
  redEyeFlow,
  unmarkEye,
} from '../../src';
import { add, after, EMPTY, faceAt, levelsAt, tools } from '../fixtures';
import { type LitPupil, litPupils } from './pupils';

const FRAME: Size = { width: 1600, height: 1200 };

const portsOf = (
  pupils: readonly LitPupil[],
  faces: number[][] = [],
): RedEyePorts & { afters: (string | null)[] } => {
  const afters: (string | null)[] = [];
  return {
    afters,
    frame: FRAME,
    faces: async () => faces,
    // A photo is there: its levels are more than one.
    openedLevels: async () => levelsAt({ 90: 1, 91: 1 }),
    around: async (places, step) => {
      afters.push(step);
      return places.map(({ x, y, share }) =>
        litPupils(pupils, FRAME, {
          x: x * FRAME.width,
          y: y * FRAME.height,
          side: share * FRAME.height,
        }),
      );
    },
  } as RedEyePorts & { afters: (string | null)[] };
};

const EYES: LitPupil[] = [
  { x: 600, y: 500, r: 9 },
  { x: 720, y: 505, r: 9 },
];
const at = ({ x, y }: { x: number; y: number }): EyePlace => ({
  x: x / FRAME.width,
  y: y / FRAME.height,
});

const ready = async (
  photo: PhotoDocument,
  options: { kind?: EyesOf; at: EyePlace[] | 'faces' },
  ports: RedEyePorts,
) => redEyeFlow(photo, { kind: 'red', ...options }, ports);

const done = async (
  photo: PhotoDocument,
  options: { kind?: EyesOf; at: EyePlace[] | 'faces' },
  ports: RedEyePorts,
) => {
  const flow = await ready(photo, options, ports);
  if (isFlowProblem(flow)) throw new Error(flow.problem);
  const edit = (flow as Prepared<EyesMarked>).make(photo, []);
  return { photo: after(photo, edit), edit };
};

const marks = (photo: PhotoDocument) =>
  photo.steps
    .filter(({ toolId }) => toolId === RED_EYE_TOOL)
    .map((step) =>
      eyesOf(step).map(({ points: [x, y], size }) => [
        Math.round(x * FRAME.width),
        Math.round(y * FRAME.height),
        size,
      ]),
    );

describe('redEyeFlow', () => {
  it('marks the pupil beside a press, the next on the same layer, under what is laid on the photo', async () => {
    const text = add(EMPTY, 'layer:text');
    const ports = portsOf(EYES);
    const first = await done(text, { at: [at({ x: 606, y: 496 })] }, ports);
    expect(tools(first.photo)[0]).toBe(RED_EYE_TOOL);
    expect(first.photo.selection).toEqual(text.selection);
    const second = await done(first.photo, { at: [at(EYES[1])] }, ports);
    const [layer, ...more] = marks(second.photo);
    expect(more).toEqual([]);
    expect(layer.map(([x, y]) => [x, y])).toEqual([
      [600, 500],
      [720, 505],
    ]);
    expect(second.edit?.result.eyes).toEqual([1]);
    // Both are told in the picture under the layer, not in what it made.
    expect(ports.afters).toEqual([null, null]);
  });

  it('marks nothing where there is no red, nor an eye twice', async () => {
    const ports = portsOf(EYES);
    const { photo } = await done(EMPTY, { at: [at(EYES[0])] }, ports);
    expect(await ready(EMPTY, { at: [at({ x: 200, y: 200 })] }, ports)).toEqual(
      { problem: 'no-red' },
    );
    expect(await ready(photo, { at: [at(EYES[0])] }, ports)).toEqual({
      problem: 'already',
    });
  });

  it('takes nothing large and red for a pupil, wherever on it is pressed', async () => {
    const ports = portsOf([{ x: 1400, y: 1100, r: 190 }]);
    for (const [x, y] of [
      [1400, 1100],
      [1290, 1010],
      [1230, 1100],
      [1400, 930],
      [1590, 1190],
    ]) {
      expect(await ready(EMPTY, { at: [at({ x, y })] }, ports)).toEqual({
        problem: 'no-red',
      });
    }
  });

  it('finds them in the eyes of every face, not the red beside them', async () => {
    const face = faceAt(0.4, 0.45, 0.25);
    const parts = faceParts(face, FRAME.width, FRAME.height);
    if (!parts) throw new Error('no parts');
    const middles = parts.eyes.map((line) => ({
      x: line.reduce((sum, { x }) => sum + x, 0) / line.length,
      y: line.reduce((sum, { y }) => sum + y, 0) / line.length,
      wide:
        Math.max(...line.map(({ x }) => x)) -
        Math.min(...line.map(({ x }) => x)),
    }));
    const lit = middles.map(({ x, y, wide }) => ({ x, y, r: wide * 0.12 }));
    const [first] = middles;
    // A bead on the brow, as red as they are.
    const bead = { x: first.x, y: first.y - first.wide * 0.9, r: 6 };
    const { photo } = await done(
      EMPTY,
      { at: 'faces' },
      portsOf([...lit, bead], [face]),
    );
    expect(marks(photo)[0].map(([x, y]) => [x, y])).toEqual(
      lit.map(({ x, y }) => [Math.round(x), Math.round(y)]),
    );
    expect(
      await ready(EMPTY, { at: 'faces' }, portsOf([bead], [face])),
    ).toEqual({ problem: 'no-red' });
    expect(await ready(EMPTY, { at: 'faces' }, portsOf(lit))).toEqual({
      problem: 'no-face',
      count: 0,
    });
  });

  it('keeps a pet’s eyes on a layer of their own', async () => {
    const shine = [130, 235, 160] as const;
    const ports = portsOf([EYES[0], { x: 1000, y: 700, r: 14, color: shine }]);
    const { photo } = await done(EMPTY, { at: [at(EYES[0])] }, ports);
    const both = await done(
      photo,
      { kind: 'pet', at: [at({ x: 1000, y: 700 })] },
      ports,
    );
    expect(marks(both.photo).map((each) => each.length)).toEqual([1, 1]);
  });

  it('takes one mark off, and the layer with the last', async () => {
    const ports = portsOf(EYES);
    const { photo, edit } = await done(EMPTY, { at: EYES.map(at) }, ports);
    const id = edit?.result.stepId ?? '';
    const one = after(photo, unmarkEye(photo, id, 0));
    expect(marks(one)[0].map(([x]) => x)).toEqual([720]);
    expect(after(one, unmarkEye(one, id, 0)).steps).toEqual([]);
    expect(unmarkEye(photo, id, 5)).toBeNull();
  });
});
