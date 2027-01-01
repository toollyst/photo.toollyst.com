'use client';

import { flatFieldOf } from '@photo/doc';
import { applyWhitePaper, usePhotoStore, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { Spinner } from '@photo/ui/components/spinner';
import { useState } from 'react';

import { PhotoChoices } from '../../../shared/ui/photo-choices';

const BUTTON =
  'h-auto min-h-7 justify-self-start px-2.5 py-1 text-left text-xs whitespace-normal pointer-coarse:min-h-11';
const NOTE = 'm-0 text-xs text-muted-foreground [overflow-wrap:anywhere]';

/**
 * The photo evened by another of plain white paper: picked among the open
 * photos or opened for it, then put on the other open ones too.
 */
export function WhitePaper({ photoId }: { photoId: string }) {
  const t = useT();
  const field = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    return photo ? flatFieldOf(photo) : null;
  });
  /** The paper it was picked from here, to even the others by. */
  const [paper, setPaper] = useState<{ photoId: string; id: string }>();
  const [asks, setAsks] = useState(false);
  const [busy, setBusy] = useState(false);
  const tabs = usePhotoStore((s) => s.tabs);
  const from = paper?.photoId === photoId && tabs.includes(paper.id);
  const others = tabs.filter((id) => id !== photoId && id !== paper?.id);

  const even = async (ids: readonly string[], by: string | null) => {
    setBusy(true);
    try {
      return await applyWhitePaper(ids, by);
    } finally {
      setBusy(false);
    }
  };
  const pick = async (id: string) => {
    const done = await even([photoId], id);
    if (done.get(photoId) !== null) return;
    setPaper({ photoId, id });
    setAsks(false);
  };

  return (
    <section
      aria-label={t('White paper')}
      data-white-paper
      className="grid grid-cols-1 gap-2"
    >
      {field ? (
        <>
          <p className={NOTE}>
            {t('Evened by {name}', { name: field.name || t('White paper') })}
          </p>
          {from && others.length ? (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void even(others, paper.id)}
              className={BUTTON}
            >
              {t('Even the other open photos too')}
            </Button>
          ) : null}
        </>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          aria-expanded={asks}
          disabled={busy}
          onClick={() => setAsks(!asks)}
          className={BUTTON}
        >
          {busy ? (
            <Spinner aria-hidden className="motion-reduce:animate-none" />
          ) : null}
          {field
            ? t('Another white paper…')
            : t('Even by a photo of white paper…')}
        </Button>
        {field ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => void even([photoId], null)}
            className={BUTTON}
          >
            {t('Turn off')}
          </Button>
        ) : null}
      </div>
      {asks ? (
        <div className="grid grid-cols-1 gap-2 rounded-lg bg-foreground/5 p-2.5">
          <p className={NOTE}>
            {t(
              'Pick a photo of plain white paper taken with the same lens, focal length and aperture, evenly lit and out of focus.',
            )}
          </p>
          <PhotoChoices
            photoId={photoId}
            value={from ? paper.id : undefined}
            onPick={(id) => void pick(id)}
          />
        </div>
      ) : null}
    </section>
  );
}
