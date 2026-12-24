'use client';

import { getFeature } from '@photo/doc';
import { cn, msg, type Photo, toolOf, useHeldTool, useT } from '@photo/editor';
import { getTool } from '@photo/engine-tools';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { ChevronDownIcon } from 'lucide-react';

import {
  boardName,
  lookAt,
  type Target,
  useTarget,
} from '../../../shared/model/looking';
import { useOpenedView } from '../../../shared/model/opened-view';
import { MoreMenu } from '../../../shared/ui/more-menu';

/** What a target is called. */
function useNameOf(photo: Photo) {
  const t = useT();
  return (target: Target): string =>
    target.kind === 'many'
      ? t('{count} selected', { count: target.count })
      : target.kind === 'step'
        ? t(
            boardName(photo, target.step) ??
              getTool(target.step.toolId)?.name ??
              'Layer',
          )
        : target.kind === 'photos'
          ? t('{count} open photos', { count: target.count })
          : t('Photo');
}

const NAME =
  'min-w-0 text-(length:--text-ui) font-medium [overflow-wrap:anywhere]';

/**
 * What the column is about: the thing selected, or the tool in hand and
 * what it works on. Pressed, it offers what else it could be about.
 */
export function Title({ photo }: { photo: Photo }) {
  const t = useT();
  const { target, others } = useTarget(photo);
  const nameOf = useNameOf(photo);
  const tool = toolOf(useHeldTool(photo.id));
  const held = tool?.kind === 'held' && tool.Options ? tool : null;
  const view = useOpenedView(photo.id);
  const using = held
    ? held.name
    : view === 'all'
      ? msg('All features')
      : view && getFeature(view)?.name;
  const about = held?.on === 'photo' ? ({ kind: 'photo' } as const) : target;
  const name = nameOf(about);
  const step = target.kind === 'step' ? target.step : null;
  return (
    <header className="flex h-11 shrink-0 items-center gap-1 border-t pr-1.5 pl-4">
      <h2 className="flex min-w-0 flex-1 items-center gap-1.5">
        {using ? (
          <>
            <span className={cn(NAME, 'whitespace-nowrap')}>{t(using)}</span>
            <span aria-hidden="true" className="text-muted-foreground">
              ·
            </span>
            <span className={cn(NAME, 'font-normal text-muted-foreground')}>
              {name}
            </span>
          </>
        ) : others.length ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(
                NAME,
                // As wide whatever it says: nothing changes size with it.
                '-ml-2 flex max-h-11 w-full items-center gap-1 overflow-y-auto rounded-md px-2 py-1 text-left leading-tight outline-none scrollbar-thin hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
              )}
            >
              {name}
              <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-max">
              {others.map((other) => (
                <DropdownMenuItem
                  key={other.kind}
                  onClick={() => lookAt(photo.id, other)}
                >
                  {nameOf(other)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <span className={NAME}>{name}</span>
        )}
      </h2>
      {!using && (step || target.kind === 'many') ? (
        <MoreMenu photo={photo} step={step} settings={false} />
      ) : null}
    </header>
  );
}
