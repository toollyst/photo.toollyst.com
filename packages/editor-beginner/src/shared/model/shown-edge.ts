import type { Affine, Area, Size } from '@photo/engine';
import { create } from 'zustand';

/*
 * The line round what is selected, as the stage shows it: which selection
 * it is round now (what was just drawn stays until then), and how far a
 * hand has pushed it and not let go.
 */

/** A shape just drawn and selected: its own line, until the selection's is there. */
export type JustDrawn = {
  photoId: string;
  /** The selection it made. */
  area: Area;
  /** Its line, in pixels of a picture `frame` big. */
  d: string;
  frame: Size;
};

type ShownEdge = {
  /** By photo: the selection the line on the stage is round. */
  round: Readonly<Record<string, Area | undefined>>;
  /** The selection being dragged, in the picture's pixels; `map`: sized and turned too. */
  dragged: { photoId: string; x: number; y: number; map?: Affine } | null;
  drawn: JustDrawn | null;
  /** The photo what is selected of was moved off, while a tool has it: nothing is where the line is. */
  left: string | null;
};

export const useShownEdge = create<ShownEdge>(() => ({
  round: {},
  dragged: null,
  drawn: null,
  left: null,
}));

export const noteEdge = (photoId: string, area: Area | undefined) => {
  if (useShownEdge.getState().round[photoId] === area) return;
  useShownEdge.setState(({ round }) => ({
    round: { ...round, [photoId]: area },
  }));
};

/** Moves the line with the hand; null: let go, it is where the selection is. */
export const dragEdge = (dragged: ShownEdge['dragged']) =>
  useShownEdge.setState({ dragged });

/** Keeps the line just drawn where it is until the selection it made has its own. */
export const noteDrawn = (drawn: JustDrawn) => useShownEdge.setState({ drawn });

/** What was selected of a photo is moved somewhere else, or null: it is where the line is again. */
export const leaveEdge = (left: ShownEdge['left']) =>
  useShownEdge.setState({ left });
