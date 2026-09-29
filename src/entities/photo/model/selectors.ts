import type { ImageAsset } from '@/src/shared/lib/image';

import type { Frame, Photo, PhotoNode, PhotoResults } from './types';

export const sourceFrame = (photo: Photo): Frame => ({
  key: 'source',
  width: photo.source.width,
  height: photo.source.height,
  thumbUrl: photo.source.thumbUrl,
  url: photo.source.url,
  version: 'source',
});

/** The pixels that reach step `index`: the closest computed result before it. */
export function inputAt(
  photo: Photo,
  results: PhotoResults | undefined,
  index: number,
): Frame {
  for (let i = index - 1; i >= 0; i--) {
    const step = photo.steps[i];
    const result = results?.steps[step.id];
    if (result) {
      return {
        key: step.id,
        width: result.width,
        height: result.height,
        thumbUrl: result.thumbUrl,
        version: result.chain,
      };
    }
  }
  return sourceFrame(photo);
}

export function outputOf(
  photo: Photo,
  results: PhotoResults | undefined,
): ImageAsset {
  if (!photo.steps.length) return photo.source;
  if (results?.output !== undefined) return results.output ?? photo.source;
  return photo.savedOutput ?? photo.source;
}

export function nodeOf(
  photo: Photo,
  results: PhotoResults | undefined,
): PhotoNode {
  const { selection } = photo;
  if (selection.kind === 'source') {
    return { kind: 'source', frame: sourceFrame(photo), input: null };
  }
  if (selection.kind === 'step') {
    const index = photo.steps.findIndex((s) => s.id === selection.stepId);
    if (index >= 0) {
      const step = photo.steps[index];
      const input = inputAt(photo, results, index);
      const result = results?.steps[step.id];
      return {
        kind: 'step',
        index,
        step,
        input,
        result,
        frame: result ? inputAt(photo, results, index + 1) : input,
      };
    }
  }
  return {
    kind: 'output',
    asset: outputOf(photo, results),
    input: photo.steps.length ? sourceFrame(photo) : null,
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
