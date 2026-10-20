import { describe, expect, it } from 'vitest';

import { BOARD_TOOL, groupSteps, jobsOf, replaceSky } from '../src';
import { after, EMPTY, layered } from './fixtures';

describe('sky replacement', () => {
  const photo = layered(EMPTY, 'layer:levels').photo;

  it('puts the sky in a group that passes through, masked to the sky, the rest lit by it', () => {
    const edit = replaceSky(photo, {
      sky: 'clouds.jpg',
      shift: 2,
      fade: 3,
      temperature: 20,
      lighting: 60,
    });
    if (!edit) throw new Error('no edit');
    const done = after(photo, edit);
    const { groupId, skyId } = edit.result;
    expect(done.groups[groupId]).toMatchObject({
      name: 'Sky replacement',
      passThrough: true,
    });
    expect(done.groups[skyId]).toMatchObject({ name: 'Sky', parent: groupId });
    const sky = groupSteps(done, skyId);
    expect(sky.map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      'layer:image',
      'layer:adjust',
    ]);
    // Its edge is as soft as `fade` says, no softer.
    expect(sky[0].values).toMatchObject({
      mask: 'area',
      maskFeather: 0,
      maskSelection: {
        parts: [{ op: 'add', shape: { kind: 'sky' } }],
        feather: 3,
        modify: [{ kind: 'expand', amount: 2 }],
      },
    });
    expect(sky[1].values).toMatchObject({
      photos: ['clouds.jpg'],
      fit: 'cover',
    });
    expect(sky[2].values).toMatchObject({ temperature: 20, brightness: 0 });
    const lit = done.steps.find((step) => step.toolId === 'layer:match');
    expect(lit?.groupId).toBe(groupId);
    expect(lit?.values).toMatchObject({
      photos: ['clouds.jpg'],
      color: 60,
      mask: 'layer',
      maskLayer: skyId,
      maskInvert: true,
    });
    // On top, over what the photo had.
    expect(done.steps[0].toolId).toBe('layer:levels');
    // The worker draws the sky layer inside the group, its mask with it.
    const jobs = jobsOf(done);
    expect(jobs.some((job) => job.board === groupId)).toBe(true);
  });

  it('leaves out the parts that do nothing, and needs a sky', () => {
    const plain = replaceSky(photo, { sky: 'clouds.jpg', lighting: 0 });
    const done = after(photo, plain);
    expect(done.steps.map((step) => step.toolId)).toEqual([
      'layer:levels',
      BOARD_TOOL,
      BOARD_TOOL,
      'layer:image',
    ]);
    expect(
      (done.steps[2].values.maskSelection as { modify?: unknown }).modify,
    ).toBeUndefined();
    expect(replaceSky(photo, { sky: '' })).toBeNull();
  });
});
