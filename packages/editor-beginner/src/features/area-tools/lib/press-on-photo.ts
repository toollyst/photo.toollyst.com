import { type By, pushSelection, selectionHolds } from '@photo/editor';
import type { Size } from '@photo/engine';

import { dragEdge } from '../../../shared/model/shown-edge';
import type { XY } from './box';
import { dragOnStage, type Moved } from './drag-on-stage';

/** Pressed where it isn't known yet whether that is selected: until it is. */
let late: (() => void) | null = null;

const between = (from: XY, to: XY): By => ({
  x: Math.round(to.x - from.x),
  y: Math.round(to.y - from.y),
});

/**
 * A press on the photo with an area tool: a drag on what is selected
 * pushes it (`pushes`: when the tool draws a new selection), any other
 * draws. Whether it is on it may only be told a moment later (the mask is
 * on its way): the press waits, let go of too, and goes on from there.
 * Nothing, `off` told, when another drag is on.
 */
export function pressOnPhoto(
  event: React.PointerEvent<HTMLElement>,
  {
    photoId,
    frame,
    slop,
    pushes,
    knows = false,
    draw,
    drop,
    off,
  }: {
    photoId: string;
    frame: Size;
    slop: number;
    pushes: boolean;
    /** A press let go of without a drag does the same wherever it is: it never waits. */
    knows?: boolean;
    /** Drawn as the hand goes, from the press on. */
    draw: (now: Moved) => void;
    /** Let go of; `on`: over what is selected (then it was not a drag). */
    drop: (now: Moved, on: boolean) => void;
    /** Called off: what it drew goes. */
    off: () => void;
  },
) {
  late?.();
  late = null;
  let from: XY | null = null;
  let now: Moved | null = null;
  /** Over what is selected; null: not known yet. */
  let on: boolean | null = false;
  let over: 'dropped' | 'off' | null = null;
  const queue: Moved[] = [];

  const go = (to: Moved) => {
    if (!on) draw(to);
    else if (to.dragged && from) dragEdge({ photoId, ...between(from, to.at) });
  };
  const finish = () => {
    if (!now || !from) return;
    if (on && now.dragged) {
      // In one go: the line is where the hand left it, then the selection's.
      pushSelection(photoId, between(from, now.at), { alone: true });
      dragEdge(null);
    } else drop(now, !!on);
  };
  const forget = () => {
    over = 'off';
    off();
  };
  const told = (is: boolean) => {
    if (late === forget) late = null;
    on = is;
    if (over === 'off') return;
    for (const each of queue.splice(0)) go(each);
    if (over) finish();
  };

  const begun = dragOnStage(event, {
    photoId,
    frame,
    slop,
    move: (to) => {
      if (!from) {
        from = to.at;
        const answer = pushes ? selectionHolds(photoId, from) : false;
        on = typeof answer === 'boolean' ? answer : null;
        if (typeof answer !== 'boolean') void answer.then(told);
      }
      now = to;
      if (on === null) queue.push(to);
      else go(to);
    },
    end: (done) => {
      over = done ? 'dropped' : 'off';
      if (!done) {
        if (on) dragEdge(null);
        off();
      } else if (on !== null) finish();
      else if (knows && !now?.dragged) {
        over = 'off';
        finish();
      } else late = forget;
    },
  });
  if (!begun) off();
}
