import { stableStringify } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  BOARD_TOOL,
  bakePlan,
  clippedBy,
  clippedLayers,
  clipTo,
  jobsOf,
  type PhotoDocument,
  releaseClip,
  settle,
  updateStepValues,
} from '../../src';
import { after as commit, EMPTY, layered } from '../fixtures';

/** Adds an element on a layer of its own; returns the photo, its step and layer. */
function add(
  photo: PhotoDocument,
  toolId: string,
  values: Record<string, unknown> = {},
) {
  const made = layered(photo, toolId, { values });
  const step = made.photo.steps.find((each) => each.id === made.id);
  if (!step?.groupId) throw new Error('no layer');
  return { photo: made.photo, stepId: step.id, layerId: step.groupId };
}

/** A photo with text over an image: the image is clipped by the text. */
function poster() {
  const text = add(EMPTY, 'layer:text', { text: 'SALE' });
  const image = add(text.photo, 'layer:shape', { fill: '#ff0000' });
  return { photo: image.photo, text, image };
}

describe('clipping masks', () => {
  it('clips a layer by another one, with a hard edge, in one edit', () => {
    const { photo, text, image } = poster();
    const edit = clipTo(photo, { ids: [image.layerId], by: text.stepId });
    expect(edit?.label).toBe('Create clipping mask');
    const after = commit(photo, edit);
    const own = after.steps.find(
      (step) => step.groupId === image.layerId && step.toolId === BOARD_TOOL,
    );
    expect(own?.values).toMatchObject({
      mask: 'layer',
      maskLayer: text.stepId,
      maskFeather: 0,
      maskInvert: false,
    });
    expect(clippedBy(after, image.layerId)).toBe(text.stepId);
    expect(clippedLayers(after, text.stepId)).toEqual([own?.id]);
  });

  it('makes an opacity mask by brightness, and switches between the two', () => {
    const { photo, text, image } = poster();
    const edit = clipTo(photo, {
      ids: [image.layerId],
      by: text.stepId,
      brightness: true,
    });
    expect(edit?.label).toBe('Make opacity mask');
    const masked = commit(photo, edit);
    const own = (doc: PhotoDocument) =>
      doc.steps.find(
        (step) => step.groupId === image.layerId && step.toolId === BOARD_TOOL,
      );
    expect(own(masked)?.values).toMatchObject({
      mask: 'layer',
      maskLuminance: true,
    });
    // The same again changes nothing; by shape again does.
    expect(
      clipTo(masked, {
        ids: [image.layerId],
        by: text.stepId,
        brightness: true,
      }),
    ).toBeNull();
    const shaped = commit(
      masked,
      clipTo(masked, { ids: [image.layerId], by: text.stepId }),
    );
    expect(own(shaped)?.values.maskLuminance).toBe(false);
    const released = commit(masked, releaseClip(masked, [image.layerId]));
    expect(own(released)?.values).toMatchObject({
      mask: 'none',
      maskLuminance: false,
    });
  });

  it('names a layer by its group id, whichever id it was given by', () => {
    const { photo, text, image } = poster();
    const ownStep = photo.steps.find(
      (step) => step.groupId === text.layerId && step.toolId === BOARD_TOOL,
    );
    const after = commit(
      photo,
      clipTo(photo, { ids: [image.stepId], by: ownStep?.id ?? '' }),
    );
    expect(clippedBy(after, image.stepId)).toBe(text.layerId);
  });

  it('carries what it clips by in the job, so the cache follows it', () => {
    const { photo, text, image } = poster();
    const after = commit(
      photo,
      clipTo(photo, { ids: [image.stepId], by: text.stepId }),
    );
    const job = jobsOf(after).find((each) => each.id === image.stepId);
    expect(Object.keys(job?.clips ?? {})).toEqual([text.stepId]);
    const [clip] = job?.clips?.[text.stepId] ?? [];
    expect(clip).toMatchObject({ id: text.stepId, enabled: true });
    expect(clip.board).toBeUndefined();

    // Changing the text changes the clipped step's job too.
    const step = after.steps.find((each) => each.id === text.stepId);
    const edited = updateStepValues(after, text.stepId, {
      ...step?.values,
      text: 'NEW',
    });
    if (!edited) throw new Error('nothing to do');
    const later = settle(after, edited);
    const before = jobsOf(after).find((each) => each.id === image.stepId);
    const now = jobsOf(later).find((each) => each.id === image.stepId);
    expect(stableStringify(now)).not.toBe(stableStringify(before));
  });

  it('hides what it clips by on request, and it still clips while hidden', () => {
    const { photo, text, image } = poster();
    const after = commit(
      photo,
      clipTo(photo, { ids: [image.layerId], by: text.layerId, hide: true }),
    );
    expect(after.groups[text.layerId]?.enabled).toBe(false);
    const own = after.steps.find(
      (step) => step.groupId === image.layerId && step.toolId === BOARD_TOOL,
    );
    const job = jobsOf(after).find((each) => each.id === own?.id);
    const clip = job?.clips?.[text.layerId] ?? [];
    // The whole layer, its own step first and on.
    expect(clip.map((each) => each.enabled)).toEqual([true, true]);
    expect(clip[0].board).toBe(text.layerId);
  });

  it('leaves out what can’t be clipped by it', () => {
    const { photo, text } = poster();
    // A layer by itself, and a thing by the layer it is on.
    expect(clipTo(photo, { ids: [text.layerId], by: text.layerId })).toBeNull();
    expect(clipTo(photo, { ids: [text.stepId], by: text.layerId })).toBeNull();
    expect(clipTo(photo, { ids: [text.stepId], by: 'missing' })).toBeNull();
  });

  it('ends clips that name each other', () => {
    const { photo, text, image } = poster();
    const one = commit(
      photo,
      clipTo(photo, { ids: [image.stepId], by: text.stepId }),
    );
    const both = commit(
      one,
      clipTo(one, { ids: [text.stepId], by: image.stepId }),
    );
    const jobs = jobsOf(both);
    const textJob = jobs.find((each) => each.id === text.stepId);
    // The text clips by the image, drawn without its own clip by the text.
    expect(textJob?.clips?.[image.stepId]?.[0].clips).toBeUndefined();
  });

  it('releases a clipped layer, or everything clipped by a layer', () => {
    const { photo, text, image } = poster();
    const clipped = commit(
      photo,
      clipTo(photo, { ids: [image.stepId, image.layerId], by: text.stepId }),
    );
    expect(clippedLayers(clipped, text.stepId)).toHaveLength(2);
    const released = commit(clipped, releaseClip(clipped, [text.stepId]));
    expect(clippedLayers(released, text.stepId)).toEqual([]);
    expect(
      released.steps.find((step) => step.id === image.stepId)?.values.mask,
    ).toBe('none');
    expect(releaseClip(released, [image.stepId])).toBeNull();
  });

  it('keeps the clip when the clipped layer is rasterized', () => {
    const { photo, text, image } = poster();
    const clipped = commit(
      photo,
      clipTo(photo, { ids: [image.stepId], by: text.stepId }),
    );
    const plan = bakePlan(clipped, { kind: 'rasterize', id: image.layerId });
    expect(plan?.draw[0].clips?.[text.stepId]).toBeDefined();
  });
});
