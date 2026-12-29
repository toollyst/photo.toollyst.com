'use client';

import type { LayerDrop, NotOnlyBelow } from '@photo/doc';
import { cn, msg, useT } from '@photo/editor';
import { Image } from '@photo/editor/host';
import { BlendIcon, GroupIcon, SquareStackIcon } from 'lucide-react';
import type { Ref } from 'react';
import { createPortal } from 'react-dom';

import { WHY } from '../../../features/only-below';
import type { StackRow } from '../lib/stack-rows';
import { deepest } from './row';
import { DROPS, type Drop } from './use-row-drag';

const WAYS: Record<LayerDrop, { name: string; icon: typeof GroupIcon }> = {
  group: { name: msg('Group'), icon: GroupIcon },
  inside: { name: msg('Only inside'), icon: SquareStackIcon },
  hide: { name: msg('As its mask'), icon: BlendIcon },
};

/** Where what is dragged goes: a line as far in as the layer it goes in. */
export function DropLine({
  drop,
  pitch,
  gap,
}: {
  drop: Extract<Drop, { kind: 'line' }>;
  pitch: number;
  gap: number;
}) {
  return (
    <li
      aria-hidden="true"
      data-drop-line={drop.depth}
      style={{
        ['--in' as string]: deepest(drop.depth),
        top: drop.gap * pitch - gap / 2 - 1,
      }}
      className="pointer-events-none absolute inset-x-0 z-10 flex h-0.5 items-center ps-[calc(0.875rem+var(--in)*0.75rem)] @max-[19rem]/layers:ps-[calc(0.875rem+var(--in)*0.5rem)]"
    >
      <span className="size-2 shrink-0 rounded-full bg-sidebar ring-2 ring-brand" />
      <span className="h-0.5 flex-1 rounded-full bg-brand" />
    </li>
  );
}

/** What dropping on a row does, each a third of it: said while what is dragged rests there. */
export function DropWays({ drop }: { drop: Extract<Drop, { kind: 'on' }> }) {
  const t = useT();
  return (
    <div
      data-drop-ways
      className="pointer-events-none absolute inset-0 z-10 grid grid-cols-3 gap-1 rounded-lg bg-sidebar p-0.5 ring-2 ring-brand"
    >
      {DROPS.map((way) => {
        const can = drop.can[way];
        const { name, icon: Icon } = WAYS[way];
        return (
          <span
            key={way}
            data-drop-way={way}
            data-on={drop.how === way || undefined}
            title={
              typeof can === 'string' ? t(WHY[can as NotOnlyBelow]) : undefined
            }
            className={cn(
              'flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-md bg-accent text-2xs whitespace-nowrap text-foreground data-on:bg-brand data-on:text-brand-foreground',
              can !== true && 'opacity-35',
            )}
          >
            <Icon className="size-3.5" />
            {t(name)}
          </span>
        );
      })}
    </div>
  );
}

/** What is dragged, beside the pointer. */
export function DragGhost({
  row,
  count,
  copy,
  ref,
}: {
  row: StackRow;
  count: number;
  copy: boolean;
  ref: Ref<HTMLDivElement>;
}) {
  const t = useT();
  return createPortal(
    <div
      ref={ref}
      data-drag-ghost
      aria-hidden="true"
      className="pointer-events-none fixed top-0 left-0 z-50 flex max-w-56 items-center gap-2 rounded-lg bg-popover p-1 pr-2.5 font-studio text-xs text-popover-foreground shadow-lg ring-1 ring-border"
    >
      <span className="relative size-7 shrink-0 overflow-hidden rounded-md bg-checkerboard">
        <Image
          src={row.thumbUrl}
          alt=""
          fill
          unoptimized
          className="object-cover"
        />
      </span>
      <span className="max-h-8 min-w-0 overflow-hidden [overflow-wrap:anywhere]">
        {copy ? '+ ' : ''}
        {count > 1 ? t('{count} layers', { count }) : t(row.name)}
      </span>
    </div>,
    document.body,
  );
}
