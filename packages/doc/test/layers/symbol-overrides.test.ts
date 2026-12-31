import { describe, expect, it } from 'vitest';

import {
  addInstance,
  breakInstance,
  editStepProps,
  jobOf,
  overrideInstance,
  resetInstance,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

/** A red star on its layer and an instance of that layer. */
function starAndInstance() {
  const star = layered(EMPTY, 'layer:shape', {
    values: { shape: 'star', fill: '#ff0000' },
  });
  const groupId = star.photo.steps.find((s) => s.id === star.id)
    ?.groupId as string;
  const added = addInstance(star.photo, groupId);
  return {
    photo: after(star.photo, added),
    star: star.id,
    groupId,
    instance: added?.result as string,
  };
}

const shapeIn = (
  job: ReturnType<typeof jobOf>,
  groupId: string,
  star: string,
) => job.clips?.[groupId]?.find((each) => each.id === star)?.layers[0]?.props;

const FRAME = { width: 1000, height: 1000 };

describe('overrideInstance', () => {
  it('recolors a part in that instance alone; the rest follows the original', () => {
    const { photo, star, groupId, instance } = starAndInstance();
    // A part of a layer must be named.
    expect(
      overrideInstance(photo, { stepId: instance, values: { fill: '#00f' } }),
    ).toBeNull();
    const edit = overrideInstance(photo, {
      stepId: instance,
      part: star,
      values: { fill: '#0000ff', opacity: 50, shape: 'rect' },
    });
    expect(edit?.result).toBe(instance);
    let made = after(photo, edit);
    const step = () => made.steps.find((s) => s.id === instance);
    // Only the look: the shape stays the original's.
    expect(step()?.values.overrides).toEqual([
      { id: star, values: { fill: '#0000ff', opacity: 50 } },
    ]);
    const drawn = () => shapeIn(jobOf(made, step() as never), groupId, star);
    expect(drawn()).toMatchObject({ fill: '#0000ff', opacity: 50 });
    // The original's own drawing is unchanged.
    expect(made.steps.find((s) => s.id === star)?.values.fill).toBe('#ff0000');
    // The original changes: what the instance doesn't set follows.
    made = after(made, editStepProps(made, star, [['layer.strokeWidth', 4]]));
    expect(drawn()).toMatchObject({ fill: '#0000ff', strokeWidth: 4 });
    // Null, or the original's own value, follows it again.
    made = after(
      made,
      overrideInstance(made, {
        stepId: instance,
        part: star,
        values: { fill: null, opacity: 100 },
      }),
    );
    expect(step()?.values.overrides).toEqual([]);
    expect(drawn()).toMatchObject({ fill: '#ff0000' });
  });

  it('takes a step original without naming a part, and text’s fill as its color', () => {
    const text = layered(EMPTY, 'layer:text', { values: { color: '#000000' } });
    const added = addInstance(text.photo, text.id);
    const photo = after(text.photo, added);
    const instance = added?.result as string;
    const edit = overrideInstance(photo, {
      stepId: instance,
      values: { fill: '#ffffff' },
    });
    const made = after(photo, edit);
    const step = made.steps.find((s) => s.id === instance);
    expect(step?.values.overrides).toEqual([
      { id: text.id, values: { color: '#ffffff' } },
    ]);
    expect(
      jobOf(made, step as never).clips?.[text.id]?.[0]?.layers[0]?.props.color,
    ).toBe('#ffffff');
    // Words are no look.
    expect(
      overrideInstance(made, { stepId: instance, values: { text: 'Hi' } }),
    ).toBeNull();
  });
});

describe('resetInstance and breakInstance', () => {
  it('resets a part or all, and a broken instance keeps its colors', () => {
    const { photo, star, instance } = starAndInstance();
    const made = after(
      photo,
      overrideInstance(photo, {
        stepId: instance,
        part: star,
        values: { fill: '#00ff00' },
      }),
    );
    expect(resetInstance(made, instance, 'nope')).toBeNull();
    const reset = after(made, resetInstance(made, instance));
    expect(
      reset.steps.find((s) => s.id === instance)?.values.overrides,
    ).toEqual([]);
    expect(resetInstance(reset, instance)).toBeNull();
    const broken = after(made, breakInstance(made, instance, FRAME));
    const copies = broken.steps.filter(
      (s) => s.toolId === 'layer:shape' && s.id !== star,
    );
    expect(copies.map((s) => s.values.fill)).toEqual(['#00ff00']);
  });
});
