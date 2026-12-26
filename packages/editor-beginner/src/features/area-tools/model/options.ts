import type { AreaChange } from '@photo/doc';
import { useAimedAt, useMaskHeld, usePieces } from '@photo/editor';
import type { Size } from '@photo/engine';
import { create } from 'zustand';

import type { BoxFit } from '../lib/box';
import type { Piece } from '../lib/outline';

/*
 * How areas are drawn: set once for all five tools, for this visit, and no
 * edit. What the keys held make of it shows for as long as they are.
 */

/** How a box is held to a shape. */
export type Fit = BoxFit['fit'];

type AreaOptions = {
  /** How the next shape changes what is selected. */
  change: AreaChange;
  fit: Fit;
  ratio: Size;
  /** In pixels of the picture. */
  size: Size;
  /** Edges between pixels are half in; else each pixel is in or out. */
  smooth: boolean;
  /** The magnetic lasso's: how far it looks for an edge (% of the shorter side), and how weak a one it takes (% of the strongest). */
  width: number;
  contrast: number;
};

type AreaToolsState = AreaOptions & {
  /** What the keys held say instead of `change`. */
  keyed: AreaChange | null;
  /** What the shape being drawn right now does. */
  drawing: AreaChange | null;
};

export const useAreaTools = create<AreaToolsState>(() => ({
  change: 'replace',
  fit: 'free',
  ratio: { width: 1, height: 1 },
  size: { width: 1080, height: 1080 },
  smooth: true,
  // As an agent's, when it leaves them out.
  width: 1,
  contrast: 10,
  keyed: null,
  drawing: null,
}));

export const setAreaOptions = (options: Partial<AreaOptions>) =>
  useAreaTools.setState(options);

/** How a box is held now, as `boxFrom` takes it. */
export function boxFit(): BoxFit {
  const { fit, ratio, size } = useAreaTools.getState();
  return fit === 'free'
    ? { fit }
    : { fit, ...(fit === 'ratio' ? ratio : size) };
}

/**
 * What a shape drawn now does to what is selected, as the buttons and the
 * pointer show it: an outline being drawn has its own, else the keys held
 * say while something is selected, else the button pressed.
 */
export function useShownChange(photoId: string): AreaChange {
  const own = usePieces<Piece>(photoId)[0]?.change;
  const selected = !!useAimedAt(photoId)?.area;
  const { change, keyed, drawing } = useAreaTools();
  const hold = useMaskHeld(photoId);
  if (hold) return hold.op;
  return own ?? drawing ?? (selected ? keyed : null) ?? change;
}
