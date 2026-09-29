'use client';

import {
  ArrowDownIcon,
  ArrowUpIcon,
  EyeIcon,
  EyeOffIcon,
  Trash2Icon,
} from 'lucide-react';

import { usePhotoStore } from '@/src/entities/photo';
import { cn } from '@/src/shared/lib/utils';
import { IconButton } from '@/src/shared/ui/icon-button';
import { ButtonGroup } from '@/src/shared/ui/shadcn/button-group';

type StepActionsProps = {
  photoId: string;
  index: number;
  count: number;
  enabled: boolean;
  className?: string;
};

const groupButton = 'bg-background text-muted-foreground';

/** Bypass, move and remove for one step, as a single button group. */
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
      <IconButton
        variant="outline"
        size="icon-xs"
        className={groupButton}
        label="Move up"
        disabled={index === 0}
        icon={<ArrowUpIcon />}
        onClick={() => moveStep(photoId, index, index - 1)}
      />
      <IconButton
        variant="outline"
        size="icon-xs"
        className={groupButton}
        label="Move down"
        disabled={index === count - 1}
        icon={<ArrowDownIcon />}
        onClick={() => moveStep(photoId, index, index + 1)}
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
        size="icon-sm"
        className={cn(groupButton, !enabled && 'text-warning')}
        label={enabled ? 'Bypass step' : 'Turn step back on'}
        aria-pressed={!enabled}
        icon={enabled ? <EyeIcon /> : <EyeOffIcon />}
        onClick={() => toggleStep(photoId, index)}
      />
      <IconButton
        variant="outline"
        size="icon-sm"
        className={cn(groupButton, 'hover:text-destructive')}
        label="Remove step"
        icon={<Trash2Icon />}
        onClick={() => removeStep(photoId, index)}
      />
    </ButtonGroup>
  );
}
