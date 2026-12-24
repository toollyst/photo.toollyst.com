import { groupSpan, type StepRow } from '@photo/doc';
import type { ImageAsset } from '../../../shared/lib/image';

import type { Frame, Photo, PhotoNode, PhotoResults } from './types';

// The frames and files a photo's results give. Reading the document itself
// (rows, groups, zones, what is selected) is @photo/doc's.

/*
 * A source deeper than 8 bits (a 16-bit PNG, a TIFF, an OpenEXR, a RAW's
 * develop), or with light past white (a gain map's), is shown as the engine
 * has it, not as the browser decodes its file (which it can't for most of
 * them).
 */
const sourceFrame = (photo: Photo): Frame => ({
  key: 'source',
  width: photo.source.width,
  height: photo.source.height,
  thumbUrl: photo.source.thumbUrl,
  ...(photo.sourceBits || photo.sourceHdr ? {} : { url: photo.source.url }),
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
    // Its own preview, or what there is of a result whose pixels are being
    // made again: the same frame before its preview is told and after.
    const shown =
      preview && preview.chain !== result?.chain
        ? preview
        : result?.pending && result;
    if (shown) {
      return {
        key: step.id,
        width: shown.width,
        height: shown.height,
        thumbUrl: result?.thumbUrl ?? inputAt(photo, results, i).thumbUrl,
        version: `${shown.chain}:preview`,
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

/**
 * A layer row's small picture: the photo as it is once the row is drawn,
 * from its step's result (or what reaches it, until there is one), or from
 * the last step of its group.
 */
export function rowThumbUrl(
  photo: Photo,
  results: PhotoResults | undefined,
  row: StepRow,
): string {
  if (row.kind === 'group')
    return inputAt(photo, results, row.end + 1).thumbUrl;
  return (
    results?.steps[row.step.id]?.thumbUrl ??
    inputAt(photo, results, row.index).thumbUrl
  );
}

/**
 * `rowThumbUrl` for every row of the photo at once: the thumbnails that
 * reach each step worked out in one pass, so a stack of thousands of layers
 * reads them in time linear in its steps.
 */
export function rowThumbs(
  photo: Photo,
  results: PhotoResults | undefined,
): (row: StepRow) => string {
  // `reaching[i]`: the thumbnail of `inputAt(photo, results, i)`, which
  // is the closest step before with a result (its preview or not).
  const reaching: string[] = [photo.source.thumbUrl];
  photo.steps.forEach((step, i) => {
    reaching.push(results?.steps[step.id]?.thumbUrl ?? reaching[i]);
  });
  return (row) =>
    row.kind === 'group'
      ? reaching[row.end + 1]
      : (results?.steps[row.step.id]?.thumbUrl ?? reaching[row.index]);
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
