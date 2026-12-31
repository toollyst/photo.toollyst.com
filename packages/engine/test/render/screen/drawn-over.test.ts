import { describe, expect, it } from 'vitest';

import type { Stroke } from '../../../src/core/types';
import { chainsOf } from '../../../src/render/pipeline';
import type { StepJob } from '../../../src/render/protocol';
import { drawnOver } from '../../../src/render/screen/drawn-over';
import type { PhotoState } from '../../../src/render/state';

/*
 * The next stroke's source is looked for on what is drawn already: the
 * picture after as many of the strokes before it as the photo has one of.
 */

const strokes = (count: number): Stroke[] =>
  Array.from({ length: count }, (_, i) => ({
    erase: false,
    size: 1,
    points: [i / 1000, 0.5],
  }));

const step = (id: string, kind: string, count: number): StepJob => ({
  id,
  enabled: true,
  layers: [
    { id: `${id} 1`, kind, props: { strokes: strokes(count) } },
  ] as unknown as StepJob['layers'],
});

/** A photo whose last run was of `jobs`, with the pictures of the steps in `drawn` as they were with other jobs. */
function photoOf(jobs: StepJob[], drawn: Record<string, StepJob[]>) {
  const steps = new Map(
    Object.entries(drawn).map(([id, then]) => [
      id,
      { chain: chainsOf(then).at(-1), bitmap: { id } },
    ]),
  );
  return { jobs, chains: chainsOf(jobs), steps } as unknown as PhotoState;
}

const under = [step('raw', 'raw', 0)];

describe('drawnOver', () => {
  it('is the picture after all of them, once they are drawn', () => {
    const over = [step('heal', 'heal', 200), step('clone', 'clone', 3)];
    const jobs = [...under, ...over];
    const photo = photoOf(jobs, { heal: jobs.slice(0, 2), clone: jobs });
    expect(drawnOver(photo, under, over)).toMatchObject({
      bitmap: { id: 'clone' },
      step: 1,
      strokes: 3,
    });
  });

  it('is the one before the last strokes while those are being drawn', () => {
    const over = [step('heal', 'heal', 203)];
    const before = [...under, step('heal', 'heal', 200)];
    const photo = photoOf([...under, step('heal', 'heal', 202)], {
      heal: before,
    });
    expect(drawnOver(photo, under, over)).toMatchObject({ strokes: 200 });
  });

  it('is what the photo was before many painted at once', () => {
    const over = [step('heal', 'heal', 60)];
    const before = [...under, step('heal', 'heal', 12)];
    const photo = photoOf(before, { heal: before });
    expect(drawnOver(photo, under, over)).toMatchObject({ strokes: 12 });
  });

  it('is of a lower step where the one over it changed', () => {
    const over = [step('heal', 'heal', 5), step('clone', 'clone', 2)];
    const other = [...under, over[0], step('clone', 'clone', 7)];
    const photo = photoOf(other, { heal: other.slice(0, 2), clone: other });
    expect(drawnOver(photo, under, over)).toMatchObject({
      bitmap: { id: 'heal' },
      step: 0,
      strokes: 5,
    });
  });

  it('is none where what is under them, or a stroke, is another', () => {
    const over = [step('heal', 'heal', 5)];
    const jobs = [...under, ...over];
    const photo = photoOf(jobs, { heal: jobs });
    expect(drawnOver(photo, [step('raw', 'raw', 1)], over)).toBe(null);
    const moved = step('heal', 'heal', 5);
    (moved.layers[0].props.strokes as Stroke[])[2].size = 9;
    expect(drawnOver(photo, under, [moved])).toBe(null);
    const gone = photoOf(jobs, {});
    expect(drawnOver(gone, under, over)).toBe(null);
  });
});
