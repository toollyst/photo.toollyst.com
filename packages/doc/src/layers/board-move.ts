import {
  movesPicture,
  type Placement,
  type Rect,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import { BOARD_TOOL, groupChain, ownStepOf } from '../read';

/*
 * A layer that moves or bends what is on it as one picture (a smart object):
 * its box and the part of the picture that goes there. What a hand paints on
 * such a picture is kept at the places of the photo it was painted at, drawn
 * after the layer moved its picture (`Step.onShown`), so it stays there, and
 * goes along when that is moved or bent again (`followed.ts`).
 */

export type BoardMove = { placement: Placement; source: Rect };

/** How a layer's own step moves what is on it; null when it stays where it is. */
export function boardMove(own: Step): BoardMove | null {
  const board = getTool(BOARD_TOOL);
  if (!board) return null;
  const { placement, source } = valuesOf(board, own) as BoardMove;
  return movesPicture(placement, source) ? { placement, source } : null;
}

/** The outermost layer a step is on that moves its picture: over it, a place shows where it is. Null when none does. */
export function outerMove(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  groupId: string | undefined,
): string | null {
  return (
    groupChain(photo.groups, groupId).findLast((id) => {
      const own = ownStepOf(photo, id);
      return !!own && !!boardMove(own);
    }) ?? null
  );
}

/** Whether what is laid on a layer now is laid on it as it shows. */
export const laidOnShown = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  groupId: string | undefined,
): boolean => {
  const own = groupId ? ownStepOf(photo, groupId) : undefined;
  return !!own && !!boardMove(own);
};
