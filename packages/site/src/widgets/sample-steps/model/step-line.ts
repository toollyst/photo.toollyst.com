import { type RefObject, useEffect, useEffectEvent, useRef } from 'react';

/** Where the picture stands beside the cards (Tailwind's `lg`). */
export const BESIDE = '(min-width: 64rem)';

/** The longest a smooth scroll to a card takes (on a busy page, longer). */
const LONGEST = 1200;
/** How long a window that has not moved is still. */
const QUIET = 150;

/** Inputs that are a person's own: a scroll they make, a press. */
const PERSON = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;

/**
 * The window's height with a phone's bars shown (`svh`), which holds still
 * as they fold away on a scroll.
 */
export const shownHeight = () => {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;top:0;height:100svh;width:0;visibility:hidden;pointer-events:none';
  document.body.append(probe);
  const height = probe.offsetHeight;
  probe.remove();
  return height;
};

/**
 * The line the steps cross, from the window's top: the middle of what the
 * band leaves (on a tablet and a phone the band is over the cards; from a
 * computer's width it is beside them, and the line is the window's middle),
 * in the window with a phone's bars shown, so it and the room after the
 * last card (`useEndRoom`) agree as the bars fold away.
 */
export const lineOf = (band: HTMLElement | null, height = shownHeight()) => {
  const over = band && !matchMedia(BESIDE).matches ? band.offsetHeight : 0;
  return over + (height - over) / 2;
};

/** The cards of a list: each of its children is a step's card. */
const cardsOf = (list: RefObject<HTMLElement | null>) => [
  ...(list.current?.children ?? []),
];

/**
 * The scroll leads the steps: the card on the line is the step, before the
 * cards the finished one (`last`), past them the last; between two cards
 * the one before stays. Watched with an IntersectionObserver on a one-pixel
 * line (the list and each card), so a scroll reads no layout. `bring`
 * scrolls a card to the line (smoothly, at once with less motion) and the
 * line says nothing until it gets there, so the steps on the way don't
 * flicker by; a person's own scroll or press (`onPerson`) takes over at
 * once. Once a scroll comes to rest, `onRest`.
 */
export function useStepLine({
  list,
  band,
  last,
  onStep,
  onPerson,
  onRest,
}: {
  /** The cards' list: each of its children is a step's card. */
  list: RefObject<HTMLElement | null>;
  band: RefObject<HTMLElement | null>;
  last: number;
  onStep: (index: number) => void;
  onPerson: () => void;
  onRest: () => void;
}) {
  // What is on the line now: the list, and the card there if any.
  const on = useRef(new Set<Element>());
  // Where a card brought is going, while it goes.
  const going = useRef<{ top: number; person: boolean } | null>(null);
  // The longest a card brought may take to get there.
  const late = useRef<ReturnType<typeof setTimeout>>(undefined);

  const pick = useEffectEvent(() => {
    if (going.current) return;
    // Off the list (a scroll may leap it whole), the finished picture.
    if (!list.current || !on.current.has(list.current)) return onStep(last);
    const at = cardsOf(list).findIndex((card) => on.current.has(card));
    if (at >= 0) onStep(at);
  });
  /** The card brought is there (or as far as it got): the line says again. */
  const arrive = useEffectEvent(() => {
    clearTimeout(late.current);
    going.current = null;
    pick();
  });
  const rest = useEffectEvent(() => onRest());
  const person = useEffectEvent(() => {
    if (going.current) going.current.person = true;
    onPerson();
  });

  useEffect(() => {
    let observer: IntersectionObserver | undefined;
    const watch = () => {
      observer?.disconnect();
      const line = Math.round(lineOf(band.current));
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries)
            if (entry.isIntersecting) on.current.add(entry.target);
            else on.current.delete(entry.target);
          pick();
        },
        {
          rootMargin: `-${line}px 0px -${Math.max(0, innerHeight - line - 1)}px 0px`,
        },
      );
      on.current.clear();
      if (list.current) observer.observe(list.current);
      for (const card of cardsOf(list)) observer.observe(card);
    };
    watch();
    const resized = new ResizeObserver(watch);
    if (band.current) resized.observe(band.current);
    addEventListener('resize', watch);

    // A card brought is there once the scroll ends at it, or once a person
    // has scrolled or pressed on the way (where they stop, the line says);
    // `bring`'s own timer sees to a scroll something else cut short.
    let quiet: ReturnType<typeof setTimeout> | undefined;
    let frame = 0;
    const ended = () => {
      const to = going.current;
      if (to && Math.abs(scrollY - to.top) > 2 && !to.person) return;
      if (to) arrive();
      // At rest once the line has said where (its report comes a frame on).
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(rest);
      });
    };
    // Without the scroll's end (an older Safari), a scroll gone still.
    const scrolled = () => {
      clearTimeout(quiet);
      quiet = setTimeout(ended, QUIET);
    };
    const ends = 'onscrollend' in window;
    if (ends) addEventListener('scrollend', ended);
    else addEventListener('scroll', scrolled, { passive: true });
    for (const type of PERSON)
      addEventListener(type, person, { capture: true, passive: true });
    return () => {
      observer?.disconnect();
      resized.disconnect();
      removeEventListener('resize', watch);
      clearTimeout(quiet);
      clearTimeout(late.current);
      cancelAnimationFrame(frame);
      if (ends) removeEventListener('scrollend', ended);
      else removeEventListener('scroll', scrolled);
      for (const type of PERSON)
        removeEventListener(type, person, { capture: true });
    };
  }, [band, list]);

  /**
   * Scrolls card `index` to the line. A scroll on its way elsewhere stops
   * first, even when the card is already there.
   */
  return (index: number) => {
    const card = cardsOf(list)[index];
    if (!card) return;
    const box = card.getBoundingClientRect();
    const most = document.documentElement.scrollHeight - innerHeight;
    const top = Math.max(
      0,
      Math.min(most, scrollY + box.top + box.height / 2 - lineOf(band.current)),
    );
    clearTimeout(late.current);
    // At once (or already there) there is no way between to quiet.
    const still =
      Math.abs(top - scrollY) < 1 ||
      matchMedia('(prefers-reduced-motion: reduce)').matches;
    going.current = still ? null : { top, person: false };
    scrollTo({ top, behavior: still ? 'instant' : 'smooth' });
    if (still) return;
    // Past the longest a scroll takes, it is there once the window is still.
    const stillSince = (from: number) => {
      late.current = setTimeout(
        () => (scrollY === from ? arrive() : stillSince(scrollY)),
        QUIET,
      );
    };
    late.current = setTimeout(() => stillSince(scrollY), LONGEST);
  };
}
