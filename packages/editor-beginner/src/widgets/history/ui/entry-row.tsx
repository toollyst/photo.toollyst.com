'use client';

import { cn, usePhotoStore, useT } from '@photo/editor';
import { AiMark } from '@photo/ui-scene';
import { EllipsisIcon } from 'lucide-react';

import { entryWords } from '../../../shared/model/stage/moments';
import type { HistoryRow } from '../lib/rows';
import { LeftEdits } from './left-edits';

/** Who made it, when an agent did, and what it said of it. */
function ByAgent({ by, say }: { by?: string; say?: string }) {
  const t = useT();
  const who = by ? t('By {name}', { name: by }) : t('By an AI');
  return (
    <span
      role="img"
      aria-label={who}
      title={say ? `${who}: ${say}` : who}
      className="shrink-0 px-0.5"
    >
      <AiMark dot={3} />
    </span>
  );
}

/**
 * A line of the history: what was done, pressed to go there in one step.
 * Dozens come and go as the list scrolls, so what they have to press opens
 * the list's one menu (`EntryMenu`) and no line has a menu or a tooltip of
 * its own.
 */
export function EntryRow({
  photoId,
  row: { id, entry, undone, now, left },
  cut,
  alone,
  open,
}: {
  photoId: string;
  row: HistoryRow;
  /** The edits before the first aren't kept any more. */
  cut: boolean;
  /** There is no edit in the list. */
  alone: boolean;
  /** The menu is open, and about this line. */
  open: boolean;
}) {
  const t = useT();
  // The first line: what the edits begin with.
  const start = !cut
    ? t('As opened')
    : alone
      ? t('As it is now')
      : t('Before these edits');
  const words = entry ? entryWords(entry, t) : start;
  const more = t('More about {name}', { name: words });
  return (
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
      {/* Before the first edit kept isn't how the photo was opened: nothing to pick.
          In a list too narrow for it a right click or a long press opens the same menu. */}
      {!entry && cut ? null : (
        <button
          type="button"
          aria-label={more}
          title={more}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={({ currentTarget }) => {
            const { left, bottom } = currentTarget.getBoundingClientRect();
            currentTarget.dispatchEvent(
              new MouseEvent('contextmenu', {
                bubbles: true,
                cancelable: true,
                clientX: left,
                clientY: bottom,
              }),
            );
          }}
          className={cn(
            'grid size-6 shrink-0 cursor-pointer place-items-center rounded-md outline-none hover:bg-foreground/8 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11 @max-[17rem]/history:hidden',
            'opacity-0 group-hover/line:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100',
          )}
        >
          <EllipsisIcon className="size-3.5" />
        </button>
      )}
    </div>
  );
}
