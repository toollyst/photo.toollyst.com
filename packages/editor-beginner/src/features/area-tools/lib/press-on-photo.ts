import { type By, pushSelection, selectionHolds } from '@photo/editor';
import type { Size } from '@photo/engine';
import {
  dragOnStage,
  keysOf,
  type Moved,
} from '../../../shared/lib/stage/drag-on-stage';
import { dragEdge } from '../../../shared/model/stage/shown-edge';
import type { XY } from './box';
import { KeysHeld } from './keys';

/** Pressed where it isn't known yet whether that is selected: until it is. */
let late: (() => void) | null = null;

/** From one place to another in whole pixels; `straight`: level, upright or at 45°, whichever is nearest. */
export function between(from: XY, to: XY, straight = false): By {
  const [x, y] = [to.x - from.x, to.y - from.y];
  if (!straight) return { x: Math.round(x), y: Math.round(y) };
  const turn = Math.PI / 4;
  const way = Math.round(Math.atan2(y, x) / turn);
  const [dx, dy] = [
    Math.sign(Math.round(Math.cos(way * turn))),
    Math.sign(Math.round(Math.sin(way * turn))),
  ];
  // As far along that way as the hand is: at 45° as many pixels each way.
  const far = Math.round((x * dx + y * dy) / (dx * dx + dy * dy));
  return { x: dx * far || 0, y: dy * far || 0 };
}

/**
 * A press on the photo with an area tool: a drag on what is selected
 * pushes it (`pushes`: when the tool draws a new selection), level, upright
 * or at 45° while ⇧ is pressed anew, any other draws. Whether it is on it may only be told a moment later (the mask is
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
  const keys = new KeysHeld();
  keys.press(keysOf(event), true);
  /** How far it pushes what is selected by now. */
  let by: By = { x: 0, y: 0 };

  const go = (to: Moved) => {
    if (!on) return draw(to);
    if (!to.dragged || !from) return;
    by = between(from, to.at, keys.shaping(to.keys).shift);
    dragEdge({ photoId, ...by });
  };
  const finish = () => {
    if (!now || !from) return;
    if (on && now.dragged) {
      // In one go: the line is where the hand left it, then the selection's.
      pushSelection(photoId, by, { alone: true });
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
