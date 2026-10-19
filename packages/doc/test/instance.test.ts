import { describe, expect, it } from 'vitest';

import { addInstance, jobOf } from '../src';
import { after, EMPTY, layered } from './fixtures';

describe('addInstance', () => {
  it('draws a layer again on top, carrying the original’s jobs, hidden or not', () => {
    const star = layered(EMPTY, 'layer:shape', { values: { shape: 'star' } });
    const groupId = star.photo.steps.find((s) => s.id === star.id)?.groupId;
    if (!groupId) throw new Error('no layer');
    const hidden = {
      ...star.photo,
      groups: {
        ...star.photo.groups,
        [groupId]: { ...star.photo.groups[groupId], enabled: false },
      },
    };
    const placement = { x: 0.5, y: 0, width: 0.5, height: 0.5, rotation: 0 };
    const edit = addInstance(hidden, groupId, placement);
    const made = after(hidden, edit);
    const step = made.steps.find((s) => s.id === edit?.result);
    expect(step?.toolId).toBe('layer:instance');
    expect(step?.values).toMatchObject({ of: groupId, placement });
    expect(made.steps.at(-1)?.id).toBe(step?.id);
    if (!step) throw new Error('no instance');
    const job = jobOf(made, step);
    // The original's own step and its star, drawn though hidden.
    expect(job.clips?.[groupId]).toHaveLength(2);
    expect(job.clips?.[groupId]?.every((each) => each.enabled)).toBe(true);
    expect(addInstance(made, 'nope')).toBeNull();
  });
});
