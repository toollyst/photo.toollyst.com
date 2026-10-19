import { describe, expect, it } from 'vitest';

import { addInstance, breakInstance, editStepProps, jobOf } from '../src';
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

describe('breakInstance', () => {
  it('puts a shown copy of the original in its place, placed as it was', () => {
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
    const added = addInstance(hidden, groupId, placement);
    let made = after(hidden, added);
    const instance = added?.result as string;
    made = after(made, editStepProps(made, instance, [['layer.opacity', 50]]));
    const broken = breakInstance(made, instance);
    const done = after(made, broken);
    expect(done.steps.some((s) => s.toolId === 'layer:instance')).toBe(false);
    const board = done.groups[broken?.result as string];
    expect(board).toMatchObject({
      board: true,
      enabled: true,
      name: groupId ? star.photo.groups[groupId].name : '',
    });
    const own = done.steps.find(
      (s) => s.groupId === board.id && s.toolId === 'layer:board',
    );
    expect(own?.values).toMatchObject({ placement, opacity: 50 });
    // The copied layer inside it, shown, its star a new step.
    const inner = Object.values(done.groups).find((g) => g.parent === board.id);
    expect(inner?.enabled).toBe(true);
    const copied = done.steps.filter((s) => s.groupId === inner?.id);
    expect(copied.map((s) => s.toolId)).toEqual(['layer:board', 'layer:shape']);
    expect(copied.every((s) => s.id !== star.id)).toBe(true);
    // The original stays, hidden.
    expect(done.groups[groupId].enabled).toBe(false);
    expect(breakInstance(done, star.id)).toBeNull();
  });
});
