import type { Stroke } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  type BakePlan,
  historyBrushFlow,
  isFlowProblem,
  type PhotoDocument,
  statePicture,
} from '../../src';
import { add, EMPTY, layered, tools } from '../fixtures';

const STROKE: Stroke = {
  erase: false,
  size: 0.1,
  points: [0.2, 0.5, 0.8, 0.5],
};

/** A window that bakes any plan into one asset, writing the plan down. */
function baking() {
  const plans: BakePlan[] = [];
  return {
    plans,
    ports: {
      bake: async (plan: BakePlan) => {
        plans.push(plan);
        return {
          assetId: 'state-1',
          placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
          plan,
        };
      },
    },
  };
}

const cropped = add(EMPTY, 'layer:crop', {
  values: { area: { x: 0, y: 0, width: 0.5, height: 1 }, aspect: 'free' },
});

describe('history brush', () => {
  it('paints back the photo as opened, on the canvas as it is now', async () => {
    const { photo } = layered(cropped, 'layer:shape', {
      values: { fill: '#ff0000' },
    });
    const { ports, plans } = baking();
    const flow = await historyBrushFlow(
      photo,
      { from: null, strokes: [STROKE] },
      ports,
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    // Only the crop: no layers in the state painted from.
    expect(plans[0].under.map((job) => job.layers[0]?.kind)).toEqual(['crop']);
    expect(plans[0].clear).toBe(false);
    const edit = flow.make(photo, []);
    expect(edit?.label).toBe('History Brush');
    const step = edit?.steps.find((each) => each.id === edit.result);
    expect(step?.toolId).toBe('layer:bitmap');
    expect(step?.values).toMatchObject({
      asset: 'state-1',
      mask: 'brush',
      maskStrokes: [STROKE],
    });
    // On top of the layers.
    const layers = (edit?.steps ?? []).filter(
      (each) => each.toolId !== 'layer:board',
    );
    expect(layers.at(-1)?.id).toBe(edit?.result);
    expect(flow.assets).toEqual(['state-1']);
  });

  it('paints from a snapshot: its layers on today’s canvas', () => {
    const { photo: then } = layered(EMPTY, 'layer:shape', {
      values: { fill: '#00ff00' },
    });
    const now: PhotoDocument = { ...then, steps: [...cropped.steps] };
    const state = statePicture(now, then);
    expect(tools(state)).toEqual(
      tools({ ...then, steps: [...cropped.steps, ...then.steps] }),
    );
    expect(state.groups).toBe(then.groups);
  });

  it('has nothing to paint without strokes', async () => {
    expect(
      await historyBrushFlow(
        EMPTY,
        { from: null, strokes: [] },
        baking().ports,
      ),
    ).toEqual({ problem: 'nothing' });
  });
});
