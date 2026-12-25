'use client';

import { cn, usePhotoStore, useT } from '@photo/editor';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@photo/ui/components/context-menu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@photo/ui/components/tooltip';
import { IconButton } from '@photo/ui-fields';
import { AiMark } from '@photo/ui-scene';
import { EllipsisIcon } from 'lucide-react';
import { entryWords, OPENED } from '../../../shared/model/moments';
import type { HistoryRow } from '../lib/rows';
import { useMomentActions } from '../model/moment-actions';
import { LeftEdits } from './left-edits';

/** Who made it, when an agent did, and what it said of it. */
function ByAgent({ by, say }: { by?: string; say?: string }) {
  const t = useT();
  const who = by ? t('By {name}', { name: by }) : t('By an AI');
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span role="img" aria-label={who} className="shrink-0 px-0.5" />
        }
      >
        <AiMark dot={3} />
      </TooltipTrigger>
      <TooltipContent className="max-w-72 [overflow-wrap:anywhere]">
        {say ? `${who}: ${say}` : who}
      </TooltipContent>
    </Tooltip>
  );
}

/** A line of the history: what was done, pressed to go there in one step. */
export function EntryRow({
  photoId,
  row: { id, entry, undone, now, left },
  cut,
}: {
  photoId: string;
  row: HistoryRow;
  /** The edits before the first aren't kept any more. */
  cut: boolean;
}) {
  const t = useT();
  const words = entry
    ? entryWords(entry, t)
    : cut
      ? t('Before these edits')
      : t('As opened');
  const actions = useMomentActions(
    photoId,
    id === null ? OPENED : { kind: 'entry', id },
  );
  const line = (
    <div
      data-now={now || undefined}
      className={cn(
        'group/line flex min-h-7 items-center gap-0.5 rounded-lg pe-0.5 text-(length:--text-ui) text-muted-foreground pointer-coarse:min-h-11',
        'hover:bg-accent data-now:bg-accent data-now:text-foreground',
      )}
    >
      <button
        type="button"
        aria-current={now ? 'step' : undefined}
        onClick={() => usePhotoStore.getState().goTo(photoId, id)}
        className={cn(
          'flex min-w-0 flex-1 items-center gap-1.5 self-stretch rounded-lg py-1 ps-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
          undone && 'opacity-50',
        )}
      >
        {entry?.note ? <ByAgent {...entry.note} /> : null}
        <span className="min-w-0 leading-4 [overflow-wrap:anywhere]">
          {words}
          {undone ? <span className="sr-only"> {t('(undone)')}</span> : null}
        </span>
      </button>
      {left.length ? <LeftEdits photoId={photoId} left={left} /> : null}
      {/* In a list too narrow for it the line's own menu has the same: a right click, a long press. */}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <IconButton
              label={t('More about {name}', { name: words })}
              icon={<EllipsisIcon className="size-3.5" />}
              className={cn(
                'size-6 shrink-0 rounded-md pointer-coarse:size-11 @max-[17rem]/history:hidden',
                'opacity-0 group-hover/line:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100',
              )}
            />
          }
        />
        <DropdownMenuContent align="end" className="w-max whitespace-nowrap">
          {actions.map(({ label, Icon, run }) => (
            <DropdownMenuItem
              key={label}
              onClick={run}
              className="pointer-coarse:min-h-11"
            >
              <Icon />
              {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
  // Before the first edit kept isn't how the photo was opened: nothing to pick.
  if (!entry && cut) return line;
  return (
    <ContextMenu>
      <ContextMenuTrigger render={line} />
      <ContextMenuContent className="w-max whitespace-nowrap">
        {actions.map(({ label, Icon, run }) => (
          <ContextMenuItem
            key={label}
            onClick={run}
            className="pointer-coarse:min-h-11"
          >
            <Icon />
            {label}
          </ContextMenuItem>
        ))}
      </ContextMenuContent>
    </ContextMenu>
  );
}
