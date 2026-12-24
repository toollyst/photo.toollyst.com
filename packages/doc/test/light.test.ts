import { describe, expect, it } from 'vitest';

import {
  type Bake,
  BITMAP_TOOL,
  bakeLayers,
  bakePlan,
  bringsLightIn,
  copySteps,
  type PhotoDocument,
  removeStep,
  STACK_TOOL,
} from '../src';
import { after, EMPTY, layered } from './fixtures';

/* Which documents are an HDR photo's: a merge that keeps the light, and the pixels made of one. */

const LIGHT = { mode: 'light', photos: ['a', 'b'] };

const baked = (photo: PhotoDocument, bake: Bake) => {
  const plan = bakePlan(photo, bake);
  if (!plan) throw new Error('nothing to bake');
  const edit = bakeLayers(photo, bake, {
    assetId: 'pixels',
    placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
    plan,
  } as Parameters<typeof bakeLayers>[2]);
  return after(photo, edit);
};
const pixelsOf = (photo: PhotoDocument) =>
  photo.steps.find((step) => step.toolId === BITMAP_TOOL);

describe('a document with light past white', () => {
  it('has a merge that keeps it, with shots, that shows', () => {
    const one = layered(EMPTY, 'layer:stack', { values: LIGHT });
    expect(bringsLightIn(one.photo)).toBe(true);
    const hidden = {
      ...one.photo,
      steps: one.photo.steps.map((step) => ({ ...step, enabled: false })),
    };
    expect(bringsLightIn(hidden)).toBe(false);
    for (const values of [
      { ...LIGHT, mode: 'mean' },
      { ...LIGHT, photos: [] },
    ]) {
      const other = layered(EMPTY, 'layer:stack', { values });
      expect(bringsLightIn(other.photo)).toBe(false);
    }
    // Brightened past white by hand: not light it brought in.
    const lit = layered(EMPTY, 'layer:adjust', { values: { exposure: 100 } });
    expect(bringsLightIn(lit.photo)).toBe(false);
  });

  it('keeps it in the pixels made of it, and in a copy of them', () => {
    const one = layered(EMPTY, 'layer:stack', { values: LIGHT });
    const stamped = baked(one.photo, { kind: 'stamp' });
    expect(pixelsOf(stamped)?.values.hdr).toBe(true);
    const without = (photo: PhotoDocument, toolId: string) =>
      after(
        photo,
        removeStep(
          photo,
          photo.steps.findIndex((step) => step.toolId === toolId),
        ),
      );
    // The merge gone, its light is in the pixels.
    const flat = without(stamped, STACK_TOOL);
    expect(bringsLightIn(flat)).toBe(true);
    const copied = copySteps(flat, 'copy');
    expect(bringsLightIn({ ...copied, groups: copied.groups ?? {} })).toBe(
      true,
    );
    // Without them it is what it was before.
    expect(bringsLightIn(without(flat, BITMAP_TOOL))).toBe(false);
  });

  it('pixels made of an ordinary photo hold none, also once light is merged in', () => {
    const one = layered(EMPTY, 'layer:fill', { values: { color: '#ffffff' } });
    const plain = baked(one.photo, { kind: 'stamp' });
    expect(pixelsOf(plain)?.values.hdr).not.toBe(true);
    const lit = layered(plain, 'layer:stack', { values: LIGHT }).photo;
    expect(pixelsOf(lit)?.values.hdr).not.toBe(true);
  });
});
