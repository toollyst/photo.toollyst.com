'use client';

import { cn, type Photo, useT } from '@photo/editor';

import { Entries } from './entries';
import { Snapshots } from './snapshots';

/**
 * The photo's history: its snapshots in a line on top, and under them what
 * was done to it, each a press away. `loose`: in what scrolls round it (a
 * phone's sheet), else in a list that scrolls by itself.
 */
export function History({
  photo,
  loose = false,
  className,
}: {
  photo: Photo;
  loose?: boolean;
  className?: string;
}) {
  const t = useT();
  return (
    <section
      aria-label={t('History')}
      className={cn(
        '@container/history flex min-h-0 flex-col',
        // What a button that stays put stands on.
        loose
          ? '[--under:var(--color-popover)]'
          : '[--under:var(--color-sidebar)]',
        className,
      )}
    >
      <Snapshots photo={photo} />
      <div
        className={cn(
          'pt-1',
          loose
            ? 'pb-1'
            : 'min-h-0 flex-1 overflow-y-auto border-t p-1.5 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent',
        )}
      >
        <Entries photoId={photo.id} />
      </div>
    </section>
  );
}
