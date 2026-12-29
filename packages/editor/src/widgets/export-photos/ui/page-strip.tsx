'use client';

import { memo, useEffect, useRef, useState } from 'react';

import type { PageMaker } from '../../../features/print-photos';
import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { PageCanvas } from '../../../shared/ui/page-canvas';
import type { PageView } from '../model/page-kinds';
import { afterLarge, letGoSoon } from './use-pages';

/** One small page at a time, those on the screen alone. */
let line: Promise<unknown> = Promise.resolve();

/** Small pages wait for a value that is still moving. */
const SETTLE_MS = 350;

const Thumb = memo(function Thumb({
  page,
  maker,
}: {
  page: PageView;
  maker: PageMaker | null;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [isSeen, setSeen] = useState(false);
  const [picture, setPicture] = useState<ImageBitmap | null>(null);
  useEffect(() => {
    const at = ref.current;
    if (!at) return;
    const seen = new IntersectionObserver(
      ([entry]) => setSeen(entry.isIntersecting),
      { rootMargin: '0px 200px' },
    );
    seen.observe(at);
    return () => seen.disconnect();
  }, []);
  useEffect(() => {
    if (!isSeen || !maker) return;
    const over = new AbortController();
    const timer = setTimeout(() => {
      line = line.then(async () => {
        await afterLarge();
        if (over.signal.aborted) return;
        const drawn = await maker
          .draw(page, (on) => on.picture(), over.signal)
          .catch(() => null);
        if (over.signal.aborted) return drawn?.close();
        if (!drawn) return;
        setPicture((before) => {
          letGoSoon(before);
          return drawn;
        });
      });
    }, SETTLE_MS);
    return () => {
      over.abort();
      clearTimeout(timer);
    };
  }, [page, maker, isSeen]);
  const scale = 56 / page.height;
  return (
    <span
      ref={ref}
      className="block overflow-hidden rounded-xs bg-white shadow-xs ring-1 ring-border"
      style={{ width: page.width * scale, height: 56 }}
    >
      <PageCanvas picture={picture} className="size-full" />
    </span>
  );
});

/** The pages in a row under the one looked at: a press looks at another, a photo is dropped on one. */
export function PageStrip({
  pages,
  maker,
  at,
  onAt,
  nameOf,
}: {
  pages: readonly PageView[];
  maker: PageMaker | null;
  at: number;
  onAt: (index: number) => void;
  nameOf: (index: number) => string;
}) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current
      ?.querySelector(`[data-page-thumb="${at}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [at]);
  return (
    <div
      ref={ref}
      role="listbox"
      aria-label={t('Pages')}
      aria-orientation="horizontal"
      className="flex shrink-0 scrollbar-thin gap-2 overflow-x-auto p-1 pb-2 scrollbar-thumb-border scrollbar-track-transparent"
    >
      {pages.map((page, index) => (
        <button
          // biome-ignore lint/suspicious/noArrayIndexKey: a page is its place
          key={index}
          type="button"
          role="option"
          data-page-thumb={index}
          aria-selected={index === at}
          aria-label={nameOf(index)}
          tabIndex={index === at ? 0 : -1}
          onClick={() => onAt(index)}
          onKeyDown={(event) => {
            const by =
              event.key === 'ArrowRight'
                ? 1
                : event.key === 'ArrowLeft'
                  ? -1
                  : 0;
            const next = Math.max(0, Math.min(pages.length - 1, index + by));
            if (!by || next === index) return;
            event.preventDefault();
            onAt(next);
            ref.current
              ?.querySelector<HTMLElement>(`[data-page-thumb="${next}"]`)
              ?.focus();
          }}
          className={cn(
            'shrink-0 rounded-sm p-1 outline-none focus-visible:ring-[3px] focus-visible:ring-ring data-dropping:ring-2 data-dropping:ring-primary',
            index === at ? 'bg-primary/80' : 'hover:bg-accent',
          )}
        >
          <Thumb page={page} maker={maker} />
        </button>
      ))}
    </div>
  );
}
