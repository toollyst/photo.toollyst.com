import {
  boxOn,
  flatAt,
  flatWay,
  follow,
  goesFree,
  onScreen,
  panStage,
  stageTurn,
} from '@photo/editor';
import type { Size } from '@photo/engine';

import { feltAs } from '../../model/tools/pen-curve';

export type XY = { x: number; y: number };
/** The keys that say more of a press. */
export type Held = {
  shift: boolean;
  alt: boolean;
  /** ⌘ is held: nothing is landed on. */
  free?: boolean;
};

/** Where the pointer is on the photo, in the picture's pixels, past its edges too. */
export type Where = {
  at: XY;
  keys: Held;
  /** On the screen, as it is with the view upright (`flatAt`). */
  client: XY;
};

/** A press on its way, as `dragOnStage` tells of it. */
export type Moved = Where & {
  /** Every place it went by since it was last told of; none when only a key changed. */
  trail: XY[];
  /** How hard a pen pressed at each of those as the person has it felt (`pen-curve.ts`), 0–1; null for a mouse or a finger. */
  pressed?: number[] | null;
  /** Which way and how far (0 upright, 1 flat) it leaned there; null as well. */
  leans?: XY[] | null;
  /** Gone far enough to be a drag. */
  dragged: boolean;
  /** Space is held: what is drawn moves with the hand. */
  space: boolean;
};

export const keysOf = (event: {
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
}): Held => ({
  shift: event.shiftKey,
  alt: event.altKey,
  free: goesFree(event),
});

/** Which way a pen leans on the photo, and how far: 0 upright, 1 flat. */
export const leanOf = (event: PointerEvent | React.PointerEvent): XY =>
  flatWay(leanSeen(event), stageTurn());

function leanSeen(event: PointerEvent | React.PointerEvent): XY {
  const { altitudeAngle, azimuthAngle, tiltX, tiltY } = event as PointerEvent;
  if (Number.isFinite(altitudeAngle) && altitudeAngle < UPRIGHT) {
    const lean = 1 - altitudeAngle / UPRIGHT;
    return {
      x: lean * Math.cos(azimuthAngle),
      y: lean * Math.sin(azimuthAngle),
    };
  }
  // Some pens and browsers say it by its two tilts alone.
  if (!tiltX && !tiltY) return { x: 0, y: 0 };
  const [x, y] = [tiltX, tiltY].map((tilt) =>
    Math.tan((Math.max(-89, Math.min(89, tilt || 0)) * Math.PI) / 180),
  );
  const far = Math.hypot(x, y);
  const lean = Math.atan(far) / UPRIGHT;
  return { x: (lean * x) / far, y: (lean * y) / far };
}
const UPRIGHT = Math.PI / 2;

/** The pixel of a picture `frame` big, shown in `box`, under a point of the screen. */
export const pixelAt = (box: DOMRect, frame: Size, { x, y }: XY): XY => ({
  x: (x - box.left) * (frame.width / box.width),
  y: (y - box.top) * (frame.height / box.height),
});

/** The photo as shown that a tool's part on the stage is on. */
export const pictureUnder = (part: Element) =>
  part.closest('[data-photo-shown]') ?? part;

/** Nearer the stage's edge than this (CSS px), a drag moves the photo along. */
const EDGE = 24;
/** So fast at the edge itself, in CSS px a second, and up to twice past it. */
const SPEED = 600;

/** How far past the start of the stage's edge zone, 0 before it, 1 at the edge, 2 at the most. */
const into = (distance: number) =>
  Math.min(2, Math.max(0, (EDGE - distance) / EDGE));

/**
 * Follows a press on a tool's part of the stage in the picture's pixels:
 * told anew when the photo moves under the hand (the wheel, a zoom) or ⇧, ⌥
 * or Space changes. Near the stage's edge the photo comes along, as far as
 * there is more of it. Escape, a call and a second finger call it off
 * (`follow`); no edit is made on the way. False when another drag is on.
 */
