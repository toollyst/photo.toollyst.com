import { describe, expect, it } from 'vitest';

import {
  insertStep,
  type PhotoDocument,
  TURN_TOOL,
  type TurnBy,
  toggleStep,
  turnOf,
  turnPhoto,
} from '../../src';
import { after, EMPTY, tools } from '../fixtures';

const press = (photo: PhotoDocument, by: TurnBy) =>
  after(photo, turnPhoto(photo, by));

const WAYS: TurnBy[] = ['left', 'right', 'flip-horizontal', 'flip-vertical'];

describe('turning the photo as it is seen', () => {
  it('is a press each, its own step added once, what is selected kept', () => {
    const photo: PhotoDocument = { ...EMPTY, selection: { kind: 'source' } };
    const once = press(photo, 'right');
    expect(tools(once)).toEqual([TURN_TOOL]);
    expect(turnOf(once).rotate).toBe(90);
    expect(once.selection).toEqual({ kind: 'source' });
    const twice = press(once, 'left');
    expect(tools(twice)).toEqual([TURN_TOOL]);
    expect(turnOf(twice).rotate).toBe(0);
    // One undo of its own each, never merged.
    for (const by of WAYS) {
      expect(turnPhoto(once, by)).not.toHaveProperty('key');
      expect(turnPhoto(once, by)).not.toHaveProperty('live');
    }
  });

  it('mirrors what is seen, on its side too, a straightened one leaning the other way', () => {
    const photo = after(
      EMPTY,
      insertStep(EMPTY, {
        toolId: TURN_TOOL,
        index: 0,
        values: { rotate: 90, angle: 3, edges: 'expand' },
        others: [],
      }),
    );
    const mirrored = press(photo, 'flip-horizontal');
    expect(turnOf(mirrored)).toEqual({
      rotate: 90,
      flipH: false,
      flipV: true,
      angle: -3,
    });
    // What else it is set to stays.
    expect(mirrored.steps[0].values.edges).toBe('expand');
    const back = press(mirrored, 'flip-horizontal');
    expect(turnOf(back)).toEqual(turnOf(photo));
  });

  it('goes on from how a hidden turn leaves the photo: as it was taken', () => {
    const photo = press(press(EMPTY, 'right'), 'right');
    const hidden = after(photo, toggleStep(photo, 0));
    const turned = press(hidden, 'right');
    expect(turnOf(turned).rotate).toBe(90);
    expect(turned.steps[0].enabled).toBe(true);
  });
});
