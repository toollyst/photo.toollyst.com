'use client';

import { EyeIcon, EyeOffIcon, Trash2Icon } from 'lucide-react';

import { cn } from '@/src/shared/lib/utils';
import { IconButton } from '@/src/shared/ui/icon-button';

type RowActionsProps = {
  name: string;
  enabled: boolean;
  onToggle: () => void;
  onRemove: () => void;
};

/**
 * Shown on hover, focus or selection, and always on touch screens. `invisible`
 * keeps their room, so nothing in the row moves when they appear.
 */
const reveal =
  'invisible group-hover/step:visible group-focus-within/step:visible group-aria-[current=true]/step:visible pointer-coarse:visible';

/** Bypass and remove buttons at the end of a step or preset row. */
export function RowActions({
  name,
  enabled,
  onToggle,
  onRemove,
}: RowActionsProps) {
  return (
    <span className="flex shrink-0 items-center pr-1">
      <IconButton
        size="icon-xs"
        // A bypassed row keeps its crossed-out eye in view.
        className={cn(enabled ? reveal : 'text-warning')}
        label={enabled ? `Bypass ${name}` : `Turn ${name} back on`}
        aria-pressed={!enabled}
        icon={enabled ? <EyeIcon /> : <EyeOffIcon />}
        onClick={onToggle}
      />
      <IconButton
        size="icon-xs"
        className={cn(reveal, 'hover:text-destructive')}
        label={`Remove ${name}`}
        icon={<Trash2Icon />}
        onClick={onRemove}
      />
    </span>
  );
}
