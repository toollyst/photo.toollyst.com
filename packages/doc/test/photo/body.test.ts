import { describe, expect, it } from 'vitest';

import {
  BODY_TOOL,
  bodyFlow,
  bodyShapeOf,
  changedBody,
  headOf,
  isFlowProblem,
  orderBodies,
  type PhotoDocument,
  reshapeBody,
} from '../../src';
import { add, after, bodyAt, EMPTY, tools } from '../fixtures';

const LEFT = bodyAt(0.3, 0.05, 0.8);
const RIGHT = bodyAt(0.7, 0.1, 0.7);

const bodySteps = (photo: PhotoDocument) =>
  photo.steps.filter((step) => step.toolId === BODY_TOOL);

describe('reshapeBody', () => {
  const [left, right] = orderBodies([RIGHT, LEFT]);

  it('numbers bodies left to right', () => {
    expect(left.points).toBe(LEFT);
    expect(right.points).toBe(RIGHT);
    expect(left.box.height).toBeCloseTo(0.72, 3);
  });

  it('adds a body layer under every other layer, with the body and its settings', () => {
    const text = add(EMPTY, 'layer:text');
    const photo = add(text, 'layer:crop');
    const done = after(
      photo,
      reshapeBody(photo, { body: left, set: { waist: -25, legs: 20 } }, []),
    );
    expect(tools(done)).toEqual([
      'layer:crop',
      BODY_TOOL,
      'layer:board',
      'layer:text',
    ]);
    const [step] = bodySteps(done);
    expect(step.values.points).toEqual(LEFT);
    expect(changedBody(bodyShapeOf(step))).toEqual({ waist: -25, legs: 20 });
  });

  it('changes the body’s own layer again, `by` adding to it, within range', () => {
    const once = after(
      EMPTY,
      reshapeBody(EMPTY, { body: right, set: { hips: -20 } }, []),
    );
    const twice = after(
      once,
      reshapeBody(once, { body: right, by: { hips: -90 } }, []),
    );
    expect(bodySteps(twice)).toHaveLength(1);
    expect(bodyShapeOf(bodySteps(twice)[0]).hips).toBe(-100);
    // The other body gets a layer of its own.
    const both = after(
      twice,
      reshapeBody(twice, { body: left, set: { arms: -10 } }, []),
    );
    expect(bodySteps(both)).toHaveLength(2);
    // Nothing to change: nothing done.
    expect(
      reshapeBody(both, { body: left, set: { arms: -10 } }, []),
    ).toBeNull();
  });
});

const NO_ONE = {
  frame: { width: 1000, height: 800 },
  people: async () => [],
  maskAsset: async () => null,
};

describe('bodyFlow', () => {
  it('keeps who the body is of once they get narrower, not for longer legs alone', async () => {
    const [left] = orderBodies([RIGHT, LEFT]);
    const head = headOf(left);
    const ports = {
      ...NO_ONE,
      bodies: async () => [LEFT, RIGHT],
      people: async () => [{ box: left.box, face: 0, head }],
      maskAsset: async () => ({ assetId: 'who' }),
    };
    const kept = async (set: Record<string, number>) => {
      const flow = await bodyFlow(EMPTY, { body: 1, set }, ports);
      if (isFlowProblem(flow)) throw new Error(flow.problem);
      return flow.assets;
    };
    expect(await kept({ waist: -20 })).toEqual(['who']);
    expect(await kept({ legs: 20 })).toEqual([]);
  });

  it('reshapes the body asked for, from the bodies the window finds', async () => {
    const flow = await bodyFlow(
      EMPTY,
      { body: 2, set: { shoulders: 15 } },
      { ...NO_ONE, bodies: async () => [RIGHT, LEFT] },
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const done = after(EMPTY, flow.make(EMPTY, []));
    expect(bodySteps(done)[0].values.points).toEqual(RIGHT);
  });

  it('says how many bodies there are when there is no such body', async () => {
    expect(
      await bodyFlow(
        EMPTY,
        { body: 2, set: { waist: -10 } },
        { ...NO_ONE, bodies: async () => [LEFT] },
      ),
    ).toEqual({ problem: 'no-body', count: 1 });
  });
});
