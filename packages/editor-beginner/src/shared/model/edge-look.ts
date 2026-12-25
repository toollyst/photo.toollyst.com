import { useHeldTool } from '@photo/editor';
import { settings } from '@photo/editor/platform';
import { EDGE_PAINTS, type EdgePaint } from '@photo/engine';
import { create } from 'zustand';

/*
 * How what is selected shows on the photo while its edge is refined: the
 * line round it, or a paint over the photo. Kept on this device, and shown
 * only while the tool is in hand: no part of the photo, nor an edit.
 */

/** The tool that refines the edge of what is selected. */
export const REFINE_TOOL = 'refine-edge';
/** The one that moves, scales and turns the edge itself. */
export const TRANSFORM_TOOL = 'transform-area';

export const EDGE_LOOKS = ['line', ...EDGE_PAINTS] as const;
export type EdgeLookAs = 'line' | EdgePaint;

const KEY = 'toollyst:edge-look';

function kept(): EdgeLookAs {
  try {
    const as = settings().get(KEY);
    return EDGE_LOOKS.find((each) => each === as) ?? 'line';
  } catch {
    // Storage refused: as it starts.
    return 'line';
  }
}

export const useEdgeLook = create<{
  as: EdgeLookAs;
  /** Held down: the edge as it was before anything of it was refined. */
  before: boolean;
}>(() => ({
  as: typeof window === 'undefined' ? 'line' : kept(),
  before: false,
}));

export function setEdgeLook(as: EdgeLookAs) {
  useEdgeLook.setState({ as });
  try {
    settings().set(KEY, as);
  } catch {
    // The device refuses to remember: it lasts until the page goes.
  }
}

/** The next one: F. */
export const nextEdgeLook = () => {
  const { as } = useEdgeLook.getState();
  setEdgeLook(EDGE_LOOKS[(EDGE_LOOKS.indexOf(as) + 1) % EDGE_LOOKS.length]);
};

export const showBefore = (before: boolean) => {
  if (useEdgeLook.getState().before !== before) {
    useEdgeLook.setState({ before });
  }
};

/** How the selection on a photo shows now: as set while its edge is refined, else the line round it. */
export function useShownLook(photoId: string): {
  as: EdgeLookAs;
  before: boolean;
} {
  const refines = useHeldTool(photoId) === REFINE_TOOL;
  const { as, before } = useEdgeLook();
  return refines ? { as, before } : { as: 'line', before: false };
}
