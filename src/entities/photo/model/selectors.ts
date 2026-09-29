import type { ImageAsset } from '@/src/shared/lib/image';

import type { Photo, PhotoNode, PhotoResults } from './types';

const EMPTY: PhotoResults = {};

/** The image that reaches step `index`: the closest computed result before it. */
export function inputAt(
  photo: Photo,
  results: PhotoResults = EMPTY,
  index: number,
): ImageAsset {
  for (let i = index - 1; i >= 0; i--) {
    const result = results[photo.steps[i].id];
    if (result) return result.asset;
  }
  return photo.source;
}

export function outputOf(
  photo: Photo,
  results: PhotoResults = EMPTY,
): ImageAsset {
  const last = photo.steps.at(-1);
  if (!last) return photo.source;
  const result = results[last.id];
  if (result) return result.asset;
  return photo.savedOutput ?? inputAt(photo, results, photo.steps.length);
}

export function nodeOf(photo: Photo, results: PhotoResults = EMPTY): PhotoNode {
  const { selection } = photo;
  if (selection.kind === 'source') {
    return { kind: 'source', asset: photo.source, input: null };
  }
  if (selection.kind === 'step') {
    const index = photo.steps.findIndex((s) => s.id === selection.stepId);
    if (index >= 0) {
      const step = photo.steps[index];
      const input = inputAt(photo, results, index);
      const result = results[step.id];
      return {
        kind: 'step',
        index,
        step,
        input,
        result,
        asset: result?.asset ?? input,
      };
    }
  }
  return {
    kind: 'output',
    asset: outputOf(photo, results),
    input: photo.steps.length ? photo.source : null,
  };
}

/** Where a new step goes: right after the selected step, else at the end. */
export function insertionIndex(photo: Photo): number {
  const { selection } = photo;
  if (selection.kind === 'source') return 0;
  if (selection.kind === 'step') {
    const index = photo.steps.findIndex((s) => s.id === selection.stepId);
    if (index >= 0) return index + 1;
  }
  return photo.steps.length;
}
