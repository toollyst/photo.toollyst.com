import { usePointDrag } from '@photo/editor';
import { type RefObject, useLayoutEffect, useState } from 'react';

type Box = { left: number; top: number; right: number; bottom: number };

/** Room kept between the bar and the stage's sides, in px. */
const EDGE = 20;
/** How far round a point's middle is kept clear: a finger's half. */
const REACH = 24;
/** The least height the bar is left with: its name and a setting. */
const LEAST = 160;

/** The first of `ways` (a bar's left edges) where it meets none of `boxes`. */
export function clearWay(
  bar: { width: number; top: number; bottom: number },
  ways: readonly number[],
  boxes: readonly Box[],
): number | undefined {
  return ways.find((left) =>
    boxes.every(
      (box) =>
        box.right <= left ||
        box.left >= left + bar.width ||
        box.bottom <= bar.top ||
        box.top >= bar.bottom,
    ),
  );
}

/** How far sideways the bar goes, and the most height it takes, in px. */
export type ClearPlace = { by: number; most?: number };

const MIDDLE: ClearPlace = { by: 0 };

/**
 * Where the bar over the dock goes so it covers none of the places the
 * selected layer lets be dragged on the photo (a light, a center): in the
 * middle, else at the right, else at the left; with no way aside (a phone,
 * where it is as wide as the screen), as low as the lowest of them, its
 * settings scrolling. Looked at as a layer is selected (`what`) and as a
 * drag ends, never while a value changes: a slider doesn't run from the
 * hand on it.
 */
export function useClearOfPoints(
  ref: RefObject<HTMLElement | null>,
  what: string | null,
  aside: boolean,
): ClearPlace {
  const dragging = usePointDrag((s) => s.dragging);
  const [place, setPlace] = useState(MIDDLE);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another layer has other places
  useLayoutEffect(() => {
    const bar = ref.current;
    const stage = bar?.offsetParent;
    if (!bar || !stage || dragging) return;
    const look = () => {
      const points = [
        ...stage.querySelectorAll('[data-point], [data-point-aim]'),
      ];
      if (!points.length) return setPlace(MIDDLE);
      const room = stage.getBoundingClientRect();
      const top = room.top + bar.offsetTop;
      const { offsetWidth: width, offsetHeight: height } = bar;
      const bottom = top + height;
      const middle = room.left + (room.width - width) / 2;
      const kept = points.map((point) => {
        const { x, y, width: w, height: h } = point.getBoundingClientRect();
        const [cx, cy] = [x + w / 2, y + h / 2];
        return {
          left: cx - REACH,
          top: cy - REACH,
          right: cx + REACH,
          bottom: cy + REACH,
        };
      });
      const left = clearWay(
        { width, top, bottom },
        aside ? [middle, room.right - EDGE - width, room.left + EDGE] : [],
        [
          ...kept,
          // The layer stack and the view's bar, in the stage's corners.
          ...[...stage.children]
            .filter((each) => each.matches('nav, [role="toolbar"]'))
            .map((each) => each.getBoundingClientRect()),
        ],
      );
      const lowest = Math.max(...kept.map((each) => each.bottom));
      setPlace(
        left === undefined
          ? { by: 0, most: Math.max(LEAST, bottom - lowest) }
          : { by: left - middle },
      );
    };
    look();
    // The window another size.
    const sizes = new ResizeObserver(look);
    sizes.observe(stage);
    return () => sizes.disconnect();
  }, [ref, what, dragging, aside]);
  return place;
}
