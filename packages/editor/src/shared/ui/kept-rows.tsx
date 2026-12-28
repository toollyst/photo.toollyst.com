'use client';

import { Button } from '@photo/ui/components/button';
import { Input } from '@photo/ui/components/input';
import { useState } from 'react';

import { useT } from '../i18n';

/*
 * Rows of a list of kept things (presets, actions): one being named, and
 * where one was before it was deleted.
 */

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

/** In a deleted one's place, what brings it back. */
export function DeletedRow({
  name,
  onUndo,
}: {
  name: string;
  onUndo: () => void;
}) {
  const t = useT();
  return (
    <li className="flex min-h-11 items-center gap-2 pl-1.5">
      <span
        role="status"
        className="min-w-0 flex-1 text-xs text-muted-foreground [overflow-wrap:anywhere]"
      >
        {t('{name} is deleted', { name })}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onUndo}
        className="pointer-coarse:h-11"
      >
        {t('Undo')}
      </Button>
    </li>
  );
}
