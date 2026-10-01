import { groupSpan } from '@photo/engine-director';
import type { ImageAsset } from '../../../shared/lib/image';

import type { Frame, Photo, PhotoNode, PhotoResults } from './types';

// The frames and files a photo's results give. Reading the document itself
// (rows, groups, zones, what is selected) is @photo/engine-director's.

export const sourceFrame = (photo: Photo): Frame => ({
  key: 'source',
  width: photo.source.width,
  height: photo.source.height,
  thumbUrl: photo.source.thumbUrl,
  url: photo.source.url,
  version: 'source',
});

/**
 * The pixels that reach step `index`: the closest computed result before it,
 * or its preview when that is newer (a large photo while a slider moves).
 */
export function inputAt(
  photo: Photo,
  results: PhotoResults | undefined,
  index: number,
): Frame {
  for (let i = index - 1; i >= 0; i--) {
    const step = photo.steps[i];
    const result = results?.steps[step.id];
    const preview = results?.previews?.[step.id];
    if (preview && preview.chain !== result?.chain) {
      return {
        key: step.id,
        width: preview.width,
        height: preview.height,
        thumbUrl: result?.thumbUrl ?? inputAt(photo, results, i).thumbUrl,
        version: `${preview.chain}:preview`,
        preview: true,
      };
    }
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
  if (selection.kind === 'group') {
    const group = photo.groups[selection.groupId];
    const span = group ? groupSpan(photo, group.id) : null;
    if (group && span) {
      return {
        kind: 'group',
        group,
        ...span,
        input: inputAt(photo, results, span.start),
        frame: inputAt(photo, results, span.end + 1),
      };
    }
  }
  if (selection.kind === 'step') {
    const index = photo.steps.findIndex((s) => s.id === selection.stepId);
    if (index >= 0) {
      const step = photo.steps[index];
      const input = inputAt(photo, results, index);
      const result = results?.steps[step.id];
      const computed = result || results?.previews?.[step.id];
      return {
        kind: 'step',
        index,
        step,
        input,
        result,
        frame: computed ? inputAt(photo, results, index + 1) : input,
      };
    }
  }
  return {
    kind: 'output',
    asset: outputOf(photo, results),
    input: photo.steps.length ? sourceFrame(photo) : null,
  };
}
