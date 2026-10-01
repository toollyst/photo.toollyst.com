'use client';

import {
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  LockOpenIcon,
  Trash2Icon,
} from 'lucide-react';

import { cn } from '../../../shared/lib/utils';
import { IconButton } from '../../../shared/ui/icon-button';

type RowActionsProps = {
  name: string;
  enabled: boolean;
  onToggle: () => void;
  onRemove: () => void;
  /** Locked things keep their place on the canvas. */
  locked?: boolean;
  onLock?: () => void;
};

/**
 * Shown on hover, focus or selection, and always on touch screens. `invisible`
 * keeps their room, so nothing in the row moves when they appear.
 */
const reveal =
  'invisible group-hover/step:visible group-focus-within/step:visible group-aria-[current=true]/step:visible pointer-coarse:visible';

/** Lock, hide and remove buttons at the end of a layer or recipe row. */
export function RowActions({
  name,
  enabled,
  onToggle,
  onRemove,
  locked = false,
  onLock,
}: RowActionsProps) {
  return (
    <span className="flex shrink-0 items-center pr-1">
      {onLock ? (
        <IconButton
          size="icon-xs"
          // A locked row keeps its lock in view. In the narrowest Layers
          // window an open lock gives its room to the label (`/` still locks).
          className={cn(
            locked ? 'text-foreground' : [reveal, '@max-[19rem]:hidden'],
          )}
          label={locked ? `Unlock ${name}` : `Lock ${name}`}
          aria-pressed={locked}
          icon={locked ? <LockIcon /> : <LockOpenIcon />}
          onClick={onLock}
        />
      ) : null}
      <IconButton
        size="icon-xs"
        // A hidden row keeps its crossed-out eye in view.
        className={cn(enabled ? reveal : 'text-warning')}
        label={enabled ? `Hide ${name}` : `Show ${name}`}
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
