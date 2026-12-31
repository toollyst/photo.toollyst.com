import type { StepAnswer } from '../models/kept-answer';
import { type PhotoState, screenOf } from '../state';

/*
 * Worker only. Which of models' answers (`model-pictures.ts`) a photo's
 * steps are drawn with, at full size and on the smaller copy: the window
 * keeps those with the photo's work and its project file. Known by what
 * each step's picture is made from (its chain), so an undo tells of the
 * ones before.
 */

/** Pictures told of at most: undone further back, they are found by their pixels all the same. */
const REMEMBERED = 200;

const nameOf = (chain: string, size: StepAnswer['size']) => `${size} ${chain}`;

/** Those a step's picture made from `chain` was drawn with. */
export const usedAt = (
  photo: PhotoState,
  size: StepAnswer['size'],
  chain: string,
): readonly StepAnswer[] => photo.drew?.get(nameOf(chain, size)) ?? [];

/** A step's picture made from `chain` is drawn, with `used`. */
export function noteUsed(
  photo: PhotoState,
  size: StepAnswer['size'],
  chain: string,
  used: readonly StepAnswer[],
) {
  if (!used.length) return;
  photo.drew ??= new Map();
  const { drew } = photo;
  const name = nameOf(chain, size);
  drew.delete(name);
  drew.set(name, used);
  if (drew.size > REMEMBERED) {
    // Never those of the photo as it is, however long ago they were drawn.
    const now = new Set(photo.chains);
    for (const each of drew.keys()) {
      if (now.has(each.slice(each.indexOf(' ') + 1))) continue;
      drew.delete(each);
      if (drew.size <= REMEMBERED) break;
    }
  }
  if (photo.chains.includes(chain)) screenOf(photo).drew?.(drewNow(photo));
}

/**
 * Every answer the photo's steps are drawn with as they are now. A layer
 * (a board) is drawn at full size as one, by the last step on it; its
 * smaller copy a step at a time, each what is on it so far.
 */
export function drewNow(photo: PhotoState): StepAnswer[] {
  if (!photo.drew?.size) return [];
  return photo.jobs.flatMap((job, index) => {
    const chain = photo.chains[index];
    const next = photo.jobs[index + 1];
    const part = !!job.board && next?.board === job.board;
    return [
      ...usedAt(photo, 'copy', chain),
      ...(part ? [] : usedAt(photo, 'full', chain)),
    ];
  });
}
