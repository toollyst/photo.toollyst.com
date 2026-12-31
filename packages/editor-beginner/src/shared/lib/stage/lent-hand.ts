import { heldTool, lendTool, toolOf, useTools } from '@photo/editor';

/*
 * The hand lent over the tool in hand: while its key is held (Space), or,
 * with an outline's points waiting, by the hand's own tile and key, until
 * they are pressed again. The tool and its points stay as they are.
 */

let byKey = false;

/** Lends the hand for as long as a key is held. */
export function holdHand() {
  if (useTools.getState().lent) return;
  byKey = true;
  lendTool('hand');
}

/** The key came up, or the window went: only what it lent goes back. */
export function letHandGo() {
  if (!byKey) return;
  byKey = false;
  lendTool(null);
}

/** The hand goes back whoever lent it. */
export function giveHandBack() {
  byKey = false;
  if (useTools.getState().lent) lendTool(null);
}

/** Whether the tool in hand has points waiting, which taking another would finish. */
const pointsWait = (photoId: string) => {
  const tool = toolOf(heldTool(photoId));
  return (
    tool?.kind === 'held' &&
    !!tool.keeps &&
    !!useTools.getState().hands[photoId]?.pieces.length
  );
};

/** The hand's own tile or key: lent, or given back; false when it is to be taken as any tool is. */
export function pressHand(photoId: string): boolean {
  if (useTools.getState().lent && !byKey) {
    giveHandBack();
    return true;
  }
  if (!pointsWait(photoId)) return false;
  byKey = false;
  lendTool('hand');
  return true;
}

/** The points are gone, closed or dropped: there is nothing to come back to the tool for. */
export const pointsGone = () => {
  if (!byKey) giveHandBack();
};
