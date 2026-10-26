import { type RefObject, useEffect, useState } from 'react';

import { BESIDE, lineOf } from './step-line';

/**
 * The room the steps leave after their last card, so that card too can
 * cross the line as the others do with the picture still held in place:
 * with its end on the line, from there to where the picture's band ends
 * (beside the cards from a computer's width, the window's end over them),
 * less what is already under the card. Room, not more to read; none until
 * the page is measured. Measured against the window with a phone's bars
 * shown (`svh`), so the room holds still as they fold away on a scroll.
 */
export function useEndRoom({
  section,
  list,
  band,
}: {
  section: RefObject<HTMLElement | null>;
  list: RefObject<HTMLElement | null>;
  band: RefObject<HTMLElement | null>;
}): number {
  const [room, setRoom] = useState(0);
  useEffect(() => {
    // The window's height with a phone's bars shown, as CSS has it.
    const probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;top:0;height:100svh;width:0;visibility:hidden;pointer-events:none';
    document.body.append(probe);
    const measure = () => {
      const card = list.current?.lastElementChild;
      if (!section.current || !band.current || !card) return;
      const box = card.getBoundingClientRect();
      // The section's end the band stays in, without the room left before.
      const end =
        section.current.getBoundingClientRect().bottom -
        parseFloat(getComputedStyle(section.current).paddingBottom) -
        (section.current.querySelector<HTMLElement>('[data-end-room]')
          ?.offsetHeight ?? 0);
      const height = probe.offsetHeight;
      const held = matchMedia(BESIDE).matches
        ? parseFloat(getComputedStyle(band.current).top) +
          band.current.offsetHeight
        : height;
      const under = end - box.bottom;
      setRoom(
        Math.max(0, Math.ceil(held - lineOf(band.current, height) - under)),
      );
    };
    measure();
    const resized = new ResizeObserver(measure);
    if (list.current) resized.observe(list.current);
    if (band.current) resized.observe(band.current);
    addEventListener('resize', measure);
    return () => {
      resized.disconnect();
      removeEventListener('resize', measure);
      probe.remove();
    };
  }, [section, list, band]);
  return room;
}
