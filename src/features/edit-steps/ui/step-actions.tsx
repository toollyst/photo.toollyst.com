'use client';

import {
  ArrowDownIcon,
  ArrowUpIcon,
  EllipsisIcon,
  EyeIcon,
  EyeOffIcon,
  Trash2Icon,
} from 'lucide-react';

import { usePhotoStore } from '@/src/entities/photo';
import { cn } from '@/src/shared/lib/utils';
import { IconButton } from '@/src/shared/ui/icon-button';
import { Button } from '@/src/shared/ui/shadcn/button';
import { ButtonGroup } from '@/src/shared/ui/shadcn/button-group';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/src/shared/ui/shadcn/dropdown-menu';

type StepActionsProps = {
  photoId: string;
  index: number;
  count: number;
  enabled: boolean;
  className?: string;
};

const groupButton = 'bg-background text-muted-foreground';

/**
 * Bypass, plus a menu to move or remove, for one step row. Kept to two buttons
 * so the row can always leave room for them and never reflows on hover.
 */
export function StepActions({
  photoId,
  index,
  count,
  enabled,
  className,
}: StepActionsProps) {
  const { toggleStep, moveStep, removeStep } = usePhotoStore.getState();
  return (
    <ButtonGroup className={className}>
      <IconButton
        variant="outline"
        size="icon-xs"
        className={cn(groupButton, !enabled && 'text-warning')}
        label={enabled ? 'Bypass step' : 'Turn step back on'}
        aria-pressed={!enabled}
        icon={enabled ? <EyeIcon /> : <EyeOffIcon />}
        onClick={() => toggleStep(photoId, index)}
      />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="outline"
              size="icon-xs"
              aria-label="More step actions"
              className={groupButton}
            />
          }
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuItem
            disabled={index === 0}
            onClick={() => moveStep(photoId, index, index - 1)}
          >
            <ArrowUpIcon />
            Move up
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={index === count - 1}
            onClick={() => moveStep(photoId, index, index + 1)}
          >
            <ArrowDownIcon />
            Move down
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onClick={() => removeStep(photoId, index)}
          >
            <Trash2Icon />
            Remove step
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </ButtonGroup>
  );
}

/** Bypass and remove, for the Settings header of the selected step. */
export function StepHeaderActions({
  photoId,
  index,
  enabled,
}: Omit<StepActionsProps, 'count' | 'className'>) {
  const { toggleStep, removeStep } = usePhotoStore.getState();
  return (
    <ButtonGroup>
      <IconButton
        variant="outline"
        size="icon-xs"
        className={cn(groupButton, !enabled && 'text-warning')}
        label={enabled ? 'Bypass step' : 'Turn step back on'}
        aria-pressed={!enabled}
        icon={enabled ? <EyeIcon /> : <EyeOffIcon />}
        onClick={() => toggleStep(photoId, index)}
      />
      <IconButton
        variant="outline"
        size="icon-xs"
        className={cn(groupButton, 'hover:text-destructive')}
        label="Remove step"
        icon={<Trash2Icon />}
        onClick={() => removeStep(photoId, index)}
      />
    </ButtonGroup>
  );
}
