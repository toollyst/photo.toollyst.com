import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useRef,
} from 'react';
import { stepped } from '../../../shared/lib/look-set';
import { changeLook, useLook } from '../../../shared/model/look';
import { placedNow, screen, toggleZoom, zoomTo } from '../model/screen';
import { CLOSEST, held, type Point } from './view';

/** A press that goes no further than this is a press. */
const STILL = 5;
/** A finger that goes this far across goes to another photo. */
const FLIP = 48;
/** Two presses of a finger this close together are one. */
const TWICE_MS = 320;

type Press = {
  id: string;
  /** Where in the photo's place. */
  at: Point;
  start: Point;
  last: Point;
  moved: boolean;
  touch: boolean;
  /** It was the one marks are for already. */
  wasAt: boolean;
};

/** Which photo's place a point of the page is in, and where in it. */
function placeAt(target: EventTarget | null, x: number, y: number) {
  const element =
    target instanceof Element
      ? target.closest<HTMLElement>('[data-look]')
      : null;
  const id = element?.dataset.look;
  if (!element || !id) return null;
  const box = element.getBoundingClientRect();
  return { id, at: { x: x - box.left, y: y - box.top } };
}

/** Moves what is looked at by CSS px: every photo, or one alone (`only`). */
function pan(id: string, dx: number, dy: number, only: boolean) {
  const { zoom, off } = useLook.getState();
  const now = placedNow(id);
  if (!zoom || !now || !screen.now) return;
  const x = dx / now.width;
  const y = dy / now.height;
  if (only) {
    const own = off[id] ?? { x: 0, y: 0 };
    useLook.setState({ off: { ...off, [id]: { x: own.x - x, y: own.y - y } } });
    return;
  }
  useLook.setState({
    zoom: held(
      { ...zoom, x: zoom.x - x, y: zoom.y - y },
      now.photo,
      now.place,
      screen.now.ratio,
      off[id],
    ),
  });
}

/** What the scale may be: the whole photo at the least. */
function scaleTo(scale: number, at: Point, id: string) {
  const now = placedNow(id);
  if (!now || !screen.now) return;
  const { place, photo } = now;
  const whole = Math.min(
    (place.width * screen.now.ratio) / photo.width,
    (place.height * screen.now.ratio) / photo.height,
  );
  if (scale <= whole * 1.01) zoomTo(null);
  else zoomTo(Math.min(CLOSEST, scale), at, id);
}

/**
 * The mouse and fingers on the photos: a press looks closely at that spot,
 * or whole again; a drag moves every photo together, with ⌥ that one alone;
 * a finger across goes to another photo, two make it larger or smaller.
 */
export function useLookPointer(stage: RefObject<HTMLElement | null>) {
  const press = useRef<Press | null>(null);
  const fingers = useRef(new Map<number, Point>());
  /** Two fingers: how far apart they were, and how close it was looked at. */
  const pinch = useRef<{ apart: number; scale: number; id: string } | null>(
    null,
  );
  const tapped = useRef<{ when: number; at: Point } | null>(null);

  // The wheel, listened to here: React's own can't keep the page from it.
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      const on = placeAt(event.target, event.clientX, event.clientY);
      if (!on) return;
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        const now = placedNow(on.id);
        if (now) {
          scaleTo(now.scale * Math.exp(-event.deltaY / 100), on.at, on.id);
        }
        return;
      }
      pan(on.id, -event.deltaX, -event.deltaY, event.altKey);
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [stage]);

  const middle = () => {
    const [a, b] = [...fingers.current.values()];
    return {
      apart: Math.hypot(a.x - b.x, a.y - b.y),
      at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  };

  return {
    onPointerDown(event: ReactPointerEvent<HTMLElement>) {
      if (event.button !== 0) return;
      const on = placeAt(event.target, event.clientX, event.clientY);
      if (!on) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      const here = { x: event.clientX, y: event.clientY };
      const touch = event.pointerType === 'touch';
      if (touch) fingers.current.set(event.pointerId, here);
      if (fingers.current.size === 2) {
        const now = placedNow(on.id);
        press.current = null;
        if (now) {
          pinch.current = {
            apart: middle().apart,
            scale: now.scale,
            id: on.id,
          };
        }
        return;
      }
      const { set } = useLook.getState();
      const wasAt = set?.at === on.id;
      if (!wasAt) changeLook((now) => ({ ...now, at: on.id }));
      press.current = {
        ...on,
        start: here,
        last: here,
        moved: false,
        touch,
        wasAt,
      };
    },
    onPointerMove(event: ReactPointerEvent<HTMLElement>) {
      const here = { x: event.clientX, y: event.clientY };
      if (fingers.current.has(event.pointerId)) {
        fingers.current.set(event.pointerId, here);
      }
      if (pinch.current && fingers.current.size === 2) {
        const { apart, at } = middle();
        const box = stage.current
          ?.querySelector(`[data-look="${CSS.escape(pinch.current.id)}"]`)
          ?.getBoundingClientRect();
        if (!box) return;
        scaleTo(
          (pinch.current.scale * apart) / Math.max(1, pinch.current.apart),
          { x: at.x - box.left, y: at.y - box.top },
          pinch.current.id,
        );
        return;
      }
      const now = press.current;
      if (!now) return;
      if (
        !now.moved &&
        Math.hypot(here.x - now.start.x, here.y - now.start.y) < STILL
      ) {
        return;
      }
      now.moved = true;
      pan(now.id, here.x - now.last.x, here.y - now.last.y, event.altKey);
      now.last = here;
    },
    onPointerUp(event: ReactPointerEvent<HTMLElement>) {
      fingers.current.delete(event.pointerId);
      if (pinch.current) {
        // The finger left over moves nothing.
        if (!fingers.current.size) pinch.current = null;
        return;
      }
      const now = press.current;
      press.current = null;
      if (!now) return;
      const across = event.clientX - now.start.x;
      if (now.moved) {
        const { zoom } = useLook.getState();
        const down = event.clientY - now.start.y;
        if (
          now.touch &&
          !zoom &&
          Math.abs(across) > FLIP &&
          Math.abs(across) > Math.abs(down)
        ) {
          changeLook((set) => stepped(set, across < 0 ? 1 : -1));
        }
        return;
      }
      if (now.touch) {
        const before = tapped.current;
        const isTwice =
          before &&
          event.timeStamp - before.when < TWICE_MS &&
          Math.hypot(before.at.x - now.at.x, before.at.y - now.at.y) < 40;
        tapped.current = isTwice ? null : { when: event.timeStamp, at: now.at };
        if (isTwice) toggleZoom(now.at, now.id);
        return;
      }
      // The first press on one of several only goes to it.
      if (now.wasAt) toggleZoom(now.at, now.id);
    },
    onPointerCancel(event: ReactPointerEvent<HTMLElement>) {
      fingers.current.delete(event.pointerId);
      if (!fingers.current.size) pinch.current = null;
      press.current = null;
    },
  };
}
