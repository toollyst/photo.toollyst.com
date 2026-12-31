'use client';

import type { LibraryUpdate } from '@photo/doc';
import { type Photo, shortenMiddle, useT } from '@photo/editor';
import { LibraryBigIcon } from 'lucide-react';
import { useEffect, useState } from 'react';

import { endLooks, lookOver } from '../../../shared/model/stage/looks';
import { BarChip, GlassBar } from '../../../shared/ui/glass';
import { follow, leave, newsLook, useNews } from '../lib/use-news';

const CHIP =
  'h-7 px-2 text-xs relative pointer-coarse:after:absolute pointer-coarse:after:-inset-y-2 pointer-coarse:after:inset-x-0 pointer-coarse:min-w-11 pointer-coarse:min-h-0';
const NAME = 22;

/**
 * Over the photo: what the library has made anew of what is on it, to look
 * at, follow or leave as it is. Nothing changes until one is pressed.
 */
export function LibraryNews({ photo }: { photo: Photo }) {
  const updates = useNews(photo);
  // Another photo, or other news, is asked of from the start.
  const key = `${photo.id} ${updates.map(({ own, mark }) => own + mark).join()}`;
  return updates.length ? (
    <News key={key} photo={photo} updates={updates} />
  ) : null;
}

function News({
  photo,
  updates,
}: {
  photo: Photo;
  updates: readonly LibraryUpdate[];
}) {
  const t = useT();
  const [seen, setSeen] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => endLooks(photo.id), [photo.id]);
  const names = [...new Set(updates.map(({ name }) => name))];
  const edited = updates.some((update) => update.edited);
  const look = () => {
    lookOver(seen ? null : newsLook(photo.id, updates));
    setSeen(!seen);
  };
  return (
    <GlassBar
      label={t('Changed in the library')}
      className="max-w-[min(40rem,calc(100vw-1rem))] flex-wrap justify-center gap-1 px-2"
      data-library-news={updates.length}
    >
      <div className="flex min-w-0 items-center gap-2 px-1">
        <LibraryBigIcon
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground"
        />
        <p
          role="status"
          className="m-0 min-w-0 text-xs [overflow-wrap:anywhere]"
        >
          {names.length === 1
            ? t('{name} changed in the library.', {
                name: shortenMiddle(names[0], NAME),
              })
            : t('{count} things changed in the library.', {
                count: names.length,
              })}
          {edited ? (
            <span className="text-muted-foreground">
              {' '}
              {t('What you changed here is undone by updating.')}
            </span>
          ) : null}
        </p>
      </div>
      <span className="flex gap-1">
        <BarChip pressed={seen} onClick={look} className={CHIP}>
          {t('See it')}
        </BarChip>
        <BarChip
          onClick={() => {
            if (busy) return;
            setBusy(true);
            lookOver(null);
            void follow(photo.id, updates).finally(() => setBusy(false));
          }}
          className={CHIP}
        >
          {t('Use the new one')}
        </BarChip>
        <BarChip onClick={() => leave(photo.id, updates)} className={CHIP}>
          {t('Leave as it is')}
        </BarChip>
      </span>
    </GlassBar>
  );
}
