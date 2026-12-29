import type { Zone } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';

/*
 * What reading a document of thousands of layers asks again and again, kept
 * for one document: the readers in `read.ts` look here first. Only a document
 * nothing changes any more has one (`keepIndex`, for one a screen shows): the
 * edits build their steps in place, and read them half made.
 */
export type DocumentIndex = {
  groups: PhotoDocument['groups'];
  zones: Record<Zone, [number, number]>;
  /** Where each step is. */
  at: ReadonlyMap<string, number>;
  /** Each layer's own step. */
  own: ReadonlyMap<string, Step>;
  /** Where each group is, what is on layers in it too. */
  spans: ReadonlyMap<string, { start: number; end: number }>;
  /** The only thing on each layer that has one (`onlyThingOn`). */
  alone: ReadonlyMap<string, Step>;
};

const kept = new WeakMap<readonly Step[], DocumentIndex>();

export const keptIndex = (steps: readonly Step[]): DocumentIndex | undefined =>
  kept.get(steps);

/** The same for a reader that asks of the groups too. */
export const keptOf = ({
  steps,
  groups,
}: Pick<PhotoDocument, 'steps' | 'groups'>): DocumentIndex | undefined => {
  const index = kept.get(steps);
  return index?.groups === groups ? index : undefined;
};

export const setIndex = (steps: readonly Step[], index: DocumentIndex): void =>
  void kept.set(steps, index);
