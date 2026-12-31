import { describe, expect, it } from 'vitest';
import type { StepAnswer } from '../../../src/render/models/kept-answer';
import type { StepJob } from '../../../src/render/protocol';
import { drewNow, noteUsed, usedAt } from '../../../src/render/screen/drew';
import { type PhotoState, screenOf } from '../../../src/render/state';

/*
 * What models' answers a photo's steps are drawn with, told as they are
 * drawn: of the steps as they are now, a layer's as one at full size, and
 * of a step nothing changed in however long ago it was drawn.
 */

const job = (id: string, board?: string): StepJob => ({
  id,
  enabled: true,
  layers: [],
  ...(board ? { board } : {}),
});

function photoOf(jobs: StepJob[], chains = jobs.map(({ id }) => `${id}1`)) {
  const told: StepAnswer[][] = [];
  const photo = { jobs, chains } as unknown as PhotoState;
  screenOf(photo).drew = (answers) => told.push(answers);
  return { photo, told };
}

const answer = (step: string, key: string): StepAnswer => ({
  step,
  key,
  size: 'full',
  ask: 'sky',
  on: [4, 3],
  look: { saw: 'under' },
});
const keys = (answers: readonly StepAnswer[]) => answers.map(({ key }) => key);

describe('the answers a photo is drawn with', () => {
  it('are those of its steps as they are, an undo’s again', () => {
    const { photo, told } = photoOf([job('a'), job('b')]);
    noteUsed(photo, 'full', 'a1', [answer('a', 'x')]);
    noteUsed(photo, 'copy', 'a1', [answer('a', 'small')]);
    noteUsed(photo, 'full', 'b1', [answer('b', 'y')]);
    // A step drawn without any says nothing.
    noteUsed(photo, 'copy', 'b1', []);
    expect(told.map(keys)).toEqual([
      ['x'],
      ['small', 'x'],
      ['small', 'x', 'y'],
    ]);
    // The first changed: what was drawn of the others is of another picture.
    photo.chains = ['a2', 'b2'];
    expect(drewNow(photo)).toEqual([]);
    // One a run replaced finishes late: no one is told.
    noteUsed(photo, 'full', 'b1', [answer('b', 'late')]);
    expect(told).toHaveLength(3);
    photo.chains = ['a1', 'b1'];
    expect(keys(drewNow(photo))).toEqual(['small', 'x', 'late']);
  });

  it('are a layer’s by its last step at full size, a step at a time on the copy', () => {
    const { photo } = photoOf([job('g0', 'g'), job('g1', 'g'), job('c')]);
    noteUsed(photo, 'copy', 'g01', [answer('g0', 'copy, empty')]);
    noteUsed(photo, 'copy', 'g11', [answer('g0', 'copy, whole')]);
    // Drawn that far once, for a layer clipped by one on it.
    noteUsed(photo, 'full', 'g01', [answer('g0', 'empty')]);
    noteUsed(photo, 'full', 'g11', [answer('g0', 'whole')]);
    expect(keys(drewNow(photo))).toEqual([
      'copy, empty',
      'copy, whole',
      'whole',
    ]);
    expect(keys(usedAt(photo, 'full', 'g01'))).toEqual(['empty']);
  });

  it('are kept for a step nothing changed in, however much is drawn over it since', () => {
    const { photo } = photoOf([job('a'), job('b')]);
    noteUsed(photo, 'full', 'a1', [answer('a', 'x')]);
    for (let edit = 0; edit < 500; edit++) {
      photo.chains = ['a1', `b${edit}`];
      noteUsed(photo, 'full', `b${edit}`, [answer('b', `y${edit}`)]);
    }
    expect(keys(drewNow(photo))).toEqual(['x', 'y499']);
    expect(photo.drew?.size).toBeLessThanOrEqual(200);
  });
});
