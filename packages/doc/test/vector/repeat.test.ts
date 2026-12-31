import { describe, expect, it } from 'vitest';

import { artworkBox, repeatLayer, repeatOn } from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 500 };

function square() {
  return layered(EMPTY, 'layer:shape', {
    values: {
      shape: 'rect',
      strokeWidth: 2,
      placement: { x: 0.1, y: 0.2, width: 0.2, height: 0.2, rotation: 0 },
    },
  });
}

describe('artworkBox', () => {
  it('is where the outline and its line show, not effects', () => {
    const { photo, id } = square();
    const groupId = photo.steps.find((step) => step.id === id)?.groupId ?? '';
    const box = { x: 95, y: 95, width: 210, height: 110 };
    const shown = artworkBox(photo, groupId, FRAME);
    expect(shown).toMatchObject({
      ...box,
      y: expect.closeTo(95, 6),
    });
    const edit = repeatLayer(photo, id, 'grid', FRAME);
    expect(artworkBox(after(photo, edit), groupId, FRAME)).toEqual(shown);
  });
});

describe('repeatLayer', () => {
  it('puts one on the layer, turning below what is there; asked again, the same one goes another way', () => {
    const { photo, id } = square();
    const edit = repeatLayer(photo, id, 'radial', FRAME);
    const once = after(photo, edit);
    const step = repeatOn(once, id);
    expect(step?.id).toBe(edit?.result);
    expect(step?.groupId).toBe(photo.steps.find((s) => s.id === id)?.groupId);
    expect(step?.values).toMatchObject({ mode: 'radial', x: 20, y: 60.8 });
    expect(repeatLayer(once, id, 'radial', FRAME)).toBeNull();
    const other = after(once, repeatLayer(once, id, 'mirror', FRAME));
    expect(other.steps).toHaveLength(once.steps.length);
    expect(repeatOn(other, id)?.values).toMatchObject({
      mode: 'mirror',
      x: 32.6,
      y: 30,
    });
  });
});
