'use client';

import { libraryMark } from '@photo/doc';
import { type Photo, usePhotoStore, useT, type Wearable } from '@photo/editor';
import { CheckIcon, LibraryIcon } from 'lucide-react';

import { keepOwnInLibrary, useLibraryEntries } from '../model/library';
import { BarChip } from './glass';

/** A photo's color or style kept in the library; said when it is there as it is. */
export function KeepOwn({
  photo,
  kind,
  own,
}: {
  photo: Photo;
  kind: Wearable;
  own: string;
}) {
  const t = useT();
  const entries = useLibraryEntries();
  const item = usePhotoStore((s) =>
    s.photos[photo.id]?.library?.[kind]?.find(({ id }) => id === own),
  );
  if (!item) return null;
  const there = entries.find(({ id }) => id === item.from?.id);
  const isThere = !!there && there.mark === libraryMark(item);
  return (
    <BarChip
      data-keep-own={isThere ? 'there' : there ? 'changed' : 'none'}
      pressed={isThere}
      onClick={() => {
        if (!isThere) void keepOwnInLibrary(photo.id, kind, own);
      }}
    >
      {isThere ? (
        <CheckIcon className="size-4" />
      ) : (
        <LibraryIcon className="size-4" />
      )}
      {isThere
        ? t('In the library')
        : there
          ? t('Update the one in the library')
          : t('Keep in the library')}
    </BarChip>
  );
}
