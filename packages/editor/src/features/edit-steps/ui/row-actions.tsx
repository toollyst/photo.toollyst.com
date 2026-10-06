'use client';

import { IconButton } from '@photo/ui-fields';
import {
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  LockOpenIcon,
  Trash2Icon,
} from 'lucide-react';
import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';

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
  const t = useT();
  // A tool's or ready-made layer's name is said in the reader's language; a
  // name someone typed comes back as it is.
  const vars = { name: t(name) };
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
          label={locked ? t('Unlock {name}', vars) : t('Lock {name}', vars)}
          aria-pressed={locked}
          icon={locked ? <LockIcon /> : <LockOpenIcon />}
          onClick={onLock}
        />
      ) : null}
      <IconButton
        size="icon-xs"
        // A hidden row keeps its crossed-out eye in view.
        className={cn(enabled ? reveal : 'text-warning')}
        label={enabled ? t('Hide {name}', vars) : t('Show {name}', vars)}
        aria-pressed={!enabled}
        icon={enabled ? <EyeIcon /> : <EyeOffIcon />}
        onClick={onToggle}
      />
      <IconButton
        size="icon-xs"
        className={cn(reveal, 'hover:text-destructive')}
        label={t('Remove {name}', vars)}
        icon={<Trash2Icon />}
        onClick={onRemove}
      />
    </span>
  );
}
