'use client';

import { msg, useT } from '@photo/editor';
import type { SheetPlace } from '@photo/engine';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { HelpTip } from '@photo/ui-fields';
import { ChevronDownIcon, Maximize2Icon } from 'lucide-react';
import { Fragment } from 'react';

import { BarChip, BarTile } from '../../../shared/ui/glass';
import {
  actOnSheet,
  canAct,
  type Graph,
  openLarge,
  type SheetAct,
} from '../model/sheet';

const ACTS: readonly (readonly { act: SheetAct; name: string }[])[] = [
  [
    { act: 'row-above', name: msg('Add a row above') },
    { act: 'row-below', name: msg('Add a row below') },
    { act: 'row-up', name: msg('Move the row up') },
    { act: 'row-down', name: msg('Move the row down') },
    { act: 'row-out', name: msg('Delete the row') },
  ],
  [
    { act: 'series-before', name: msg('Add a series before') },
    { act: 'series-after', name: msg('Add a series after') },
    { act: 'series-left', name: msg('Move the series left') },
    { act: 'series-right', name: msg('Move the series right') },
    { act: 'series-out', name: msg('Delete the series') },
  ],
  [{ act: 'turn', name: msg('Turn rows into series') }],
];

/** What can be done to the rows and the series where the hand is, and the sheet opened large. */
export function SheetBar({
  photoId,
  stepId,
  graph,
  at,
  onAt,
  large = false,
}: {
  photoId: string;
  stepId: string;
  graph: Graph;
  at: SheetPlace;
  onAt: (place: SheetPlace) => void;
  /** It is the one opened large. */
  large?: boolean;
}) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<BarChip data-sheet-menu className="shrink-0" />}
        >
          {t('Rows and series')}
          <ChevronDownIcon className="size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          {ACTS.map((group, i) => (
            <Fragment key={group[0].act}>
              {i ? <DropdownMenuSeparator /> : null}
              {group.map(({ act, name }) => (
                <DropdownMenuItem
                  key={act}
                  data-sheet-act={act}
                  disabled={!canAct(graph, act, at)}
                  variant={act.endsWith('-out') ? 'destructive' : 'default'}
                  onClick={() => onAt(actOnSheet(photoId, stepId, act, at))}
                  className="pointer-coarse:min-h-11"
                >
                  {t(name)}
                </DropdownMenuItem>
              ))}
            </Fragment>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {large ? null : (
        <BarTile
          data-sheet-large
          label={t('Open large')}
          onClick={() => openLarge(stepId)}
          icon={<Maximize2Icon className="size-4" />}
          className="pointer-coarse:size-11"
        />
      )}
      <HelpTip label={t('How it works')}>
        <p className="m-0">
          {t(
            'Copy cells in a spreadsheet and paste them here. A table with names, pasted at the top left, takes the place of all of it.',
          )}
        </p>
      </HelpTip>
    </div>
  );
}
