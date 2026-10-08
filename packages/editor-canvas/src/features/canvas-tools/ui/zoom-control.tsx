'use client';

import { useStageView, useT, type ZoomTo, zoomStage } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { ButtonGroup } from '@photo/ui/components/button-group';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { cn } from '@photo/ui/lib/utils';
import { IconButton } from '@photo/ui-fields';
import { ZoomInIcon, ZoomOutIcon } from 'lucide-react';

/** A scale as a zoom level: 100%, 12.5%, 3200%. */
export const zoomPercent = (scale: number) => {
  const percent = scale * 100;
  return `${percent < 10 ? Math.round(percent * 10) / 10 : Math.round(percent)}%`;
};

/** The levels the menu offers, with their keys. */
const LEVELS: [ZoomTo, string | null][] = [
  [0.25, null],
  [0.5, null],
  [1, '⌘1'],
  [2, null],
  [4, null],
  [8, null],
];

/**
 * The zoom, in the canvas's status bar: out, the level (a menu of levels and
 * Fit on screen), in.
 */
export function ZoomControl({
  photoId,
  className,
}: {
  photoId: string;
  className?: string;
}) {
  const t = useT();
  const scale = useStageView((s) => s.scales[photoId] ?? 1);
  const fitted = useStageView((s) => (s.views[photoId]?.zoom ?? null) === null);
  const level = zoomPercent(scale);
  return (
    <ButtonGroup aria-label={t('Zoom')} className={cn('-my-1', className)}>
      <IconButton
        variant="outline"
        size="icon-xs"
        className="bg-background"
        label={t('Zoom out')}
        shortcut="⌘−"
        icon={<ZoomOutIcon />}
        onClick={() => zoomStage(photoId, 'out')}
      />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="outline"
              size="xs"
              aria-label={t('Zoom level: {level}', { level })}
              data-testid="zoom-level"
              className="min-w-[7ch] justify-center bg-background px-1.5 font-mono text-[11px] tabular-nums data-popup-open:bg-muted"
            />
          }
        >
          {level}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-40">
          <DropdownMenuGroup>
            <DropdownMenuItem
              disabled={fitted}
              onClick={() => zoomStage(photoId, 'fit')}
            >
              <span className="whitespace-nowrap">{t('Fit on screen')}</span>
              <DropdownMenuShortcut>⌘0</DropdownMenuShortcut>
            </DropdownMenuItem>
            {LEVELS.map(([to, key]) => (
              <DropdownMenuItem
                key={String(to)}
                onClick={() => zoomStage(photoId, to)}
              >
                <span className="font-mono whitespace-nowrap tabular-nums">
                  {zoomPercent(Number(to))}
                </span>
                {key ? (
                  <DropdownMenuShortcut>{key}</DropdownMenuShortcut>
                ) : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <IconButton
        variant="outline"
        size="icon-xs"
        className="bg-background"
        label={t('Zoom in')}
        shortcut="⌘+"
        icon={<ZoomInIcon />}
        onClick={() => zoomStage(photoId, 'in')}
      />
    </ButtonGroup>
  );
}
