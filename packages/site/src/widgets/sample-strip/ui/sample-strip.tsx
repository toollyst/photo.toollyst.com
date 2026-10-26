'use client';

import { useLocalePath, useT } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import {
  type CSSProperties,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';

import { type Sample, SampleCard, samplePath } from '../../../entities/sample';

type Side = 'start' | 'end';

/** How near an end the mouse comes before that end's button shows. */
const REACH = 160;

/**
 * More samples of a chapter in a row that scrolls sideways, each card as
 * tall as the others and as wide as its picture's shape. No scrollbar: a
 * mouse near either end shows a button that moves the row that way (when
 * there is more that way); fingers swipe it. The row runs to both edges of
 * the window (the page's `@container`) and starts where the page's content
 * does, so scrolled cards show out to the window's edges. Its cards rise in
 * one after another as it scrolls in (`site-strip`, the home page's CSS).
 */
export function SampleStrip({ samples }: { samples: readonly Sample[] }) {
  const t = useT();
  const path = useLocalePath();
  const row = useRef<HTMLUListElement>(null);
  const [near, setNear] = useState<Side | null>(null);
  const [room, setRoom] = useState({ start: false, end: false });

  useEffect(() => {
    const list = row.current;
    if (!list) return;
    const measure = () =>
      setRoom({
        start: list.scrollLeft > 1,
        end: list.scrollLeft + list.clientWidth < list.scrollWidth - 1,
      });
    measure();
    list.addEventListener('scroll', measure, { passive: true });
    const resized = new ResizeObserver(measure);
    resized.observe(list);
    return () => {
      list.removeEventListener('scroll', measure);
      resized.disconnect();
    };
  }, []);

  const follow = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse') return;
    const box = event.currentTarget.getBoundingClientRect();
    const reach = Math.min(REACH, box.width / 4);
    const x = event.clientX - box.left;
    setNear(x < reach ? 'start' : x > box.width - reach ? 'end' : null);
  };

  const move = (side: Side) => {
    const list = row.current;
    if (!list) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.scrollBy({
      left: (side === 'start' ? -1 : 1) * list.clientWidth * 0.8,
      behavior: still ? 'auto' : 'smooth',
    });
  };

  const button = (side: Side) => {
    const Icon = side === 'start' ? ChevronLeftIcon : ChevronRightIcon;
    const shown = near === side && room[side];
    return (
      <button
        type="button"
        tabIndex={room[side] ? 0 : -1}
        onClick={() => move(side)}
        aria-label={
          side === 'start' ? t('Previous samples') : t('Next samples')
        }
        className={cn(
          'absolute top-[calc(var(--strip-h)/2)] grid size-11 -translate-y-1/2 place-items-center rounded-full border bg-background/85 shadow-lg backdrop-blur outline-none transition-opacity hover:bg-background focus-visible:ring-2 focus-visible:ring-ring/40 pointer-coarse:hidden motion-reduce:transition-none',
          side === 'start' ? 'left-3 lg:left-5' : 'right-3 lg:right-5',
          shown
            ? 'opacity-100'
            : 'pointer-events-none opacity-0 focus-visible:pointer-events-auto focus-visible:opacity-100',
        )}
      >
        <Icon aria-hidden className="size-5" />
      </button>
    );
  };

  return (
    <div
      data-bleed
      onPointerMove={follow}
      onPointerLeave={() => setNear(null)}
      className="site-strip relative -mx-(--gutter) [--gutter:calc(max(0px,(100cqw_-_var(--container-6xl))/2)_+_1rem)] [--strip-h:15rem] sm:[--strip-h:19rem] lg:[--gutter:calc(max(0px,(100cqw_-_var(--container-6xl))/2)_+_2rem)]"
    >
      {/* Room above and below (`py`, given back by `-my`) for a lifted card
          and its shadow: a row that scrolls sideways clips up and down too. */}
      <ul
        ref={row}
        aria-label={t('More samples')}
        className="-my-6 flex snap-x snap-mandatory scroll-px-(--gutter) gap-5 overflow-x-auto px-(--gutter) py-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {samples.map((sample, index) => (
          <li
            key={sample.id}
            className="site-strip-card shrink-0 snap-start"
            style={
              {
                '--i': index,
                width: `min(calc(var(--strip-h) * ${sample.width / sample.height}), 82vw)`,
              } as CSSProperties
            }
          >
            <SampleCard sample={sample} href={path(samplePath(sample))} />
          </li>
        ))}
      </ul>
      {button('start')}
      {button('end')}
    </div>
  );
}
