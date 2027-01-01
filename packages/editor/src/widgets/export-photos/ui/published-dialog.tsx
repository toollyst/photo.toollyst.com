'use client';

import type { PublishedFolder } from '@photo/doc';
import { Button } from '@photo/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { useState } from 'react';
import { create } from 'zustand';

import { usePhotoStore } from '../../../entities/photo';
import { usePublishedStore, useWorksStore } from '../../../entities/work';
import { useT } from '../../../shared/i18n';
import { saveFolders } from '../../../shared/platform';
import { behind, forgetPublished, keepUp } from '../model/published';

const useAsk = create<{ id: string | null }>()(() => ({ id: null }));

/** Shows a folder that is kept up with, and what it is behind by. */
export const askPublished = (id: string | null) => useAsk.setState({ id });

/** A folder photos were exported to: how many were edited since, and the press that exports those again. */
export function PublishedDialog() {
  const id = useAsk((s) => s.id);
  const folder = usePublishedStore((s) =>
    s.published?.find((each) => each.id === id),
  );
  // What was asked stays as the dialog goes away.
  const [last, setLast] = useState(folder);
  if (folder && folder !== last) setLast(folder);
  return (
    <Dialog
      open={!!folder}
      onOpenChange={(open) => {
        if (!open) askPublished(null);
      }}
    >
      <DialogContent className="max-h-[min(90svh,40rem)] grid-rows-[minmax(0,1fr)] font-studio sm:max-w-md">
        {last ? <Folder key={last.id} folder={last} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Folder({ folder }: { folder: PublishedFolder }) {
  const t = useT();
  // What they are behind by follows the photos.
  const works = useWorksStore((s) => s.works);
  const photos = usePhotoStore((s) => s.photos);
  const count = behind(folder, works ?? [], photos);
  const [state, setState] = useState<
    { kind: 'busy' | 'gone' } | { kind: 'asked'; files: string[]; all: boolean }
  >();
  const { show } = saveFolders() ?? {};
  const go = async (all: boolean, existing?: 'replace' | 'leave') => {
    setState({ kind: 'busy' });
    const done = await keepUp(folder.id, { all, existing }).catch(() => null);
    if (done === 'gone') setState({ kind: 'gone' });
    else if (done && 'changed' in done) {
      setState({ kind: 'asked', files: done.changed, all });
    } else setState(undefined);
  };
  const busy = state?.kind === 'busy';
  return (
    <div className="grid min-h-0 grid-cols-1 content-start gap-4">
      <DialogHeader>
        <DialogTitle className="[overflow-wrap:anywhere]">
          {folder.folder.name}
        </DialogTitle>
        <DialogDescription role="status">
          {state?.kind === 'gone'
            ? t('The folder is gone, or may not be written in.')
            : count
              ? count === 1
                ? t('1 of {total} photos was edited since it was exported.', {
                    total: folder.photos.length,
                  })
                : t(
                    '{count} of {total} photos were edited since they were exported.',
                    { count, total: folder.photos.length },
                  )
              : t('Its {count} photos are as they are here.', {
                  count: folder.photos.length,
                })}
        </DialogDescription>
      </DialogHeader>
      {state?.kind === 'asked' ? (
        <div className="grid min-h-0 grid-cols-1 gap-2 text-xs">
          <p className="m-0 [overflow-wrap:anywhere]">
            {t(
              'These files were changed in the folder by something else. Write over them?',
            )}
          </p>
          <ul
            aria-label={t('Files changed in the folder')}
            className="m-0 max-h-48 list-none overflow-y-auto rounded-lg border border-border px-3 py-2 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent"
          >
            {state.files.map((file) => (
              <li key={file} className="[overflow-wrap:anywhere]">
                {file}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <DialogFooter className="flex-wrap">
        {state?.kind === 'asked' ? (
          <>
            <Button
              variant="secondary"
              onClick={() => void go(state.all, 'replace')}
              className="pointer-coarse:h-11"
            >
              {t('Write over them')}
            </Button>
            <Button
              onClick={() => void go(state.all, 'leave')}
              className="pointer-coarse:h-11"
            >
              {t('Leave them')}
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => void forgetPublished(folder.id)}
              className="pointer-coarse:h-11"
            >
              {t('Keep up no more')}
            </Button>
            {show ? (
              <Button
                variant="secondary"
                onClick={() => void show(folder.folder).catch(() => {})}
                className="pointer-coarse:h-11"
              >
                {t('Show the folder')}
              </Button>
            ) : null}
            <Button
              variant={count ? 'secondary' : 'default'}
              disabled={busy}
              onClick={() => void go(true)}
              className="pointer-coarse:h-11"
            >
              {t('Export all again')}
            </Button>
            {count ? (
              <Button
                disabled={busy}
                onClick={() => void go(false)}
                className="pointer-coarse:h-11"
              >
                {count === 1
                  ? t('Export 1 photo again')
                  : t('Export {count} photos again', { count })}
              </Button>
            ) : null}
          </>
        )}
      </DialogFooter>
    </div>
  );
}
