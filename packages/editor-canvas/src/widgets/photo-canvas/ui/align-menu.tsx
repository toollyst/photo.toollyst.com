'use client';

import { msg, type Photo, usePhotoStore, usePicked, useT } from '@photo/editor';
import {
  type Alignment,
  alignSteps,
  inGroup,
  placedBox,
} from '@photo/engine-director';
import { Button } from '@photo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@photo/ui/components/tooltip';
import { cn } from '@photo/ui/lib/utils';
import {
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  AlignEndHorizontalIcon,
  AlignEndVerticalIcon,
  AlignHorizontalDistributeCenterIcon,
  AlignStartHorizontalIcon,
  AlignStartVerticalIcon,
  AlignVerticalDistributeCenterIcon,
  type LucideIcon,
} from 'lucide-react';

const LINE_UP: [Alignment, string, LucideIcon][] = [
  ['left', msg('Left'), AlignStartVerticalIcon],
  ['center', msg('Center'), AlignCenterVerticalIcon],
  ['right', msg('Right'), AlignEndVerticalIcon],
  ['top', msg('Top'), AlignStartHorizontalIcon],
  ['middle', msg('Middle'), AlignCenterHorizontalIcon],
  ['bottom', msg('Bottom'), AlignEndHorizontalIcon],
];

const SPREAD: [Alignment, string, LucideIcon][] = [
  [
    'distribute-horizontal',
    msg('Space across'),
    AlignHorizontalDistributeCenterIcon,
  ],
  ['distribute-vertical', msg('Space down'), AlignVerticalDistributeCenterIcon],
];

/** What Align works on: the items picked in Layers, else the selection. */
function targetsOf(photo: Photo, picked: string[] | null): string[] {
  if (picked) return picked;
  const { selection } = photo;
  if (selection.kind === 'step') {
    const step = photo.steps.find((each) => each.id === selection.stepId);
    // A layer's own step stands for the layer.
    return step?.groupId && step.toolId === 'layer:board'
      ? [step.groupId]
      : [selection.stepId];
  }
  return selection.kind === 'group' ? [selection.groupId] : [];
}

/** How many of the targets sit in a box that moves. */
function placedCount(photo: Photo, ids: string[]) {
  return photo.steps.filter(
    (step) =>
      (ids.includes(step.id) ||
        ids.some(
          (id) => photo.groups[id] && inGroup(photo.groups, step, id),
        )) &&
      placedBox(step),
  ).length;
}

/**
 * Align, as in Illustrator: one item to the canvas, several (picked with
 * ⇧- or ⌘-click in Layers) to each other, three or more spaced evenly.
 * Shown while what is selected sits in a box.
 */
export function AlignMenu({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const t = useT();
  const pickedIds = usePicked((s) =>
    s.photoId === photo.id && s.ids.length > 1 ? s.ids : null,
  );
  const ids = targetsOf(photo, pickedIds);
  const count = placedCount(photo, ids);
  if (!count) return null;
  const label =
    count > 1 ? t('Align {count} items', { count }) : t('Align to the canvas');
  const run = (how: Alignment) =>
    usePhotoStore.getState().edit(photo.id, (now) => alignSteps(now, ids, how));

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label={label}
                  className={cn(
                    'bg-background text-muted-foreground data-popup-open:bg-muted data-popup-open:text-foreground',
                    className,
                  )}
                />
              }
            />
          }
        >
          <AlignCenterVerticalIcon />
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-auto min-w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="whitespace-nowrap">
            {label}
          </DropdownMenuLabel>
          {LINE_UP.map(([how, name, Icon]) => (
            <DropdownMenuItem key={how} onClick={() => run(how)}>
              <Icon />
              <span className="whitespace-nowrap">{t(name)}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {SPREAD.map(([how, name, Icon]) => (
            <DropdownMenuItem
              key={how}
              disabled={count < 3}
              onClick={() => run(how)}
            >
              <Icon />
              <span className="whitespace-nowrap">{t(name)}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
