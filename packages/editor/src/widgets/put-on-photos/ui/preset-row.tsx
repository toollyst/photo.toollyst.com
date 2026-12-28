'use client';

import { Button } from '@photo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { EllipsisIcon, SlidersHorizontalIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { NameRow } from '../../../shared/ui/kept-rows';
import { Drawn } from './look-cell';

/** One of what can be put on the photos: the edits copied, or a preset. */
export function EditsRow({
  name,
  hint,
  picture,
  isOn,
  onPick,
  children,
}: {
  name: string;
  hint?: string;
  picture?: ReactNode;
  isOn: boolean;
  onPick: () => void;
  /** What else can be done with it. */
  children?: ReactNode;
}) {
  return (
    <li
      className={cn(
        'relative flex min-w-0 items-center rounded-lg',
        isOn && 'bg-accent text-accent-foreground',
      )}
    >
      <button
        type="button"
        aria-pressed={isOn}
        onClick={onPick}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left text-(length:--text-ui) outline-none hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring"
      >
        <span className="relative grid h-9 w-12 shrink-0 place-items-center overflow-hidden rounded-md bg-muted text-faint">
          {picture ?? <SlidersHorizontalIcon aria-hidden className="size-4" />}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="[overflow-wrap:anywhere]">{name}</span>
          {hint ? (
            <span className="text-2xs text-muted-foreground">{hint}</span>
          ) : null}
        </span>
      </button>
      {children}
    </li>
  );
}

/** A preset or an action, with its name and its end in a menu. */
export function PresetRow({
  name,
  hint,
  label,
  picture,
  isOn,
  isNaming,
  onNaming,
  onPick,
  onRename,
  onRemove,
}: {
  name: string;
  hint?: string;
  /** What its name is called. */
  label: string;
  picture?: ImageBitmap;
  isOn: boolean;
  isNaming: boolean;
  onNaming: (on: boolean) => void;
  onPick: () => void;
  onRename: (name: string) => Promise<string | null>;
  onRemove: () => void;
}) {
  const t = useT();
  if (isNaming) {
    return (
      <li>
        <NameRow
          label={label}
          name={name}
          onCancel={() => onNaming(false)}
          onName={async (next) => {
            const refused = await onRename(next);
            if (!refused) onNaming(false);
            return refused;
          }}
        />
      </li>
    );
  }
  return (
    <EditsRow
      name={name}
      hint={hint}
      picture={
        picture && (
          <Drawn
            picture={picture}
            className="absolute inset-0 size-full object-cover"
          />
        )
      }
      isOn={isOn}
      onPick={onPick}
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('More for {name}', { name })}
              className="mr-0.5 shrink-0 text-muted-foreground pointer-coarse:size-11"
            />
          }
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onClick={() => {
              onPick();
              onNaming(true);
            }}
          >
            {t('Rename')}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onRemove}>{t('Delete')}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </EditsRow>
  );
}
