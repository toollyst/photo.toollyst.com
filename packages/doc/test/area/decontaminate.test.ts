import { describe, expect, it } from 'vitest';

import { decontaminateColors, editStepProps } from '../../src';
import { after, EMPTY, layered } from '../fixtures';

describe('decontaminate colors', () => {
  const made = layered(EMPTY, 'layer:fill', { values: { color: '#ff0000' } });
  const board = made.photo.steps.find((step) => step.toolId === 'layer:board');
  const groupId = board?.groupId ?? '';

  it('needs a mask', () => {
    expect(decontaminateColors(made.photo, groupId, 80)).toBeNull();
  });

  it('sets the layer’s mask value, one undo a drag', () => {
    const masked = after(
      made.photo,
      editStepProps(made.photo, board?.id ?? '', [['layer.mask', 'subject']]),
    );
    const edit = decontaminateColors(masked, groupId, 80);
    expect(edit?.key).toBe(`decontaminate:${board?.id}`);
    const done = after(masked, edit);
    expect(
      done.steps.find((step) => step.id === board?.id)?.values
        .maskDecontaminate,
    ).toBe(80);
    expect(decontaminateColors(done, groupId, 80)).toBeNull();
  });
});
