import { describe, expect, it } from 'vitest';

import { BOARD_TOOL, groupSteps, jobsOf, replaceSky } from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 3000, height: 2000 };

describe('sky replacement', () => {
  const photo = layered(EMPTY, 'layer:levels').photo;

  it('puts the sky in a group that passes through, all its parts cut by one sky mask', () => {
    const edit = replaceSky(
      photo,
      {
        sky: 'clouds.jpg',
        shift: 2,
        fade: 3,
        temperature: 20,
        color: 60,
        lighting: 40,
        mode: 'screen',
        edge: 80,
      },
      FRAME,
    );
    if (!edit) throw new Error('no edit');
    const done = after(photo, edit);
    const { groupId, skyId, maskId } = edit.result;
    expect(done.groups[groupId]).toMatchObject({
      name: 'Sky replacement',
      passThrough: true,
    });
    // The mask: a hidden layer the sky model draws, its edge found again
    // from the photo, moved, and softer by what `fade` says.
    expect(done.groups[maskId]).toMatchObject({
      name: 'Sky mask',
      parent: groupId,
      enabled: false,
    });
    expect(groupSteps(done, maskId)[0].values).toMatchObject({
      mask: 'area',
      maskFeather: 0,
      maskSelection: {
        parts: [{ op: 'add', shape: { kind: 'sky' } }],
        feather: 3,
        modify: [{ kind: 'edge', move: 2, radius: 0.9375, soft: true }],
      },
    });
    const byMask = { mask: 'layer', maskLayer: maskId, maskFeather: 0 };
    const rest = { ...byMask, maskInvert: true };
    // Under the sky, the rest's edge loses the old sky's color.
    const clean = done.steps.find(
      (step) => step.toolId === 'layer:decontaminate',
    );
    expect(clean?.groupId).toBe(groupId);
    expect(clean?.values).toMatchObject({ ...rest, amount: 80 });
    expect(done.groups[skyId]).toMatchObject({ name: 'Sky', parent: groupId });
    const sky = groupSteps(done, skyId);
    expect(sky.map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      'layer:image',
      'layer:adjust',
    ]);
    expect(sky[0].values).toMatchObject(byMask);
    expect(sky[0].values.maskInvert).not.toBe(true);
    expect(sky[1].values).toMatchObject({
      photos: ['clouds.jpg'],
      fit: 'cover',
    });
    expect(sky[2].values).toMatchObject({ temperature: 20, brightness: 0 });
    // The rest takes the sky's color …
    const matched = done.steps.find((step) => step.toolId === 'layer:match');
    expect(matched?.groupId).toBe(groupId);
    expect(matched?.values).toMatchObject({
      ...rest,
      photos: ['clouds.jpg'],
      color: 60,
    });
    // … and its light: the sky blurred over the rest, in the mode asked.
    const lit = Object.values(done.groups).find(
      (group) => group.name === 'Foreground lighting',
    );
    if (!lit) throw new Error('no lighting');
    expect(lit.parent).toBe(groupId);
    const light = groupSteps(done, lit.id);
    expect(light.map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      'layer:image',
      'layer:blur',
    ]);
    expect(light[0].values).toMatchObject({
      ...rest,
      blend: 'screen',
      opacity: 20,
    });
    expect(light[1].values).toMatchObject({ photos: ['clouds.jpg'] });
    // In order, on top of what the photo had: the mask, the clean edge,
    // the sky, its color, its light.
    expect(done.steps[0].toolId).toBe('layer:levels');
    const order = done.steps.map((step) => step.id);
    expect(order.indexOf(clean?.id ?? '')).toBeLessThan(
      order.indexOf(sky[0].id),
    );
    expect(order.indexOf(matched?.id ?? '')).toBeLessThan(
      order.indexOf(light[0].id),
    );
    // The parts are drawn with the mask they are cut by.
    const jobs = jobsOf(done);
    const job = jobs.find((each) =>
      each.layers.some((layer) => layer.kind === 'decontaminate'),
    );
    expect(Object.keys(job?.clips ?? {})).toContain(maskId);
  });

  it('scales and flips the sky photo about the middle', () => {
    const done = after(
      photo,
      replaceSky(photo, { sky: 'clouds.jpg', scale: 200, flip: true }, FRAME),
    );
    const image = done.steps.find((step) => step.toolId === 'layer:image');
    expect(image?.values.placement).toMatchObject({
      x: -0.5,
      y: -0.5,
      width: 2,
      height: 2,
      flipX: true,
    });
  });

  it('leaves out the parts that do nothing, and needs a sky', () => {
    const plain = replaceSky(
      photo,
      {
        sky: 'clouds.jpg',
        color: 0,
        lighting: 0,
        edge: 0,
      },
      FRAME,
    );
    const done = after(photo, plain);
    expect(done.steps.map((step) => step.toolId)).toEqual([
      'layer:levels',
      BOARD_TOOL,
      BOARD_TOOL,
      'layer:fill',
      BOARD_TOOL,
      'layer:image',
    ]);
    expect(replaceSky(photo, { sky: '' }, FRAME)).toBeNull();
  });
});
