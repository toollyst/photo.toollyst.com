import { create } from 'zustand';

import { type HeldTool, SELECT, type ToolGroup, toolOf } from './registry';

/** What was finished, or dropped, with a tool that keeps it (`keeps`). */
export type Back = {
  tool: string;
  pieces: readonly unknown[];
  /** The undo entry it was finished into; null when it was dropped. */
  key: string | null;
};

/** What a photo has in hand, and what was done with it and not finished. */
type InHand = {
  tool: string;
  /** Strokes painted before Done and the like, the oldest first. */
  pieces: readonly unknown[];
  /** Those Undo took back, for Redo, the last taken first. */
  undone: readonly unknown[];
  /** Undo gave these back, and nothing was added to them since: from where. */
  given?: Back;
};

type ToolsState = {
  /** By photo: another photo has its own, and this one's waits here. */
  hands: Readonly<Record<string, InHand>>;
  /** By photo: what the next Undo gives back to the hand. */
  backs: Readonly<Record<string, Back>>;
  /** A tool lent for as long as a key is held (Space: the hand). */
  lent: string | null;
  /** Something is dragged on the photo right now. */
  dragging: boolean;
  /**
   * A press is followed, from the moment it is down: what `dragging` says,
   * and a value dragged beside the photo or read there as it moves.
   */
  following: boolean;
  /** The tool each group last had in hand. */
  last: Readonly<Partial<Record<ToolGroup, string>>>;
};

/**
 * The one state of every tool used on the photo: what is in hand, and
 * whether a drag is on. This visit's, never saved and never an edit.
 */
export const useTools = create<ToolsState>(() => ({
  hands: {},
  backs: {},
  lent: null,
  dragging: false,
  following: false,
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

/** What the next Undo gives back to the hand. */
export const backOf = (photoId: string): Back | undefined =>
  useTools.getState().backs[photoId];

/** Keeps what the next Undo gives back; null: nothing, another edit came. */
export const keepBack = (photoId: string, back: Back | null) =>
  useTools.setState(({ backs }) => {
    const { [photoId]: before, ...rest } = backs;
    if (!before && !back) return {};
    return { backs: back ? { ...rest, [photoId]: back } : rest };
  });

/** Whether Undo has something to give back, while rendering. */
export const useHasBack = (photoId: string): boolean =>
  useTools((s) => photoId in s.backs);

/** What Undo gave the hand back and nothing was added to since. */
export const givenBack = (photoId: string): Back | undefined =>
  handOf(photoId).given;

/** Takes the tool in hand again with what was finished or dropped with it. */
export function takeBackUp(photoId: string, back: Back) {
  putDown(photoId);
  put(photoId, {
    tool: back.tool,
    pieces: back.pieces,
    undone: [],
    given: back,
  });
  keepBack(photoId, null);
}

/**
 * What is dropped with a tool that keeps it waits for Undo; what Undo gave
 * back already, and nothing was added to, is let go for good.
 */
function noteDropped(photoId: string, { tool, pieces, given }: InHand) {
  const held = toolOf(tool);
  if (held?.kind !== 'held' || !held.keeps || !pieces.length) return;
  keepBack(photoId, given ? null : { tool, pieces, key: null });
}

/** Whether what waits can be finished as it is. */
const isReady = (photoId: string, tool: HeldTool, pieces: readonly unknown[]) =>
  tool.ready?.(photoId, pieces) !== false;

/**
 * Finishes what waits with a tool that keeps it, still in hand; false when
 * there is nothing, or not enough yet, and it waits on.
 */
export function finishPieces(photoId: string): boolean {
  const { tool: id, pieces } = handOf(photoId);
  const tool = toolOf(id);
  if (tool?.kind !== 'held' || !tool.keeps || !pieces.length) return false;
  if (!isReady(photoId, tool, pieces)) return false;
  put(photoId, { ...EMPTY, tool: id });
  tool.finish?.(photoId, pieces);
  return true;
}

/**
 * Puts down what is in hand: what waits is finished first (nothing done is
 * lost), or dropped when `drop` or the tool says so or it isn't enough to
 * finish.
 */
export function putDown(photoId: string, { drop = false } = {}) {
  const hand = handOf(photoId);
  const { tool: id, pieces } = hand;
  if (id === SELECT) return;
  const tool = toolOf(id);
  // Down before it is told: what it does on the way out finds it gone.
  put(photoId, EMPTY);
  if (tool?.kind !== 'held') return;
  if (pieces.length) {
    if (drop || tool.drops || !isReady(photoId, tool, pieces)) {
      noteDropped(photoId, hand);
    } else tool.finish?.(photoId, pieces);
  }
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
  const { tool, pieces } = handOf(photoId);
  put(photoId, { tool, pieces: [...pieces, piece], undone: [] });
}

/** What waits as something else about all of it is set (how an outline combines): no step of its own. */
export function changePieces(
  photoId: string,
  change: (pieces: readonly unknown[]) => readonly unknown[],
) {
  const hand = handOf(photoId);
  put(photoId, { ...hand, pieces: change(hand.pieces) });
}

/** Everything waiting dropped, the tool still in hand. */
export function dropPieces(photoId: string) {
  const hand = handOf(photoId);
  if (!hand.pieces.length && !hand.undone.length) return;
  noteDropped(photoId, hand);
  put(photoId, { ...EMPTY, tool: hand.tool });
}

/** What waits is made again by Redo: it goes, and is what the next Undo gives back. */
export function returnPieces(photoId: string, back: Back) {
  put(photoId, { ...EMPTY, tool: handOf(photoId).tool });
  keepBack(photoId, back);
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
  keepBack(photoId, null);
  useTools.setState(({ hands }) => {
    if (!hands[photoId]) return {};
    const { [photoId]: _, ...rest } = hands;
    return { hands: rest };
  });
}
