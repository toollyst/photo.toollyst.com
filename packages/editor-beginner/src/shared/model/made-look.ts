import type { Outline } from '@photo/engine';
import { create } from 'zustand';

import { pathD } from '../lib/path-svg';

export type MadeLook = {
  photoId: string;
  /** What would make it. */
  by: string;
  /** Its lines, and those that close: what is inside them is lit. Empty when nothing would be made. */
  d: string;
  lit: string;
  /** How many points it has. */
  points: number;
};

/** What shapes would be made into, outlined on the photo before they are; null: nothing is looked at. */
export const useMadeLook = create<{ look: MadeLook | null }>(() => ({
  look: null,
}));

let asked = 0;
let working = false;
let next: (() => Promise<void>) | null = null;

/** One at a time, and of those that wait only the last: a value dragged never piles them up. */
async function work() {
  if (working) return;
  working = true;
  while (next) {
    const now = next;
    next = null;
    await now();
    // The window's own presses and frames come first.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  working = false;
}

/** Looks at what `make` gives, by `by`. */
export function lookAtMade(
  photoId: string,
  by: string,
  make: () => Promise<Outline[] | null>,
) {
  const own = ++asked;
  next = async () => {
    try {
      const paths = ((await make()) ?? []).map(({ path }) => path);
      if (own < asked && !next) return;
      const lines = paths.flat();
      useMadeLook.setState({
        look: {
          photoId,
          by,
          d: pathD(lines),
          lit: paths
            .filter((path) => path.every(({ closed }) => closed))
            .map(pathD)
            .join(''),
          points: lines.reduce((sum, { points }) => sum + points.length, 0),
        },
      });
    } catch {
      // Without the shape tools it is told as it is pressed.
    }
  };
  void work();
}

export function lookAway() {
  asked++;
  next = null;
  if (useMadeLook.getState().look) useMadeLook.setState({ look: null });
}
