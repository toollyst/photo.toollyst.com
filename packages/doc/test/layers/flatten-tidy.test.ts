import { describe, expect, it } from 'vitest';

import {
  type BakedEffect,
  type BakePlan,
  effectLayersFlow,
  flattened,
  flattenFlow,
  groupSteps,
  isFlowProblem,
  type PhotoDocument,
  settle,
  tidyLayers,
  untidy,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

/** A shape on a layer of its own, the layer's values as given. */
function shapeOn(
  photo: PhotoDocument,
  name: string,
  values: Record<string, unknown> = {},
) {
  const made = layered(photo, 'layer:shape', { name });
  const layer = made.photo.steps.find(({ id }) => id === made.id)?.groupId;
  if (!layer) throw new Error('it has no layer');
  return {
    layer,
    step: made.id,
    photo: {
      ...made.photo,
      steps: made.photo.steps.map((step) =>
        step.groupId === layer && step.id !== made.id
          ? { ...step, values: { ...step.values, ...values } }
          : step,
      ),
    },
  };
}
const baked = (plan: BakePlan, assetId = 'pixels') => ({
  assetId,
  placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
  plan,
});
const ownOf = (photo: PhotoDocument, id: string) => groupSteps(photo, id)[0];
const named = (photo: PhotoDocument) =>
  Object.values(photo.groups).map(({ name }) => name);

describe('effects and masks made pixels', () => {
  it('bakes each layer alone, whole, and takes what was baked off it', async () => {
    const { photo, layer } = shapeOn(EMPTY, 'Box', {
      styleShadow: true,
      opacity: 50,
      mask: 'linear',
    });
    const plans: BakePlan[] = [];
    const ports = {
      bake: async (plan: BakePlan) => {
        plans.push(plan);
        return baked(plan);
      },
    };
    expect(flattened(photo, 'effects')).toEqual([layer]);
    const flow = await flattenFlow(photo, 'effects', ports);
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const flat = after(photo, flow.make(photo, []));
    const { values } = ownOf(flat, layer);
    expect(values).toMatchObject({ opacity: 50 });
    expect(values.styleShadow).toBeUndefined();
    expect(values.mask ?? 'none').toBe('none');
    expect(groupSteps(flat, layer).map(({ toolId }) => toolId)).toEqual([
      'layer:board',
      'layer:bitmap',
    ]);
    // Its shadow multiplies what is under it, which is all of the photo.
    expect(plans[0]).toMatchObject({ clear: true, over: [] });

    const masks = await flattenFlow(photo, 'masks', ports);
    if (isFlowProblem(masks)) throw new Error(masks.problem);
    const bare = after(photo, masks.make(photo, []));
    expect(ownOf(bare, layer).values).toMatchObject({ styleShadow: true });
    expect(ownOf(bare, layer).values.mask ?? 'none').toBe('none');
  });

  it('leaves out what is locked, hidden, hidden effects, and one that cuts through', () => {
    const one = shapeOn(EMPTY, 'A', { styleShadow: true });
    const two = shapeOn(one.photo, 'B', {
      styleShadow: true,
      styleHidden: true,
    });
    const three = shapeOn(two.photo, 'C', {
      styleShadow: true,
      styleKnockout: 'deep',
    });
    const all = three.photo;
    expect(flattened(all, 'effects')).toEqual([one.layer]);
    const change = (more: object): PhotoDocument => ({
      ...all,
      groups: {
        ...all.groups,
        [one.layer]: { ...all.groups[one.layer], ...more },
      },
    });
    expect(flattened(change({ enabled: false }), 'effects')).toEqual([]);
    expect(flattened(change({ locked: true }), 'effects')).toEqual([]);
  });

  it('puts each effect on a layer, those on it with it on one apart from the rest', async () => {
    const { photo, layer } = shapeOn(EMPTY, 'Box', {
      styleShadow: true,
      opacity: 50,
    });
    const piece = (
      part: Omit<BakedEffect, 'baked'>,
      plan: BakePlan,
    ): BakedEffect => ({ ...part, baked: baked(plan, part.effect) });
    const flow = await effectLayersFlow(photo, layer, {
      effects: async (plan) => [
        piece(
          {
            effect: 'styleShadow',
            place: 'under',
            opacity: 60,
            blend: 'multiply',
          },
          plan,
        ),
        piece(
          {
            effect: 'styleOverlay',
            place: 'on',
            opacity: 80,
            blend: 'source-over',
            inside: true,
          },
          plan,
        ),
        piece(
          {
            effect: 'styleBevel',
            part: 'light',
            place: 'over',
            opacity: 75,
            blend: 'screen',
          },
          plan,
        ),
      ],
    });
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const made = flow.make(photo, []);
    if (!made) throw new Error('nothing to do');
    const next = settle(photo, made);
    const [shadow, overlay, light] = made.result;
    const all = next.groups[shadow].parent ?? '';
    const one = next.groups[overlay].parent ?? '';
    expect(next.groups[all]).toMatchObject({ name: 'Box', passThrough: true });
    expect(ownOf(next, all).values).toMatchObject({ opacity: 50 });
    expect(next.groups[one]).toMatchObject({ parent: all });
    expect(next.groups[one].passThrough).toBeUndefined();
    expect(next.groups[layer].parent).toBe(one);
    expect(next.groups[light].parent).toBe(all);
    expect(ownOf(next, layer).values.styleShadow).toBeUndefined();
    expect(ownOf(next, overlay).values).toMatchObject({
      opacity: 80,
      styleInside: true,
    });
    // From the lowest: the shadow, what was on it, the overlay, the light.
    const order = [shadow, layer, overlay, light].map((id) =>
      next.steps.findIndex(({ groupId }) => groupId === id),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});

describe('layers that do nothing taken away', () => {
  it('takes the empty ones, and the hidden ones, keeping what others need', () => {
    const box = shapeOn(EMPTY, 'Box');
    const text = layered(box.photo, 'layer:text', {
      name: 'Nothing',
      values: { text: '  ' },
    });
    const empty = text.photo;
    expect(untidy(empty, 'empty').ids).toHaveLength(1);
    const less = after(empty, tidyLayers(empty, 'empty'));
    expect(named(less)).toEqual(['Box']);
    expect(tidyLayers(less, 'empty')).toBeNull();

    const hidden: PhotoDocument = {
      ...empty,
      groups: {
        ...empty.groups,
        [box.layer]: { ...empty.groups[box.layer], enabled: false },
      },
    };
    expect(untidy(hidden, 'hidden')).toEqual({ ids: [box.layer], kept: [] });
    // One another is clipped by stays, and so does a locked one.
    const used: PhotoDocument = {
      ...hidden,
      steps: hidden.steps.map((step) =>
        step.id === text.id
          ? {
              ...step,
              values: { ...step.values, mask: 'layer', maskLayer: box.layer },
            }
          : step,
      ),
    };
    expect(untidy(used, 'hidden')).toEqual({
      ids: [],
      kept: [{ id: box.layer, why: 'used' }],
    });
    const locked: PhotoDocument = {
      ...hidden,
      groups: {
        ...hidden.groups,
        [box.layer]: { ...hidden.groups[box.layer], locked: true },
      },
    };
    expect(untidy(locked, 'hidden').kept).toEqual([
      { id: box.layer, why: 'locked' },
    ]);
  });
});
