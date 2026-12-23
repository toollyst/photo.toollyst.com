'use client';

import { cn, useT } from '@photo/editor';
import { type RefObject, useEffect, useRef, useState } from 'react';

/** How much past the marked heading stays in sight, in px. */
const PEEK = 24;

/** Where the tiles start under the row: its height is their scroll padding. */
const topOf = (list: HTMLElement) =>
  list.getBoundingClientRect().top +
  Number.parseFloat(getComputedStyle(list).scrollPaddingTop);

/**
 * The headings of a long tab in one row over its tiles, sideways as far as
 * they go: a press goes to its tiles, and the one being looked at is
 * marked as they scroll.
 */
export function GroupRow({
  groups,
  tiles,
}: {
  groups: { id: string; name: string }[];
  /** What scrolls: its sections carry their group's id (`data-group`). */
  tiles: RefObject<HTMLDivElement | null>;
}) {
  const t = useT();
  const row = useRef<HTMLElement>(null);
  const [current, setCurrent] = useState(groups[0].id);

  useEffect(() => {
    const list = tiles.current;
    if (!list) return;
    const look = () => {
      const top = topOf(list);
      const sections = [...list.querySelectorAll<HTMLElement>('[data-group]')];
      const atEnd = list.scrollTop + list.clientHeight >= list.scrollHeight - 1;
      const passed = sections.filter(
        (section) => section.getBoundingClientRect().top <= top + 24,
      );
      // At the very end, the last ones may be too short to reach the row.
      const at = atEnd && list.scrollTop > 0 ? sections.at(-1) : passed.at(-1);
      setCurrent((at ?? sections[0])?.dataset.group ?? '');
    };
    look();
    list.addEventListener('scroll', look, { passive: true });
    return () => list.removeEventListener('scroll', look);
  }, [tiles]);

  // The marked one stays in sight in the row.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the marked one is the row's
  useEffect(() => {
    const box = row.current;
    const chip = box?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!box || !chip) return;
    // A little of the next one shows: there are more that way.
    const left = chip.offsetLeft - PEEK;
    const right = chip.offsetLeft + chip.offsetWidth + PEEK;
    if (left < box.scrollLeft) box.scrollLeft = left;
    else if (right > box.scrollLeft + box.clientWidth) {
      box.scrollLeft = right - box.clientWidth;
    }
  }, [current]);

  const goTo = (id: string) => {
    const list = tiles.current;
    const section = list?.querySelector(`[data-group="${id}"]`);
    if (!list || !section) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.scrollBy({
      top: section.getBoundingClientRect().top - topOf(list),
      behavior: calm ? 'instant' : 'smooth',
    });
  };

  return (
    <nav
      ref={row}
      aria-label={t('Kinds of filters')}
      className="absolute inset-x-0 top-0 flex gap-1 overflow-x-auto pr-1 scrollbar-none"
    >
      {groups.map(({ id, name }) => (
        <button
          key={id}
          type="button"
          aria-current={id === current ? 'true' : undefined}
          onClick={() => goTo(id)}
          className={cn(
            'h-7 shrink-0 rounded-full px-2.5 text-xs whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-sm:h-11 pointer-coarse:h-11',
            id === current && 'bg-accent text-foreground',
          )}
        >
          {t(name)}
        </button>
      ))}
    </nav>
  );
}
