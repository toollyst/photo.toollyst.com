import type { Stroke } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  type BakePlan,
  type HistoryState,
  historyBrushFlow,
  isFlowProblem,
  NotKept,
  type PhotoDocument,
  type PhotoPorts,
  removeStep,
  settleOn,
  toggleLock,
} from '../../src';
import { add, after, EMPTY, layered } from '../fixtures';

const SOURCE = { width: 200, height: 100 };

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

const painted = async (
  photo: PhotoDocument,
  from: HistoryState,
  strokes: Stroke[],
  ports: Pick<PhotoPorts, 'bake'>,
) => {
  const flow = await historyBrushFlow(
    photo,
    { from, source: SOURCE, strokes },
    ports,
  );
  if (isFlowProblem(flow)) throw new Error(flow.problem);
  const edit = flow.make(photo, []);
  if (!edit) throw new Error('nothing painted');
  return { flow, edit, photo: settleOn(photo, edit, SOURCE), ...edit.result };
};

describe('history brush', () => {
  it('paints back the photo as opened, on the canvas as it is now', async () => {
    const { photo } = layered(cropped, 'layer:shape', {
      values: { fill: '#ff0000' },
    });
    const { ports, plans } = baking();
    const { flow, edit, stepId, smoothed } = await painted(
      photo,
      null,
      [STROKE],
      ports,
    );
    // Only the crop: no layers in the state painted from.
    expect(plans[0].under.map((job) => job.layers[0]?.kind)).toEqual(['crop']);
    expect(plans[0].clear).toBe(false);
    // Models drew nothing anew for it.
    expect(plans[0].kept?.steps).toEqual([photo.steps[0]]);
    expect(smoothed).toBe(false);
    expect(edit.label).toBe('History brush');
    const step = edit.steps.find((each) => each.id === stepId);
    expect(step?.toolId).toBe('layer:bitmap');
    expect(step?.values).toMatchObject({
      asset: 'state-1',
      mask: 'brush',
      maskStrokes: [STROKE],
      // As soft as its strokes are, and no more: none of it left where they
      // cover, nothing of it beside them.
      maskFeather: 0,
    });
    // On top of the layers.
    const layers = edit.steps.filter((each) => each.toolId !== 'layer:board');
    expect(layers.at(-1)?.id).toBe(stepId);
    expect(flow.assets).toEqual(['state-1']);
  });

  it('goes on on the same layer while it is the same picture, drawn once', async () => {
    const { photo } = layered(cropped, 'layer:shape');
    const { ports, plans } = baking();
    const first = await painted(photo, null, [STROKE], ports);
    const erasing = { ...STROKE, erase: true };
    const second = await painted(first.photo, null, [erasing], ports);
    expect(plans).toHaveLength(1);
    expect(second.stepId).toBe(first.stepId);
    // Not its assets to let go of: the layer's.
    expect(second.flow.assets).toEqual([]);
    expect(second.photo.steps).toHaveLength(first.photo.steps.length);
    expect(
      second.photo.steps.find(({ id }) => id === second.stepId)?.values
        .maskStrokes,
    ).toEqual([STROKE, erasing]);
    // Another moment, another crop, a layer over it, or one that is locked:
    // a layer of its own.
    const others: [PhotoDocument, HistoryState][] = [
      [first.photo, photo],
      [after(first.photo, removeStep(first.photo, 0)), null],
      [add(first.photo, 'layer:shape'), null],
      [
        after(first.photo, toggleLock(first.photo, { stepId: first.stepId })),
        null,
      ],
    ];
    for (const [now, from] of others) {
      const next = await painted(now, from, [STROKE], ports);
      expect(next.stepId).not.toBe(first.stepId);
    }
    expect(plans).toHaveLength(1 + others.length);
  });

  it('has nothing to paint without strokes, or to erase before any', async () => {
    const { ports } = baking();
    expect(
      await historyBrushFlow(
        EMPTY,
        { from: null, source: SOURCE, strokes: [] },
        ports,
      ),
    ).toEqual({ problem: 'nothing' });
    const flow = await historyBrushFlow(
      EMPTY,
      { from: null, source: SOURCE, strokes: [{ ...STROKE, erase: true }] },
      ports,
    );
    expect(isFlowProblem(flow) || flow.make(EMPTY, [])).toBeNull();
  });

  it('says why a moment can’t be painted back, and what was drawn without its model', async () => {
    const bent = after(EMPTY, {
      label: '',
      selection: EMPTY.selection,
      result: undefined,
      steps: [
        {
          id: 'lens',
          toolId: 'layer:lens-correction',
          values: { distortion: 40 },
          enabled: true,
          photoSide: true,
        },
      ],
    });
    const { ports } = baking();
    const flowOf = (
      photo: PhotoDocument,
      from: HistoryState,
      bake: PhotoPorts['bake'],
    ) =>
      historyBrushFlow(
        photo,
        { from, source: SOURCE, strokes: [STROKE] },
        { bake },
      );
    expect(await flowOf(bent, add(EMPTY, 'layer:shape'), ports.bake)).toEqual({
      problem: 'no-state',
      why: 'moved',
    });
    expect(
      await flowOf(EMPTY, null, async () => {
        throw new NotKept();
      }),
    ).toEqual({ problem: 'no-state', why: 'unkept' });
    const smooth = await painted(EMPTY, null, [STROKE], {
      bake: async (plan) => {
        const baked = await ports.bake(plan);
        return { ...baked, smoothed: true };
      },
    });
    expect(smooth.smoothed).toBe(true);
  });
});
