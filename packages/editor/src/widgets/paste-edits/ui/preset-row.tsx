'use client';

import type { DevelopPresetEntry } from '@photo/doc';
import { Button } from '@photo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { Input } from '@photo/ui/components/input';
import { EllipsisIcon, SlidersHorizontalIcon } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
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

/** A name asked for in the row's own place; false from `onName` when it can't be called so. */
export function NameRow({
  label,
  name = '',
  onName,
  onCancel,
}: {
  label: string;
  name?: string;
  onName: (name: string) => Promise<string | null>;
  onCancel: () => void;
}) {
  const t = useT();
  const [text, setText] = useState(name);
  const [refused, setRefused] = useState<string | null>(null);
  const save = async () => {
    if (text.trim()) setRefused(await onName(text.trim()));
  };
  return (
    <div className="flex flex-col gap-1.5 p-1.5">
      <div className="flex items-center gap-1.5">
        <Input
          autoFocus
          aria-label={label}
          placeholder={label}
          value={text}
          aria-invalid={refused ? true : undefined}
          onChange={(event) => {
            setText(event.target.value);
            setRefused(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void save();
            }
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              onCancel();
            }
          }}
          className="h-8 min-w-0 flex-1 pointer-coarse:h-11"
        />
        <Button
          size="sm"
          disabled={!text.trim()}
          onClick={() => void save()}
          className="pointer-coarse:h-11"
        >
          {t('Save')}
        </Button>
      </div>
      {refused ? (
        <p role="alert" className="m-0 text-xs text-destructive">
          {refused}
        </p>
      ) : null}
    </div>
  );
}

/** A preset, with its name and its end in a menu. */
export function PresetRow({
  preset,
  picture,
  isOn,
  onPick,
  onRename,
  onRemove,
}: {
  preset: DevelopPresetEntry;
  picture?: ImageBitmap;
  isOn: boolean;
  onPick: () => void;
  onRename: (name: string) => Promise<string | null>;
  onRemove: () => void;
}) {
  const t = useT();
  const [naming, setNaming] = useState(false);
  const { name } = preset;
  if (naming) {
    return (
      <li>
        <NameRow
          label={t('Preset name')}
          name={name}
          onCancel={() => setNaming(false)}
          onName={async (next) => {
            const refused = await onRename(next);
            if (!refused) setNaming(false);
            return refused;
          }}
        />
      </li>
    );
  }
  return (
    <EditsRow
      name={name}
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
          <DropdownMenuItem onClick={() => setNaming(true)}>
            {t('Rename')}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onRemove}>{t('Delete')}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </EditsRow>
  );
}
