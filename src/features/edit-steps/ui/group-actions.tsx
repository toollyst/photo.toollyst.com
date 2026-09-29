'use client';

import {
  ArrowDownIcon,
  ArrowUpIcon,
  EllipsisIcon,
  EyeIcon,
  EyeOffIcon,
  Trash2Icon,
  UngroupIcon,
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

type GroupActionsProps = {
  photoId: string;
  groupId: string;
  name: string;
  enabled: boolean;
  /** The group is the first or last row, so it can't move that way. */
  first: boolean;
  last: boolean;
  className?: string;
};

const groupButton = 'bg-background text-muted-foreground';

/** Bypass, plus a menu to move, ungroup or remove, for a preset row. Same size as StepActions. */
export function GroupActions({
  photoId,
  groupId,
  name,
  enabled,
  first,
  last,
  className,
}: GroupActionsProps) {
  const { toggleGroup, moveGroup, ungroup, removeGroup } =
    usePhotoStore.getState();
  return (
    <ButtonGroup className={className}>
      <IconButton
        variant="outline"
        size="icon-xs"
        className={cn(groupButton, !enabled && 'text-warning')}
        label={enabled ? `Bypass ${name}` : `Turn ${name} back on`}
        aria-pressed={!enabled}
        icon={enabled ? <EyeIcon /> : <EyeOffIcon />}
        onClick={() => toggleGroup(photoId, groupId)}
      />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="outline"
              size="icon-xs"
              aria-label={`More actions for ${name}`}
              className={groupButton}
            />
          }
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem
            disabled={first}
            onClick={() => moveGroup(photoId, groupId, -1)}
          >
            <ArrowUpIcon />
            Move up
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={last}
            onClick={() => moveGroup(photoId, groupId, 1)}
          >
            <ArrowDownIcon />
            Move down
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => ungroup(photoId, groupId)}>
            <UngroupIcon />
            Ungroup steps
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onClick={() => removeGroup(photoId, groupId)}
          >
            <Trash2Icon />
            Remove preset
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </ButtonGroup>
  );
}
