'use client';

import { useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { IconButton } from '@photo/ui-fields';
import { PlusIcon, XIcon } from 'lucide-react';

/** The lines drawn on the photo, by name, each to take away; and one more, for who can't draw it. */
export function LineList({
  names,
  onRemove,
  onAdd,
}: {
  names: readonly string[];
  onRemove: (index: number) => void;
  onAdd: () => void;
}) {
  const t = useT();
  return (
    <ul
      aria-label={t('Lines')}
      className="m-0 flex list-none flex-wrap gap-1.5 p-0"
    >
      {names.map((name, index) => (
        <li
          key={name}
          className="flex items-center rounded-lg bg-foreground/5 pl-2.5 text-xs whitespace-nowrap"
        >
          {name}
          <IconButton
            label={t('Remove {name}', { name })}
            onClick={() => onRemove(index)}
            icon={<XIcon className="size-3.5" />}
            className="size-7 pointer-coarse:size-11"
          />
        </li>
      ))}
      <li>
        <Button
          size="sm"
          variant="ghost"
          onClick={onAdd}
          className="h-7 px-2 text-xs pointer-coarse:h-11"
        >
          <PlusIcon />
          {t('Add a line')}
        </Button>
      </li>
    </ul>
  );
}
