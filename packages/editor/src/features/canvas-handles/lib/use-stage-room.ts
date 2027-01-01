import type { Size } from '@photo/engine';
import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
} from 'react';
import { boxOn } from '../../../shared/lib/stage-turn';

/** The picture's box on the stage, in CSS pixels, and what of the stage is seen round it, from the box's own corner. */
export type StageRoom = Size & {
  room: { left: number; top: number; right: number; bottom: number };
};

const same = (a: StageRoom | null, b: StageRoom) =>
  !!a &&
  a.width === b.width &&
  a.height === b.height &&
  a.room.left === b.room.left &&
  a.room.top === b.room.top &&
  a.room.right === b.room.right &&
  a.room.bottom === b.room.bottom;

/**
 * Where the picture's box is on its stage: known before the first paint,
 * and again as either changes size or the picture moves (`view`: whatever
 * is another then).
 */
export function useStageRoom(
  area: RefObject<HTMLElement | null>,
  view: unknown,
): StageRoom | null {
  const [at, setAt] = useState<StageRoom | null>(null);
  const measure = useCallback(() => {
    const element = area.current;
    if (!element) return;
    const box = boxOn(element);
    const stage = boxOn(element.closest('[data-stage]') ?? element);
    const next = {
      width: box.width,
      height: box.height,
      room: {
        left: stage.left - box.left,
        top: stage.top - box.top,
        right: stage.right - box.left,
        bottom: stage.bottom - box.top,
      },
    };
    setAt((now) => (same(now, next) ? now : next));
  }, [area]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again as the picture moves
  useLayoutEffect(measure, [measure, view]);
  useEffect(() => {
    const element = area.current;
    if (!element) return;
    const sizes = new ResizeObserver(measure);
    sizes.observe(element);
    const stage = element.closest('[data-stage]');
    if (stage) sizes.observe(stage);
    return () => sizes.disconnect();
  }, [area, measure]);
  return at;
}
