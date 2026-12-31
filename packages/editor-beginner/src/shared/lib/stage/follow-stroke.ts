import type { Size } from '@photo/engine';

import { fingerGone, showUnder } from '../../ui/stage/finger-loupe';
import { dragOnStage, type Held, type Moved, type XY } from './drag-on-stage';
import { goOn, type Way } from './hand-stroke';
import { strokeEnd, strokeEnded } from './stroke-ends';

/** A hand moves this far on the screen, in CSS px, for a point of its way. */
const GAP = 0.75;
/** Pressed on a mark, a drag this far (CSS px) paints. */
const SLOP = 4;

/**
 * Follows a press that paints: `go` has all its way each time it is longer,
 * and where the hand is, `end` whether it is done and painted anything.
 * `marked`: pressed on a mark, it paints only once it is dragged.
 */
export function followStroke(
  event: React.PointerEvent<HTMLElement>,
  {
    photoId,
    frame,
    px,
    scale,
    marked = false,
    joins,
    go,
    end,
  }: {
    photoId: string;
    frame: Size;
    /** How wide the brush is, in pixels of the picture. */
    px: number;
    /** Pixels of the picture to one CSS px. */
    scale: number;
    marked?: boolean;
    /** The brush whose last stroke ⇧ goes on from, straight. */
    joins?: string;
    go: (way: Way, at: XY, keys: Held) => void;
    end: (done: boolean, way: Way | null) => void;
  },
): boolean {
  const finger = event.pointerType === 'touch';
  const way: Way = {
    points: [],
    pressed: event.pointerType === 'pen' ? [] : null,
    leans: event.pointerType === 'pen' ? [] : null,
  };
  const from = joins && event.shiftKey ? strokeEnd(joins, photoId) : null;
  if (from) goOn(way, [from], null, 0);
  /** Where it went before it was a drag. */
  let before: Pick<Moved, 'trail' | 'pressed' | 'leans'> = { trail: [] };
  return dragOnStage(event, {
    photoId,
    frame,
    slop: marked ? SLOP : 0,
    move: ({ at, dragged, client, ...moved }) => {
      const trail = [...before.trail, ...moved.trail];
      const pressed = moved.pressed && [
        ...(before.pressed ?? []),
        ...moved.pressed,
      ];
      const leans = moved.leans && [...(before.leans ?? []), ...moved.leans];
      if (marked && !dragged) {
        before = { trail, pressed, leans };
        return;
      }
      before = { trail: [] };
      const gap = way.points.length > (from ? 1 : 0) ? GAP * scale : 0;
      const next = trail.length ? trail : [at];
      if (!goOn(way, next, pressed ?? null, gap, leans)) return;
      go(way, at, moved.keys);
      if (!finger) return;
      const r = px / 2;
      showUnder(
        { at, client, ...moved, trail, dragged: true, space: false },
        `M${at.x - r} ${at.y}a${r} ${r} 0 1 0 ${px} 0a${r} ${r} 0 1 0 ${-px} 0Z`,
        frame,
      );
    },
    end: (done) => {
      if (finger) fingerGone();
      const last = way.points.at(-1);
      if (joins && done && last) strokeEnded(joins, photoId, last);
      end(done, way.points.length ? way : null);
    },
  });
}
