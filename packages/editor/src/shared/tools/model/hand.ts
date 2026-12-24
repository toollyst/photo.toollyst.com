import { create } from 'zustand';

import { SELECT, type ToolGroup, toolOf } from './registry';

/** What a photo has in hand, and what was done with it and not finished. */
type InHand = {
  tool: string;
  /** Strokes painted before Done and the like, the oldest first. */
  pieces: readonly unknown[];
  /** Those Undo took back, for Redo, the last taken first. */
  undone: readonly unknown[];
};

type ToolsState = {
  /** By photo: another photo has its own, and this one's waits here. */
  hands: Readonly<Record<string, InHand>>;
  /** A tool lent for as long as a key is held (Space: the hand). */
  lent: string | null;
  /** Something is dragged on the photo right now. */
  dragging: boolean;
  /** The tool each group last had in hand. */
  last: Readonly<Partial<Record<ToolGroup, string>>>;
};

/**
 * The one state of every tool used on the photo: what is in hand, and
 * whether a drag is on. This visit's, never saved and never an edit.
 */
export const useTools = create<ToolsState>(() => ({
  hands: {},
  lent: null,
  dragging: false,
  last: {},
}));

const EMPTY: InHand = { tool: SELECT, pieces: [], undone: [] };

const handOf = (photoId: string): InHand =>
  useTools.getState().hands[photoId] ?? EMPTY;

const put = (photoId: string, hand: InHand) =>
  useTools.setState(({ hands }) => ({ hands: { ...hands, [photoId]: hand } }));

/** The tool in hand on a photo; `select` when none is. */
export const heldTool = (photoId: string): string => handOf(photoId).tool;

/** `heldTool` while rendering. */
export const useHeldTool = (photoId: string): string =>
  useTools((s) => s.hands[photoId]?.tool ?? SELECT);

/** What was done with the tool in hand and is not finished, while rendering. */
export const usePieces = <Piece>(photoId: string): readonly Piece[] =>
  useTools((s) => (s.hands[photoId] ?? EMPTY).pieces) as readonly Piece[];

/** Whether Redo has a piece to bring back, while rendering. */
export const useUndonePieces = (photoId: string): boolean =>
  useTools((s) => (s.hands[photoId] ?? EMPTY).undone.length > 0);

/**
 * Puts down what is in hand: what waits is finished first (nothing done is
 * lost), or dropped when `drop` says so.
 */
export function putDown(photoId: string, { drop = false } = {}) {
  const { tool: id, pieces } = handOf(photoId);
  if (id === SELECT) return;
  const tool = toolOf(id);
  // Down before it is told: what it does on the way out finds it gone.
  put(photoId, EMPTY);
  if (tool?.kind !== 'held') return;
  if (pieces.length && !drop) tool.finish?.(photoId, pieces);
  tool.onPutDown?.(photoId);
}

/** Takes a tool in hand, the one before put down; one that acts once acts. */
export function takeTool(photoId: string, id: string) {
  const tool = toolOf(id);
  if (!tool) return;
  if (tool.kind === 'once') {
    putDown(photoId);
    tool.run(photoId);
    return;
  }
  if (heldTool(photoId) === id) return;
  putDown(photoId);
  put(photoId, { ...EMPTY, tool: id });
  useTools.setState(({ last }) => ({ last: { ...last, [tool.group]: id } }));
  tool.onTake?.(photoId);
}

/** Takes a tool, or puts it down when it is in hand already (its key, its tile again). */
export function toggleTool(photoId: string, id: string) {
  if (id !== SELECT && heldTool(photoId) === id) putDown(photoId);
  else takeTool(photoId, id);
}

/** Lends a tool while a key is held; null gives back the one in hand. */
export const lendTool = (id: string | null) => useTools.setState({ lent: id });

/** One more piece done with the tool in hand, waiting to be finished. */
export function addPiece(photoId: string, piece: unknown) {
  const hand = handOf(photoId);
  put(photoId, { ...hand, pieces: [...hand.pieces, piece], undone: [] });
}

/** Everything waiting dropped, the tool still in hand. */
export function dropPieces(photoId: string) {
  const hand = handOf(photoId);
  if (hand.pieces.length || hand.undone.length) {
    put(photoId, { ...hand, pieces: [], undone: [] });
  }
}

/**
 * Undo while something waits: takes back the last piece. False when nothing
 * does: the photo's own undo is next, and what was taken back is gone.
 */
export function undoPiece(photoId: string): boolean {
  const hand = handOf(photoId);
  if (!hand.pieces.length) {
    dropPieces(photoId);
    return false;
  }
  put(photoId, {
    ...hand,
    pieces: hand.pieces.slice(0, -1),
    undone: [hand.pieces.at(-1), ...hand.undone],
  });
  return true;
}

/** Redo while pieces were taken back: brings the last back. */
export function redoPiece(photoId: string): boolean {
  const hand = handOf(photoId);
  if (!hand.undone.length) return false;
  put(photoId, {
    ...hand,
    pieces: [...hand.pieces, hand.undone[0]],
    undone: hand.undone.slice(1),
  });
  return true;
}

/** Something else is selected: a tool that doesn't stay for it is put down. */
export function selectionChanged(photoId: string) {
  const tool = toolOf(heldTool(photoId));
  if (tool?.kind === 'held' && tool.stays?.(photoId) === false) {
    putDown(photoId);
  }
}

/** The photo closed for good: nothing is in hand on it. */
export function forgetHand(photoId: string) {
  useTools.setState(({ hands }) => {
    if (!hands[photoId]) return {};
    const { [photoId]: _, ...rest } = hands;
    return { hands: rest };
  });
}
