import type { Size } from '@photo/engine';

import type { Moved, XY } from '../../../shared/lib/stage/drag-on-stage';
import type { Over } from '../../../shared/ui/stage/photo-surface';

/** So far (CSS px) before a press goes round something. */
export const SLOP = 4;
/** What is gone round is this many pixels of the screen, or nothing. */
const LEAST = 30;

/** What a press does as it goes on, and once it is let go of. */
export type Hand = { move: (now: Moved) => void; end: (done: boolean) => void };

/** How much a line goes round, by its two ends joined. */
function sizeOf(points: readonly XY[]): number {
  let sum = 0;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  });
  return Math.abs(sum) / 2;
}

/** Goes round something: its line drawn as it goes, `done` told of it (0–1) once it is let go of round enough. */
export function goingRound(
  { px }: Over,
  {
    frame,
    draw,
    done: told,
  }: {
    frame: Size;
    /** The line, in the photo's pixels, as an SVG path; none again with ''. */
    draw: (d: string) => void;
    done: (points: XY[]) => void;
  },
): Hand {
  const points: XY[] = [];
  return {
    move: ({ trail, dragged }) => {
      for (const point of trail) {
        const last = points.at(-1);
        if (!last || Math.hypot(point.x - last.x, point.y - last.y) >= px) {
          points.push(point);
        }
      }
      if (dragged) {
        draw(points.map(({ x, y }, i) => `${i ? 'L' : 'M'}${x} ${y}`).join(''));
      }
    },
    end: (done) => {
      draw('');
      if (!done || sizeOf(points) / px ** 2 < LEAST) return;
      told(
        points.map(({ x, y }) => ({ x: x / frame.width, y: y / frame.height })),
      );
    },
  };
}
