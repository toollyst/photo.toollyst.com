import type { Area } from '@photo/engine';
import { create } from 'zustand';

/*
 * The line round what is selected, as the stage shows it: which selection
 * it is round now (what was just drawn stays until then), and how far a
 * hand has pushed it and not let go.
 */

type ShownEdge = {
  /** By photo: the selection the line on the stage is round. */
  round: Readonly<Record<string, Area | undefined>>;
  /** The selection being dragged, in the picture's pixels. */
  dragged: { photoId: string; x: number; y: number } | null;
};

export const useShownEdge = create<ShownEdge>(() => ({
  round: {},
  dragged: null,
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
