'use client';

import { StarIcon } from 'lucide-react';

import { cn } from '../../../shared/lib/utils';
import { IconButton } from '../../../shared/ui/icon-button';

import { type StarKind, useStarredStore } from '../model/store';

type StarButtonProps = {
  kind: StarKind;
  id: string;
  name: string;
};

/**
 * Pins a tool or preset to the top of its list. Put it in a `group/row` row:
 * an empty star shows on hover or focus (always on touch screens), and
 * `invisible` keeps its room so nothing in the row moves.
 */
export function StarButton({ kind, id, name }: StarButtonProps) {
  const starred = useStarredStore((s) => s[kind].includes(id));
  return (
    <span className="flex shrink-0 items-center pr-1">
      <IconButton
        size="icon-xs"
        // Tool stars are also filled by CSS before the app loads (see model/document).
        data-star-toggle={kind === 'tools' ? id : undefined}
        className={cn(
          starred
            ? 'text-warning [&_svg]:fill-current'
            : 'invisible group-hover/row:visible group-focus-within/row:visible pointer-coarse:visible',
        )}
        label={starred ? `Unstar ${name}` : `Star ${name}`}
        aria-pressed={starred}
        icon={<StarIcon />}
        onClick={() => useStarredStore.getState().toggle(kind, id)}
      />
    </span>
  );
}
