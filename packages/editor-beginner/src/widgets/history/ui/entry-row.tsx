'use client';

import { cn, usePhotoStore, useT } from '@photo/editor';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@photo/ui/components/tooltip';
import { AiMark } from '@photo/ui-scene';

import type { HistoryRow } from '../lib/rows';
import { wordsOf } from '../model/words';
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
    ? wordsOf(entry, t)
    : cut
      ? t('Before these edits')
      : t('As opened');
  return (
    <div
      data-now={now || undefined}
      className={cn(
        'flex min-h-7 items-center gap-1 rounded-lg pe-1 text-(length:--text-ui) text-muted-foreground pointer-coarse:min-h-11',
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
    </div>
  );
}
