'use client';

import { cn, usePhotoStore, useT } from '@photo/editor';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { GitBranchIcon } from 'lucide-react';
import { entryWords } from '../../../shared/model/stage/moments';
import { editsLeft, type HistoryRow } from '../lib/rows';

/**
 * The edits left at a line of the history, as something else was done
 * there: how many, at the line's end. Pressed, each run of them by its last
 * edit; one picked is brought back.
 */
export function LeftEdits({
  photoId,
  left,
}: {
  photoId: string;
  left: HistoryRow['left'];
}) {
  const t = useT();
  const count = editsLeft(left);
  const edits = (n: number) =>
    n === 1 ? t('1 edit') : t('{count} edits', { count: n });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={
              count === 1
                ? t('1 edit left here: bring it back')
                : t('{count} edits left here: bring them back', { count })
            }
            title={t('Left here')}
            className={cn(
              'flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-2xs whitespace-nowrap text-muted-foreground tabular-nums outline-none',
              'hover:bg-foreground/8 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center',
            )}
          />
        }
      >
        <GitBranchIcon className="size-3.5" />
        {count}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 max-w-[90vw]">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('Bring back')}</DropdownMenuLabel>
          {left.map(({ id, entries }) => {
            const last = entries.at(-1);
            return (
              <DropdownMenuItem
                key={id}
                onClick={() => usePhotoStore.getState().bringBack(photoId, id)}
                className="justify-between gap-3 pointer-coarse:min-h-11"
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {last ? entryWords(last, t) : null}
                </span>
                <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground">
                  {edits(entries.length)}
                </span>
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
