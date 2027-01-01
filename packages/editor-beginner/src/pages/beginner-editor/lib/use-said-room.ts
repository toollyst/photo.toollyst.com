import { heldTool, useTools } from '@photo/editor';
import { useEffect, useLayoutEffect } from 'react';

import { toolChanged } from '../../../shared/model/column';

/** What stands round the stage, in px: its height or width, 0 where there is none. */
export type Room = {
  /** The column on the right. */
  right: number;
  /** Another photo beside the one worked on, on its left. */
  left?: number;
  /** The column under the stage. */
  below: number;
  /** What covers the stage's own bottom: the photos' strip, a phone's rows or its sheet. */
  floor: number;
};

/** Half the dock's length, and how far from the window's bottom its top is. */
const DOCK = { half: 194, top: 82 };
/** The room at each end of a toast beside the dock, and the least one is wide. */
const APART = 14;
const LEAST = 252;

/**
 * Says on the page the room round the stage, for what lies over the editor
 * from elsewhere (the AI's scene and its notice): `--editor-column` and
 * `--editor-below` are what the scene stays off, `--editor-floor` how far
 * from the window's bottom the photo's own room ends. What is said of a
 * photo (the toasts) stands `--editor-said` from the bottom and is
 * `--editor-said-width` wide: beside the dock, clear of every button; over
 * it where there is no room. What it covers of the photo is still pressed
 * (`--editor-said-press`).
 */
export function useSaidRoom(
  { right, left = 0, below, floor }: Room,
  { width, phone }: { width: number; phone: boolean },
) {
  const beside = (width - right - left) / 2 - DOCK.half - 2 * APART;
  const isBeside = !phone && beside >= LEAST;
  const said = below + floor + (phone ? 8 : isBeside ? 16 : DOCK.top);
  const wide = Math.min(384, isBeside ? beside : 384);
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    const says = {
      '--editor-column': `${right}px`,
      '--editor-below': `${below}px`,
      '--editor-floor': `${below + floor}px`,
      '--editor-said': `${said}px`,
      '--editor-said-width': `${wide}px`,
      '--editor-said-press': 'none',
    };
    for (const [name, value] of Object.entries(says)) {
      style.setProperty(name, value);
    }
    return () => {
      for (const name of Object.keys(says)) style.removeProperty(name);
    };
  }, [right, below, floor, said, wide]);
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
