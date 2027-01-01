'use client';

import type { ArtboardSide } from '@photo/doc';
import { boxOn, cn, msg, useT } from '@photo/editor';
import { PlusIcon } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';

import { putBeside } from '../model/artboards';

/** Where one more goes, past the handle of its side; and inside it, where the window ends there. */
const SIDES: readonly {
  side: ArtboardSide;
  name: string;
  past: string;
  within: string;
}[] = [
  {
    side: 'up',
    name: msg('Add an artboard above'),
    past: '-top-9 left-1/2 pointer-coarse:-top-12',
    within: 'top-9 left-1/2 pointer-coarse:top-12',
  },
  {
    side: 'right',
    name: msg('Add an artboard on the right'),
    past: 'top-1/2 left-[calc(100%+2.25rem)] pointer-coarse:left-[calc(100%+3rem)]',
    within:
      'top-1/2 left-[calc(100%-2.25rem)] pointer-coarse:left-[calc(100%-3rem)]',
  },
  {
    side: 'down',
    name: msg('Add an artboard below'),
    past: 'top-[calc(100%+2.25rem)] left-1/2 pointer-coarse:top-[calc(100%+3rem)]',
    within:
      'top-[calc(100%-2.25rem)] left-1/2 pointer-coarse:top-[calc(100%-3rem)]',
  },
  {
    side: 'left',
    name: msg('Add an artboard on the left'),
    past: 'top-1/2 -left-9 pointer-coarse:-left-12',
    within: 'top-1/2 left-9 pointer-coarse:left-12',
  },
];

/** The most of the window one takes past the page, CSS px: a finger's. */
const ROOM = 72;

/** One more page on each side of the one in hand, `at` among them, seen wherever the window ends (`view`: another each time it is elsewhere). */
export function AddBeside({
  photoId,
  at,
  view,
}: {
  photoId: string;
  at: number;
  view: unknown;
}) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [short, setShort] = useState<readonly ArtboardSide[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the same page elsewhere in the window has other room
  useLayoutEffect(() => {
    const page = box.current && boxOn(box.current);
    const stage = box.current?.closest('[data-stage]');
    const window = stage && boxOn(stage);
    if (!page || !window) return;
    const room: Record<ArtboardSide, number> = {
      up: page.top - window.top,
      right: window.right - page.right,
      down: window.bottom - page.bottom,
      left: page.left - window.left,
    };
    const next = SIDES.flatMap(({ side }) => (room[side] < ROOM ? [side] : []));
    setShort((was) => (was.join() === next.join() ? was : next));
  }, [view, at]);
  return (
    <div ref={box} className="absolute inset-0">
      {SIDES.map(({ side, name, past, within }) => (
        <button
          key={side}
          type="button"
          data-artboard-side={side}
          aria-label={t(name)}
          title={t(name)}
          onClick={() => putBeside(photoId, at, side)}
          className={cn(
            'pointer-events-auto absolute grid size-7 -translate-1/2 cursor-pointer place-items-center rounded-full bg-brand text-brand-foreground shadow-float outline-none focus-visible:ring-3 focus-visible:ring-brand/50 pointer-coarse:size-11',
            short.includes(side) ? within : past,
          )}
        >
          <PlusIcon className="size-4" />
        </button>
      ))}
    </div>
  );
}
