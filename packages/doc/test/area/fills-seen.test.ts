import type { Stroke } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  eraseStrokes,
  fillsAs,
  type PhotoDocument,
  paintRetouch,
  retouchOn,
  saidHoles,
  settle,
  takeBackErased,
  withStrokeMargin,
} from '../../src';
import { after, EMPTY } from '../fixtures';

/* Which holes an edit left to be filled, and what was erased as it was before (docs/build/items/S-30.md). */

const FRAME = { width: 3000, height: 2000 };
const seen = { frame: FRAME };
const dot = (x: number, y: number): Stroke =>
  withStrokeMargin({ size: 3, points: [x, y] }, 0.5);
const erase = (photo: PhotoDocument, strokes: Stroke[]) =>
  after(
    photo,
    eraseStrokes(
      photo,
      { strokes, on: retouchOn(photo), fill: 'model' },
      seen,
      [],
    ),
  );
const whats = (photo: PhotoDocument, at = 0) =>
  saidHoles(photo.steps[at], FRAME).map(({ what }) => what);

describe('what is filled, hole by hole', () => {
  it('is the same for one beside a new one, and another once it is made wider or taken back from', () => {
    const one = erase(EMPTY, [dot(0.2, 0.2)]);
    const two = erase(one, [dot(0.8, 0.8)]);
    expect(two.steps).toHaveLength(1);
    const [first, second] = whats(two);
    expect([first]).toEqual(whats(one));
    const wider = erase(two, [dot(0.205, 0.2)]);
    expect(whats(wider)).not.toContain(first);
    expect(whats(wider)).toContain(second);
    const back = after(
      two,
      takeBackErased(
        two,
        { stroke: { size: 1, points: [0.8, 0.8] }, on: retouchOn(two) },
        FRAME,
      ),
    );
    expect(whats(back)).toContain(first);
    expect(whats(back)).not.toContain(second);
  });

  it('goes back to what was erased before, with what was done since', () => {
    const one = erase(EMPTY, [dot(0.2, 0.2)]);
    const two = erase(one, [dot(0.205, 0.2)]);
    const healed = after(
      two,
      paintRetouch(
        two,
        {
          kind: 'heal',
          stroke: { erase: false, size: 1, points: [0.9, 0.5] },
          on: retouchOn(two),
        },
        seen,
        [],
      ),
    );
    const edit = fillsAs(healed, one);
    if (!edit) throw new Error('nothing');
    const back = settle(healed, edit);
    expect(back.steps.map(({ toolId }) => toolId)).toEqual([
      'layer:inpaint',
      'layer:heal',
    ]);
    expect(back.steps[0]).toBe(one.steps[0]);
    expect(fillsAs(back, one)).toBeNull();
    const none = fillsAs(healed, EMPTY);
    expect(none && settle(healed, none).steps).toHaveLength(1);
  });
});
