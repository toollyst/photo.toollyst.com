import type { ImageAsset } from '@/src/shared/lib/image';

import type {
  Frame,
  Photo,
  PhotoNode,
  PhotoResults,
  Step,
  StepGroup,
} from './types';

/** A row in the Steps list: one step, or a group of adjacent steps. */
export type StepRow =
  | { kind: 'step'; index: number; step: Step }
  | { kind: 'group'; group: StepGroup; start: number; end: number };

export function stepRows(photo: Photo): StepRow[] {
  const rows: StepRow[] = [];
  for (let i = 0; i < photo.steps.length; i++) {
    const step = photo.steps[i];
    const group = step.groupId ? photo.groups[step.groupId] : undefined;
    if (!group) {
      rows.push({ kind: 'step', index: i, step });
      continue;
    }
    let end = i;
    while (photo.steps[end + 1]?.groupId === group.id) end++;
    rows.push({ kind: 'group', group, start: i, end });
    i = end;
  }
  return rows;
}

/** First and last step index of a group, or null when it has none. */
export function groupSpan(
  photo: Photo,
  groupId: string,
): { start: number; end: number } | null {
  const start = photo.steps.findIndex((step) => step.groupId === groupId);
  if (start < 0) return null;
  let end = start;
  while (photo.steps[end + 1]?.groupId === groupId) end++;
  return { start, end };
}

/** A step runs only when it and its group are both on. */
export const isStepOn = (photo: Photo, step: Step): boolean =>
  step.enabled &&
  (!step.groupId || photo.groups[step.groupId]?.enabled !== false);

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

/** Where a new step goes: right after the selected step, else at the end. */
export function insertionIndex(photo: Photo): number {
  const { selection } = photo;
  if (selection.kind === 'source') return 0;
  if (selection.kind === 'group') {
    const span = groupSpan(photo, selection.groupId);
    if (span) return span.end + 1;
  }
  if (selection.kind === 'step') {
    const index = photo.steps.findIndex((s) => s.id === selection.stepId);
    if (index >= 0) return index + 1;
  }
  return photo.steps.length;
}
