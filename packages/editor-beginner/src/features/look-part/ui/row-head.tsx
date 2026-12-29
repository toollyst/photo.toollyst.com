'use client';

import { cn, useT } from '@photo/editor';
import { ChevronDownIcon, EyeIcon, EyeOffIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { BarTile } from '../../../shared/ui/glass';

/** The line a row is told by: its color or picture, its name, which opens what it is set by, and its eye. */
export function RowHead({
  mark,
  name,
  note,
  open,
  hidden,
  onOpen,
  onHide,
}: {
  mark: ReactNode;
  name: string;
  /** What sets it apart, beside its name. */
  note?: string;
  open: boolean;
  hidden: boolean;
  onOpen: () => void;
  onHide: () => void;
}) {
  const t = useT();
  return (
    <div className="flex h-9 items-center gap-1.5 pointer-coarse:h-11">
      {mark}
      <button
        type="button"
        aria-expanded={open}
        onClick={onOpen}
        className={cn(
          'flex h-full min-w-0 flex-1 items-center gap-1.5 rounded-md text-left text-(length:--text-ui) whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring',
          hidden && 'text-muted-foreground',
        )}
      >
        {name}
        {note ? (
          <span className="text-2xs text-muted-foreground tabular-nums">
            {note}
          </span>
        ) : null}
        <ChevronDownIcon
          className={cn(
            'ml-auto size-3.5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none',
            open && 'rotate-180',
          )}
        />
      </button>
      <BarTile
        label={hidden ? t('Show {name}', { name }) : t('Hide {name}', { name })}
        icon={
          hidden ? (
            <EyeOffIcon className="size-3.5" />
          ) : (
            <EyeIcon className="size-3.5" />
          )
        }
        onClick={onHide}
        className="size-9 shrink-0 pointer-coarse:size-11"
      />
    </div>
  );
}