export function dragOnStage(
  event: React.PointerEvent<HTMLElement>,
  {
    photoId,
    frame,
    slop,
    move,
    end,
  }: {
    photoId: string;
    frame: Size;
    /** How far (CSS px) a press goes before it is a drag. */
    slop: number;
    move: (now: Moved) => void;
    end: (done: boolean) => void;
  },
): boolean {
  const { pointerId } = event;
  const pen = event.pointerType === 'pen';
  /** The last it was pressed: let go of, a pen says none. */
  let pressure = event.pressure || 1;
  let lean = leanOf(event);
  const picture = pictureUnder(event.currentTarget);
  const stage = event.currentTarget.closest('[data-stage]');
  const press = flatAt(event);
  let client = press;
  let keys = keysOf(event);
  let space = false;
  let dragged = false;
  let begun = false;
  let box = boxOn(picture);
  let ticking = 0;

  const tell = (
    places: readonly XY[] = [client],
    presses: readonly number[] = places.map(() => pressure),
    leaned: readonly XY[] = places.map(() => lean),
  ) => {
    box = boxOn(picture);
    const trail = places.map((place) => pixelAt(box, frame, place));
    const at = pixelAt(box, frame, client);
    const pressed = pen ? presses.map(feltAs) : null;
    const leans = pen ? [...leaned] : null;
    move({ at, trail, pressed, leans, keys, client, dragged, space });
  };

  const onPointer = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    const now = flatAt(e);
    const still = now.x === client.x && now.y === client.y;
    client = now;
    keys = keysOf(e);
    dragged ||= Math.hypot(now.x - press.x, now.y - press.y) >= slop;
    // Let go of where it was told of already.
    if (e.type === 'pointerup' && still) return;
    // A fast hand goes by more places than there are frames.
    const coalesced = e.getCoalescedEvents?.() ?? [];
    const all = coalesced.length ? coalesced : [e];
    tell(
      all.map((c) => flatAt(c)),
      all.map((c) => {
        pressure = c.pressure || pressure;
        return pressure;
      }),
      all.map((c) => {
        if (pen) lean = leanOf(c);
        return lean;
      }),
    );
  };

  // Before the hand (Space) and the menu bar (⌥): the keys are the drag's.
  const onKey = (e: KeyboardEvent) => {
    const down = e.type === 'keydown';
    if (e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      if (space === down) return;
      space = down;
    } else if (e.key === 'Shift' || e.key === 'Alt') {
      if (e.key === 'Alt') e.preventDefault();
      keys = keysOf(e);
    } else return;
    tell([]);
  };

  let last = performance.now();
  const tick = (now: number) => {
    ticking = requestAnimationFrame(tick);
    const seconds = Math.min(0.1, (now - last) / 1000);
    last = now;
    const before = box;
    box = boxOn(picture);
    if (dragged && stage) {
      // By the stage's own sides, however the view on it is turned.
      const room = stage.getBoundingClientRect();
      const seen = picture.getBoundingClientRect();
      const [began, now] = [onScreen(press), onScreen(client)];
      // Toward an edge, not where it was pressed near one.
      const pull = (
        [from, to]: readonly [number, number],
        [start, stop]: readonly [number, number],
        [pressed, at]: readonly [number, number],
      ) =>
        from < start && at < pressed
          ? into(at - start)
          : to > stop && at > pressed
            ? -into(stop - at)
            : 0;
      const x = pull(
        [seen.left, seen.right],
        [room.left, room.right],
        [began.x, now.x],
      );
      const y = pull(
        [seen.top, seen.bottom],
        [room.top, room.bottom],
        [began.y, now.y],
      );
      if (x || y) {
        const by = SPEED * seconds;
        panStage(photoId, x * by, y * by);
      }
    }
    const moved =
      box.left !== before.left ||
      box.top !== before.top ||
      box.width !== before.width;
    if (moved && dragged) tell();
  };

  const POINTER = ['pointermove', 'pointerup'] as const;
  const KEYS = ['keydown', 'keyup'] as const;
  for (const type of POINTER) window.addEventListener(type, onPointer, true);
  for (const type of KEYS) window.addEventListener(type, onKey, true);
  const stop = () => {
    cancelAnimationFrame(ticking);
    for (const type of POINTER) {
      window.removeEventListener(type, onPointer, true);
    }
    for (const type of KEYS) window.removeEventListener(type, onKey, true);
  };

  follow(event, {
    // An area is no layer's: none of them going away ends it.
    of: [],
    slop,
    start: () => {
      begun = true;
      ticking = requestAnimationFrame(tick);
      tell();
    },
    move: () => {},
    end: (done) => {
      stop();
      end(done);
    },
  });
  if (!begun) stop();
  return begun;
}
