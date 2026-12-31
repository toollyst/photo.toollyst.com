import { fromMap, placesUnder, pullMap, zoomMap } from '@photo/doc';
import {
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  useEffect,
  useRef,
} from 'react';

import { useMap, viewMap } from '../../../shared/model/map';
import type { Dot } from './draw';

/** Moved less than this it was a press, in px. */
const STILL = 5;
/** How near a press is to a dot, in px, for a mouse and for a finger. */
const REACH = { mouse: 9, finger: 22 };
/** How far an arrow pulls the map, in px. */
const PULL = 80;

const ARROWS: Record<string, { x: number; y: number }> = {
  ArrowLeft: { x: PULL, y: 0 },
  ArrowRight: { x: -PULL, y: 0 },
  ArrowUp: { x: 0, y: PULL },
  ArrowDown: { x: 0, y: -PULL },
};

type At = { x: number; y: number };

/**
 * The hand on the map: pulled by one finger or the mouse, nearer and further
 * by two fingers, the wheel or two presses, and all of it by keys. A press
 * puts photos there when that is asked for, else takes the photos under it.
 */
export function useMapHand(
  element: RefObject<HTMLElement | null>,
  dots: readonly Dot[],
  {
    onPut,
    onDots,
    onAll,
  }: {
    /** Photos are put at a point of the map. */
    onPut: (at: At) => void;
    onDots: (ids: string[]) => void;
    /** Shows every photo. */
    onAll: () => void;
  },
) {
  const hands = useRef(new Map<number, At>());
  /** Where one began, and whether it has gone from there. */
  const from = useRef<{ at: At; isMoved: boolean } | null>(null);

  const pointOf = (event: { clientX: number; clientY: number }): At => {
    const box = element.current?.getBoundingClientRect();
    return {
      x: event.clientX - (box?.left ?? 0),
      y: event.clientY - (box?.top ?? 0),
    };
  };

  // The page never scrolls or grows under it: React's own wheel can't say so.
  useEffect(() => {
    const map = element.current;
    if (!map) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const { view, size } = useMap.getState();
      if (!view) return;
      const lines = event.deltaMode === 1 ? 16 : 1;
      // Two fingers apart on a trackpad come as small turns with Ctrl.
      const speed = event.ctrlKey ? 0.012 : 0.0025;
      const box = map.getBoundingClientRect();
      viewMap(
        zoomMap(view, size, view.zoom - event.deltaY * lines * speed, {
          x: event.clientX - box.left,
          y: event.clientY - box.top,
        }),
      );
    };
    map.addEventListener('wheel', onWheel, { passive: false });
    return () => map.removeEventListener('wheel', onWheel);
  }, [element]);

  const press = (at: At, isFinger: boolean) => {
    const { view, size, placing } = useMap.getState();
    if (!view) return;
    if (placing) {
      onPut(at);
      return;
    }
    const under = placesUnder(
      view,
      size,
      dots.map(({ place }) => place),
      at,
      isFinger ? REACH.finger : REACH.mouse,
    );
    if (under.length) onDots(under.map((index) => dots[index].id));
  };

  const letGo = (event: PointerEvent) => {
    hands.current.delete(event.pointerId);
    if (!hands.current.size) from.current = null;
  };

  return {
    onPointerDown: (event: PointerEvent) => {
      if (event.button !== 0 || event.target !== event.currentTarget) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      const at = pointOf(event);
      hands.current.set(event.pointerId, at);
      // A second finger: neither of them presses.
      from.current = { at, isMoved: hands.current.size > 1 };
    },
    onPointerMove: (event: PointerEvent) => {
      const before = hands.current.get(event.pointerId);
      const start = from.current;
      const { view, size } = useMap.getState();
      if (!before || !start || !view) return;
      const at = pointOf(event);
      if (!start.isMoved) {
        if (Math.hypot(at.x - start.at.x, at.y - start.at.y) < STILL) return;
        start.isMoved = true;
      }
      const other = [...hands.current].find(
        ([id]) => id !== event.pointerId,
      )?.[1];
      hands.current.set(event.pointerId, at);
      if (!other) {
        viewMap(
          pullMap(view, size, { x: at.x - before.x, y: at.y - before.y }),
        );
        return;
      }
      const middle = { x: (at.x + other.x) / 2, y: (at.y + other.y) / 2 };
      const was = Math.hypot(before.x - other.x, before.y - other.y);
      const is = Math.hypot(at.x - other.x, at.y - other.y);
      viewMap(
        zoomMap(
          pullMap(view, size, {
            x: (at.x - before.x) / 2,
            y: (at.y - before.y) / 2,
          }),
          size,
          view.zoom + Math.log2(Math.max(1, is) / Math.max(1, was)),
          middle,
        ),
      );
    },
    onPointerUp: (event: PointerEvent) => {
      const start = from.current;
      const isPress =
        !!start && !start.isMoved && hands.current.has(event.pointerId);
      letGo(event);
      if (isPress) press(pointOf(event), event.pointerType === 'touch');
    },
    onPointerCancel: letGo,
    onDoubleClick: (event: React.MouseEvent) => {
      const { view, size, placing } = useMap.getState();
      if (!view || placing || event.target !== event.currentTarget) return;
      viewMap(zoomMap(view, size, view.zoom + 1, pointOf(event)));
    },
    onKeyDown: (event: KeyboardEvent) => {
      const { view, size, placing } = useMap.getState();
      if (!view || event.target !== event.currentTarget) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const pull = ARROWS[event.key];
      if (pull) viewMap(pullMap(view, size, pull));
      else if (event.key === '+' || event.key === '=') {
        viewMap(zoomMap(view, size, view.zoom + 1));
      } else if (event.key === '-') {
        viewMap(zoomMap(view, size, view.zoom - 1));
      } else if (event.key === '0') onAll();
      else if (event.key === 'Enter') {
        press({ x: size.width / 2, y: size.height / 2 }, true);
      } else if (event.key === 'Escape' && placing) {
        useMap.setState({ placing: false });
      } else return;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}

/** The place under a point of the window, when that is on the map. */
export function placeUnder(
  element: HTMLElement | null,
  { x, y }: At,
): ReturnType<typeof fromMap> | null {
  const { view, size } = useMap.getState();
  const box = element?.getBoundingClientRect();
  if (!box || !view) return null;
  if (x < box.left || x > box.right || y < box.top || y > box.bottom) {
    return null;
  }
  return fromMap(view, size, { x: x - box.left, y: y - box.top });
}
