import type { Stroke } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addLayer,
  type PhotoDocument,
  paintRetouch,
  retouchOn,
  settle,
  sourceAsk,
  sourceAskOf,
} from '../../src';
import { after, EMPTY } from '../fixtures';

/* What a healing stroke's source is looked for on (docs/build/items/S-30.md). */

const seen = { frame: { width: 3000, height: 2000 } };
const dot = (x: number, y: number, more: Partial<Stroke> = {}): Stroke => ({
  erase: false,
  size: 2,
  points: [x, y],
  ...more,
});

function painted(photo: PhotoDocument, kind: 'heal' | 'clone', stroke: Stroke) {
  const edit = paintRetouch(
    photo,
    { kind, stroke, on: retouchOn(photo, { aim: 'photo' }), within: null },
    seen,
    [],
  );
  if (!edit) throw new Error('nothing painted');
  return { photo: settle(photo, edit), on: edit.result };
}
const ask = (photo: PhotoDocument, stroke: Stroke) =>
  sourceAsk(photo, { stroke, on: retouchOn(photo, { aim: 'photo' }) }, seen);

describe('what a source is looked for on', () => {
  it('is what is under what was retouched, with the strokes painted near it since', () => {
    let { photo } = painted(
      EMPTY,
      'heal',
      dot(0.5, 0.5, { found: 1, from: { x: 0.53, y: 0.5 } }),
    );
    ({ photo } = painted(
      photo,
      'heal',
      dot(0.1, 0.1, { found: 1, from: { x: 0.13, y: 0.1 } }),
    ));
    const { under, before, stroke, place } = ask(photo, dot(0.52, 0.5));
    // No step of the photo: its own picture, with the one stroke near.
    expect(under).toEqual([]);
    expect(
      before.map(({ kind, stroke: { points } }) => [kind, points]),
    ).toEqual([['heal', [0.5, 0.5]]]);
    expect(stroke).toEqual(dot(0.52, 0.5));
    expect(place).toBe(1);
  });

  it('says which steps are retouched, and which stroke of which each is', () => {
    let { photo } = painted(
      EMPTY,
      'clone',
      dot(0.9, 0.9, { from: { x: 0.7, y: 0.9 } }),
    );
    for (const x of [0.2, 0.5]) {
      ({ photo } = painted(
        photo,
        'heal',
        dot(x, 0.5, { found: 1, from: { x: x + 0.03, y: 0.5 } }),
      ));
    }
    const { under, over, before } = ask(photo, dot(0.52, 0.5));
    expect(under).toEqual([]);
    expect(over?.map(({ id }) => id)).toEqual(photo.steps.map(({ id }) => id));
    expect(before.map(({ at }) => at)).toEqual([
      { step: photo.steps[1].id, index: 1 },
    ]);
  });

  it('has a stroke far away that one near copied from', () => {
    let { photo } = painted(
      EMPTY,
      'clone',
      dot(0.9, 0.9, { from: { x: 0.7, y: 0.9 } }),
    );
    ({ photo } = painted(
      photo,
      'clone',
      dot(0.5, 0.5, { from: { x: 0.9, y: 0.9 } }),
    ));
    const { before } = ask(photo, dot(0.5, 0.52));
    expect(before.map(({ stroke }) => stroke.points)).toEqual([
      [0.9, 0.9],
      [0.5, 0.5],
    ]);
  });

  it('is under every adjustment of the photo', () => {
    const photo = after(
      EMPTY,
      addLayer(
        EMPTY,
        { toolId: 'layer:adjust', name: 'Light', values: { exposure: 40 } },
        [],
      ),
    );
    expect(ask(photo, dot(0.5, 0.5)).under).toEqual([]);
  });

  it('of a stroke that is painted, is asked without that and the ones after', () => {
    const { photo } = painted(
      EMPTY,
      'heal',
      dot(0.5, 0.5, { found: 1, from: { x: 0.53, y: 0.5 } }),
    );
    const next = painted(
      photo,
      'heal',
      dot(0.51, 0.5, { found: 1, from: { x: 0.54, y: 0.5 } }),
    );
    const on = next.on;
    if (!on) throw new Error('not painted');
    const asked = sourceAskOf(next.photo, { ...on, index: 0 }, 2, seen);
    expect(asked?.before).toEqual([]);
    expect(asked?.place).toBe(2);
    expect(asked?.stroke).toEqual(dot(0.5, 0.5));
    const second = sourceAskOf(next.photo, on, 1, seen);
    expect(second?.before).toHaveLength(1);
    expect(sourceAskOf(next.photo, { ...on, index: 9 }, 1, seen)).toBeNull();
  });
});
