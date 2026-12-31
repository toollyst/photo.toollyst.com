'use client';

import { type GeoPoint, readPlace } from '@photo/doc';
import { useCollectionsStore, useT, useWorksStore } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { Input } from '@photo/ui/components/input';
import { MapPinIcon } from 'lucide-react';
import { useId, useState } from 'react';

import { keptPlace } from '../../../shared/lib/kept-place';
import { changedWords, say } from '../../../shared/model/say';
import { placeText } from '../lib/facts';
import { askInfo } from '../model/asks';

/** Says where photos were taken: written down, copied from a map, or one of the places kept. */
export function PlaceForm({ ids }: { ids: readonly string[] }) {
  const t = useT();
  const id = useId();
  const works = useWorksStore((s) => s.works);
  const collections = useCollectionsStore((s) => s.collections);
  const [text, setText] = useState('');
  const [isWrong, setIsWrong] = useState(false);
  const place = readPlace(text);
  const said = works?.some(
    (work) => ids.includes(work.id) && work.info.location,
  );
  const kept = (collections ?? []).flatMap((collection) => {
    const near = keptPlace(collection);
    return near ? [{ ...collection, near }] : [];
  });
  const put = (location: GeoPoint | null) => {
    askInfo(null);
    void say(ids, { location }, changedWords(ids.length));
  };
  return (
    <form
      className="grid grid-cols-1 gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (place) put(place);
        else setIsWrong(true);
      }}
    >
      <DialogHeader>
        <DialogTitle>{t('Where they were taken')}</DialogTitle>
        <DialogDescription>
          {t(
            'Kept with what you say of the photos. Their files stay as they are.',
          )}
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-1 gap-1.5">
        <Input
          autoFocus
          aria-label={t('Latitude and longitude, or a map’s link')}
          aria-describedby={id}
          aria-invalid={isWrong && !place}
          placeholder="37.5665, 126.9780"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setIsWrong(false);
          }}
          className="pointer-coarse:h-11"
        />
        <p
          id={id}
          role={isWrong ? 'alert' : undefined}
          className="m-0 min-h-8 text-xs text-muted-foreground tabular-nums [overflow-wrap:anywhere]"
        >
          {place
            ? placeText(place)
            : isWrong
              ? t(
                  'That says no place. A short link doesn’t have it in itself: open it, and copy the long one.',
                )
              : t('Latitude and longitude, or a link copied from a map.')}
        </p>
      </div>
      {kept.length ? (
        <ul
          aria-label={t('Places kept')}
          className="m-0 grid max-h-40 list-none scrollbar-thin grid-cols-1 overflow-y-auto p-0 scrollbar-thumb-border scrollbar-track-transparent"
        >
          {kept.map(({ id: key, name, near }) => (
            <li key={key}>
              <button
                type="button"
                onClick={() =>
                  put({ latitude: near.latitude, longitude: near.longitude })
                }
                className="flex min-h-8 w-full items-center gap-2 rounded-md px-2 py-1 text-left text-(length:--text-ui) outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
              >
                <MapPinIcon
                  aria-hidden
                  className="size-3.5 shrink-0 text-faint"
                />
                <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <DialogFooter>
        {said ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => put(null)}
            className="pointer-coarse:h-11"
          >
            {t('As the file says')}
          </Button>
        ) : null}
        <Button
          type="submit"
          disabled={!text.trim()}
          className="pointer-coarse:h-11"
        >
          {t('Save')}
        </Button>
      </DialogFooter>
    </form>
  );
}
