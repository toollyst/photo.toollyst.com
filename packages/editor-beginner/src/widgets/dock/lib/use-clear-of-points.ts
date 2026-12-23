import { usePointDrag } from '@photo/editor';
import { type RefObject, useLayoutEffect, useState } from 'react';

type Box = { left: number; top: number; right: number; bottom: number };

/** Room kept between the bar and the stage's sides, in px. */
const EDGE = 20;
/** How far round a point's middle is kept clear: a finger's half. */
const REACH = 24;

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

/**
 * How far sideways the bar over the dock goes, in px, so it covers none of
 * the places the selected layer lets be dragged on the photo (a light, a
 * center): in the middle, else at the right, else at the left. Looked at
 * as a layer is selected (`what`) and as a drag ends, never while a value
 * changes: a slider doesn't run from the hand on it.
 */
export function useClearOfPoints(
  ref: RefObject<HTMLElement | null>,
  what: string | null,
): number {
  const dragging = usePointDrag((s) => s.dragging);
  const [by, setBy] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another layer has other places
  useLayoutEffect(() => {
    const bar = ref.current;
    const stage = bar?.offsetParent;
    if (!bar || !stage || dragging) return;
    const look = () => {
      const points = [
        ...stage.querySelectorAll('[data-point], [data-point-aim]'),
      ];
      if (!points.length) return setBy(0);
      const room = stage.getBoundingClientRect();
      const top = room.top + bar.offsetTop;
      const { offsetWidth: width, offsetHeight: height } = bar;
      const middle = room.left + (room.width - width) / 2;
      const left = clearWay(
        { width, top, bottom: top + height },
        [middle, room.right - EDGE - width, room.left + EDGE],
        [
          ...points.map((point) => {
            const { x, y, width: w, height: h } = point.getBoundingClientRect();
            const [cx, cy] = [x + w / 2, y + h / 2];
            return {
              left: cx - REACH,
              top: cy - REACH,
              right: cx + REACH,
              bottom: cy + REACH,
            };
          }),
          // The layer stack and the view's bar, in the stage's corners.
          ...[...stage.children]
            .filter((each) => each.matches('nav, [role="toolbar"]'))
            .map((each) => each.getBoundingClientRect()),
        ],
      );
      setBy((left ?? middle) - middle);
    };
    look();
    // The window another size.
    const sizes = new ResizeObserver(look);
    sizes.observe(stage);
    return () => sizes.disconnect();
  }, [ref, what, dragging]);
  return by;
}
