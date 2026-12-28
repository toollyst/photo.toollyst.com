import { cn, useIsPhone, useT, useWorkThumb, type Work } from '@photo/editor';
import { Image } from '@photo/editor/host';
import { FlagIcon, FlagOffIcon, StarIcon } from 'lucide-react';
import { memo, useLayoutEffect, useRef, useState } from 'react';

import { type LookSet, replaced, toggled } from '../../../shared/lib/look-set';
import { changeLook } from '../../../shared/model/look';

const GAP = 4;
/** How far past its edges photos are drawn. */
const PAST = 6;

/** One photo of the run, small. */
const Small = memo(function Small({
  work,
  at,
  side,
  index,
  count,
  isShown,
  isAt,
}: {
  work: Work;
  at: number;
  side: number;
  index: number;
  count: number;
  isShown: boolean;
  isAt: boolean;
}) {
  const thumb = useWorkThumb(work.id, work.picture);
  const { flag, rating } = work.info;
  return (
    <li
      aria-setsize={count}
      aria-posinset={index + 1}
      className="absolute top-0"
      style={{ left: at, width: side, height: side }}
    >
      <button
        type="button"
        data-strip={work.id}
        tabIndex={-1}
        aria-label={work.name}
        aria-current={isAt || undefined}
        title={work.name}
        onClick={(event) => {
          const beside = event.metaKey || event.ctrlKey || event.shiftKey;
          changeLook((set) =>
            beside
              ? toggled(set, work.id)
              : replaced(
                  set,
                  work.id,
                  set.ids.indexOf(work.id) < set.ids.indexOf(set.at) ? -1 : 1,
                ),
          );
        }}
        className="relative block size-full overflow-hidden rounded-sm bg-card outline-none"
      >
        {thumb ? (
          <Image
            src={thumb}
            alt=""
            fill
            unoptimized
            className={cn('object-cover', flag === 'reject' && 'opacity-35')}
          />
        ) : null}
        <span
          aria-hidden
          className={cn(
            'absolute inset-0 rounded-[inherit] ring-inset',
            isAt ? 'ring-[3px] ring-brand' : isShown && 'ring-2 ring-brand/60',
          )}
        />
        {flag || rating ? (
          <span
            aria-hidden
            className="absolute bottom-0.5 left-0.5 flex h-4 items-center gap-0.5 rounded-full bg-black/55 px-1 text-2xs leading-none text-white tabular-nums"
          >
            {flag === 'pick' ? (
              <FlagIcon className="size-2.5 fill-current" />
            ) : flag === 'reject' ? (
              <FlagOffIcon className="size-2.5" />
            ) : null}
            {rating ? (
              <>
                <StarIcon className="size-2.5 fill-current" />
                {rating}
              </>
            ) : null}
          </span>
        ) : null}
      </button>
    </li>
  );
});

/**
 * Every photo of the run under those looked at, the one marks are for in
 * the middle: a press goes to one, with ⌘ it is shown beside the others.
 */
export function LookStrip({
  set,
  works,
}: {
  set: LookSet;
  works: ReadonlyMap<string, Work>;
}) {
  const t = useT();
  const side = useIsPhone() ? 44 : 56;
  const pitch = side + GAP;
  const strip = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState({ left: 0, width: 0 });
  const { ids, at } = set;
  const index = ids.indexOf(at);

  // Which are on the screen, by where it is scrolled and how wide it is.
  useLayoutEffect(() => {
    const element = strip.current;
    if (!element) return;
    const look = () =>
      setSeen({ left: element.scrollLeft, width: element.clientWidth });
    look();
    element.addEventListener('scroll', look, { passive: true });
    const observer = new ResizeObserver(look);
    observer.observe(element);
    return () => {
      element.removeEventListener('scroll', look);
      observer.disconnect();
    };
  }, []);

  // The one gone to is in the middle, at once: a held key goes through many.
  useLayoutEffect(() => {
    const element = strip.current;
    if (!element) return;
    element.scrollLeft = index * pitch + side / 2 - seen.width / 2;
  }, [index, pitch, side, seen.width]);

  const first = Math.max(0, Math.floor(seen.left / pitch) - PAST);
  const last = Math.min(
    ids.length,
    Math.ceil((seen.left + seen.width) / pitch) + PAST,
  );
  return (
    <div
      ref={strip}
      className="shrink-0 overflow-x-auto overflow-y-hidden scrollbar-none"
    >
      <ul
        aria-label={t('All of them')}
        className="relative mx-auto my-0 list-none p-0"
        style={{ width: ids.length * pitch - GAP, height: side }}
      >
        {ids.slice(first, last).map((id, i) => {
          const work = works.get(id);
          return work ? (
            <Small
              key={id}
              work={work}
              at={(first + i) * pitch}
              side={side}
              index={first + i}
              count={ids.length}
              isShown={set.shown.includes(id)}
              isAt={id === at}
            />
          ) : null;
        })}
      </ul>
    </div>
  );
}
