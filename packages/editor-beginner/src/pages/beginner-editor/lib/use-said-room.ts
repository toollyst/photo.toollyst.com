import { heldTool, useTools } from '@photo/editor';
import { useEffect, useLayoutEffect } from 'react';

import { toolChanged } from '../../../shared/model/column';

/** What stands round the stage, in px: its height or width, 0 where there is none. */
export type Room = {
  /** The column on the right. */
  right: number;
  /** The column under the stage. */
  below: number;
  /** What covers the stage's own bottom: the photos' strip, a phone's rows or its sheet. */
  floor: number;
};

/**
 * Says on the page the room round the stage, for what lies over the editor
 * from elsewhere (the AI's scene and its notice): `--editor-column` and
 * `--editor-below` are what the scene stays off, `--editor-floor` how far
 * from the window's bottom the photo's own room ends.
 */
export function useSaidRoom({ right, below, floor }: Room) {
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    const said = {
      '--editor-column': right,
      '--editor-below': below,
      '--editor-floor': below + floor,
    };
    for (const [name, px] of Object.entries(said)) {
      style.setProperty(name, `${px}px`);
    }
    return () => {
      for (const name of Object.keys(said)) style.removeProperty(name);
    };
  }, [right, below, floor]);
}

/** Tells the column when another tool is in hand on the photo. */
export function useToolChanges(photoId: string) {
  useEffect(
    () =>
      useTools.subscribe(() => {
        // Taken for another, one is down for a moment: what is in hand after.
        queueMicrotask(() => toolChanged(heldTool(photoId)));
      }),
    [photoId],
  );
}
