import type { Photo } from '@photo/editor';

/** The layer selected, or the board, by its id; none of a photo with neither. */
export const selectedIn = ({
  selection,
}: Pick<Photo, 'selection'>): readonly string[] =>
  selection.kind === 'step'
    ? [selection.stepId]
    : selection.kind === 'group'
      ? [selection.groupId]
      : [];
