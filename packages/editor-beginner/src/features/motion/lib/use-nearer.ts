import { usePlayer } from '@photo/editor';
import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react';

import { useMotion } from '../model/motion';
import { START } from '../ui/lane-line';
import { mostTimes } from './snap';

/**
 * Looked at nearer, a timeline stays where it was under the pointer (⌘ or
 * two fingers on a trackpad), and by its slider where the playhead is.
 */
export function useNearer(
  area: RefObject<HTMLDivElement | null>,
  scale: number,
  fit: number,
) {
  /** The time that stays, and where it is seen, in px from the names. */
  const held = useRef<{ time: number; x: number } | null>(null);
  const was = useRef(scale);
  const now = useRef({ scale, fit });
  useLayoutEffect(() => {
    now.current = { scale, fit };
    const element = area.current;
    const before = was.current;
    was.current = scale;
    if (!element || before === scale) return;
    const { time } = usePlayer.getState();
    const { time: at, x } = held.current ?? {
      time,
      x: START + time * before - element.scrollLeft,
    };
    held.current = null;
    element.scrollLeft = START + at * scale - x;
  }, [scale, fit, area]);
  useEffect(() => {
    const element = area.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const { scale: from, fit: least } = now.current;
      const next = Math.min(
        least * mostTimes(least),
        Math.max(least, from * 1.01 ** -event.deltaY),
      );
      if (next === from) return;
      const names = element.querySelector('[data-row-name]')?.clientWidth ?? 0;
      const x = event.clientX - element.getBoundingClientRect().left - names;
      held.current = { time: (element.scrollLeft + x - START) / from, x };
      useMotion.setState({ scale: next });
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [area]);
}
