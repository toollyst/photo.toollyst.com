import { describe, expect, it } from 'vitest';

import { BOARD_TOOL, makeMockup, type PhotoDocument } from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 400, height: 200 };
/** A rectangle drawn at x 100–200, y 50–150, on a layer of its own. */
function art(): { photo: PhotoDocument; groupId: string } {
  const { photo, id } = layered(EMPTY, 'layer:shape', {
    values: {
      shape: 'rect',
      fill: '#ff0000',
      placement: { x: 0.25, y: 0.25, width: 0.25, height: 0.5, rotation: 0 },
    },
  });
  const groupId = photo.steps.find((step) => step.id === id)?.groupId;
  if (!groupId) throw new Error('no layer');
  return { photo, groupId };
}

const CORNERS = [0.55, 0.2, 0.9, 0.25, 0.85, 0.8, 0.6, 0.75];

describe('mockup', () => {
  it('puts a layer’s art on the corners, multiplied and bent by what is under', () => {
    const { photo, groupId } = art();
    const edit = makeMockup(photo, groupId, CORNERS, FRAME);
    const done = after(photo, edit);
    const outer = edit?.result ?? '';
    // The art's layer in a new one, that multiplies.
    expect(done.groups[groupId].parent).toBe(outer);
    const [outerOwn, artOwn, shape, folds] = done.steps;
    expect(outerOwn).toMatchObject({ toolId: BOARD_TOOL, groupId: outer });
    expect(outerOwn.values.blend).toBe('multiply');
    // The art's layer shows only its art, bent onto the corners.
    expect(artOwn.groupId).toBe(groupId);
    expect(artOwn.values.source).toEqual({
      x: 0.25,
      y: 0.25,
      width: 0.25,
      height: 0.5,
    });
    expect(artOwn.values.placement).toHaveProperty('corners');
    expect(shape.toolId).toBe('layer:shape');
    // The folds: a Displace over it, by the picture under it.
    expect(folds).toMatchObject({ toolId: 'layer:displace', groupId: outer });
    expect(folds.values).toMatchObject({
      from: 'under',
      centered: true,
      horizontal: 10,
      vertical: 10,
    });
    expect(edit?.label).toBe('Mockup');
  });

  it('is nothing for what is not a layer, a locked one, a moved one, or corners that cross', () => {
    const { photo, groupId } = art();
    expect(makeMockup(photo, 'nothing', CORNERS, FRAME)).toBeNull();
    const crossed = [0.55, 0.2, 0.85, 0.8, 0.9, 0.25, 0.6, 0.75];
    expect(makeMockup(photo, groupId, crossed, FRAME)).toBeNull();
    const locked = {
      ...photo,
      groups: {
        ...photo.groups,
        [groupId]: { ...photo.groups[groupId], locked: true },
      },
    };
    expect(makeMockup(locked, groupId, CORNERS, FRAME)).toBeNull();
    const done = after(photo, makeMockup(photo, groupId, CORNERS, FRAME));
    expect(makeMockup(done, groupId, CORNERS, FRAME)).toBeNull();
  });
});
