import { sameData } from '@photo/engine';

import type { PhotoDocument } from './document';
import type { Prepared } from './flows';
import { isStepLocked, isStepOn, stepZone } from './read';

/*
 * A flow reads the document, then waits on the window (paper.js or a
 * font's files from the CDN, the tracer: seconds the first time) while
 * the person, or another call, may change it. What it worked out is of the
 * document as it was: made of one that changed where it read, it would put
 * old outlines in place of new ones. One guard for every flow.
 */

/** What of the document a flow's result was worked out from. */
export type FlowReads = {
  /** The steps it read: their values, whether they show and are locked, gone or not. */
  steps?: readonly string[];
  /** Anything else it read of the document (the letters' layout, a bake's plan). */
  also?: (photo: PhotoDocument) => unknown;
};

/**
 * What a flow read, to compare: those steps, and the steps that make the
 * picture the layers draw on (crops, resizes, turns), so its frame too.
 */
function readOf(photo: PhotoDocument, { steps = [], also }: FlowReads) {
  const first = photo.steps.findIndex((step) => stepZone(step) !== 'canvas');
  const canvas = photo.steps
    .slice(0, first < 0 ? photo.steps.length : first)
    .map((step) => [step, isStepOn(photo, step)]);
  return {
    canvas,
    steps: steps.map((id) => {
      const step = photo.steps.find((each) => each.id === id);
      return step
        ? [step, isStepOn(photo, step), isStepLocked(photo, step)]
        : null;
    }),
    also: also ? also(photo) : null,
  };
}

/**
 * What a flow prepared of `photo` (`make`, and the assets kept for it),
 * made only of a document where what it read (`reads`) is as it was: of
 * one that changed there, nothing (the editor says the layers changed
 * meanwhile, the agent is told to read it again). `still` says which.
 */
export function guarded<R>(
  photo: PhotoDocument,
  reads: FlowReads,
  make: Prepared<R>['make'],
  assets: (string | null | undefined)[] = [],
): Prepared<R> {
  const before = readOf(photo, reads);
  const still = (now: PhotoDocument) => sameData(before, readOf(now, reads));
  return {
    make: (now, others) => (still(now) ? make(now, others) : null),
    still,
    assets: assets.filter((id): id is string => !!id),
  };
}
