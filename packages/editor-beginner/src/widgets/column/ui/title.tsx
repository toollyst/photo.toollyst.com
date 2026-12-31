'use client';

import { getFeature } from '@photo/doc';
import {
  cn,
  type HeldTool,
  msg,
  type Photo,
  useMaskHeld,
  useT,
} from '@photo/editor';
import { getTool } from '@photo/engine-tools';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { ChevronDownIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { maskedName } from '../../../features/area-tools';
import { areaName } from '../../../shared/lib/area-name';
import {
  boardName,
  lookAt,
  type Target,
  useTarget,
} from '../../../shared/model/stage/looking';
import { useOpenedView } from '../../../shared/model/stage/opened-view';
import { MoreMenu } from '../../../shared/ui/more-menu';
import { PhotoMore } from '../../../shared/ui/photo-more';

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
        : target.kind === 'area'
          ? areaName(target.area, t)
          : target.kind === 'photos'
            ? t('{count} open photos', { count: target.count })
            : t('Photo');
}

const WORDS = 'text-(length:--text-ui)/4 font-medium';

/**
 * A name a person gave is as long as they like: it wraps where it stands,
 * and past two lines scrolls there.
 */
const Name = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => (
  <span
    className={cn(
      WORDS,
      'max-h-9 min-w-0 py-0.5 overflow-y-auto [overflow-wrap:anywhere] scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent',
      className,
    )}
  >
    {children}
  </span>
);

/**
 * What the column is about; pressed, it offers what else it could be about.
 * As tall whatever it says.
 */
export function TargetName({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const { target, others } = useTarget(photo);
  const nameOf = useNameOf(photo);
  const name = nameOf(target);
  if (!others.length) {
    return (
      <span className={cn('flex px-2', className)}>
        <Name>{name}</Name>
      </span>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          'flex h-9 items-center gap-1 rounded-md px-2 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11',
          className,
        )}
      >
        <Name>{name}</Name>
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
  );
}

/**
 * What the column is about: the thing selected, or the tool in hand
 * (`tool`: one with options) and what it works on; what can be done with
 * the thing itself behind the ⋯, then `end`.
 */
export function Title({
  photo,
  tool,
  className,
  tabs,
  end,
}: {
  photo: Photo;
  tool: HeldTool | null;
  className?: string;
  /** What stands in the name's place, one of it pressed: its words are read alone. */
  tabs?: ReactNode;
  end?: ReactNode;
}) {
  const t = useT();
  const { target } = useTarget(photo);
  const nameOf = useNameOf(photo);
  const view = useOpenedView(photo.id);
  const using = tool
    ? tool.name
    : view === 'all'
      ? msg('All features')
      : view && getFeature(view)?.name;
  // A tool that selects a part of the picture is about that part alone,
  // whatever layer is selected; one that works on it is what it does.
  const selects = tool?.group === 'area' && tool.on === 'photo';
  // Whatever part of it is drawn or found, it is that layer's mask.
  const hold = useMaskHeld(photo.id);
  const about = tool?.on === 'photo' ? ({ kind: 'photo' } as const) : target;
  const step = target.kind === 'step' ? target.step : null;
  return (
    <header
      className={cn(
        'flex h-11 shrink-0 items-center gap-1 pr-1.5 pl-4',
        className,
      )}
    >
      {tabs ? (
        <div className="flex min-w-0 flex-1 items-center gap-1">{tabs}</div>
      ) : null}
      <h2
        className={cn(
          tabs ? 'sr-only' : 'flex min-w-0 flex-1 items-center gap-1.5',
        )}
      >
        {hold ? (
          <>
            <span className={cn(WORDS, 'shrink-0 whitespace-nowrap')}>
              {t('Mask')}
            </span>
            <span aria-hidden="true" className="shrink-0 text-muted-foreground">
              ·
            </span>
            <Name className="font-normal text-muted-foreground">
              {t(maskedName(photo, hold.id))}
            </Name>
          </>
        ) : using && selects ? (
          <span className={cn(WORDS, 'whitespace-nowrap')}>
            {photo.area && !tool?.onArea
              ? nameOf({ kind: 'area', area: photo.area })
              : t(using)}
          </span>
        ) : using ? (
          <>
            {/* Whole, whatever it works on is called. */}
            <span className={cn(WORDS, 'shrink-0 whitespace-nowrap')}>
              {t(using)}
            </span>
            <span aria-hidden="true" className="shrink-0 text-muted-foreground">
              ·
            </span>
            <Name className="font-normal text-muted-foreground">
              {nameOf(about)}
            </Name>
          </>
        ) : (
          // As wide whatever it says: nothing changes size with it.
          <TargetName photo={photo} className="-ml-2 w-full" />
        )}
      </h2>
      {using || hold ? null : (
        // Its place is always there, so the name is as wide without it.
        <span className="flex size-[34px] shrink-0 pointer-coarse:size-11">
          {step || target.kind === 'many' ? (
            <MoreMenu photo={photo} step={step} />
          ) : target.kind === 'area' ? null : (
            <PhotoMore photoId={photo.id} />
          )}
        </span>
      )}
      {end}
    </header>
  );
}
