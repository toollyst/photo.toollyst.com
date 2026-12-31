'use client';

import { PhoneSheet, useIsPhone, usePhotoStore, useT } from '@photo/editor';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { photoPictures } from '../../../features/add-items';
import { TilePictures } from '../../../shared/lib/tile-picture';
import { useBeginner } from '../../../shared/model/stage/beginner';
import { FloatingSheet } from '../../../shared/ui/floating-sheet';
import { AddPanel, type ReturnTo } from './add-panel';

const close = () => useBeginner.getState().setSheet(null);

/**
 * The pictures on the tiles, for as long as the photo is this one: drawn
 * while the sheet is open, and never while the photo is being computed.
 */
function usePictures(photoId: string, open: boolean) {
  const [pictures] = useState(() => new TilePictures(photoPictures(photoId)));
  useEffect(() => () => pictures.clear(), [pictures]);
  // Before the paint: those kept show at once.
  useLayoutEffect(() => {
    if (!open) return;
    pictures.open();
    // An edit's run over: the ones that waited for it go on.
    const stop = usePhotoStore.subscribe((state, before) => {
      if (
        state.computing[photoId] !== before.computing[photoId] ||
        state.results[photoId] !== before.results[photoId]
      ) {
        pictures.next();
      }
    });
    return () => {
      stop();
      pictures.close();
    };
  }, [pictures, photoId, open]);
  return pictures;
}

/**
 * Add: everything a layer can be, found by typing or in tabs. A click puts
 * text, a shape or a picture on a layer of its own, and an adjustment or an
 * effect right over what is selected; text and shapes can be dragged onto
 * the photo instead. On a phone, a sheet from the bottom, a tap to add.
 */
export function AddSheet({ photoId }: { photoId: string }) {
  // Another photo: other pictures.
  return <PhotoAddSheet key={photoId} photoId={photoId} />;
}

function PhotoAddSheet({ photoId }: { photoId: string }) {
  const t = useT();
  const open = useBeginner((s) => s.sheet === 'add');
  const phone = useIsPhone();
  const pictures = usePictures(photoId, open);
  const search = useRef<HTMLInputElement>(null);
  const returnTo = useRef<ReturnTo | null>(null);
  // Typing finds at once. Not under a finger: the keyboard would cover the
  // sheet before anything was asked for.
  useEffect(() => {
    if (!open || phone) return;
    if (window.matchMedia('(pointer: coarse)').matches) return;
    search.current?.focus();
  }, [open, phone]);

  const panel = (
    <AddPanel
      photoId={photoId}
      pictures={pictures}
      inputRef={search}
      returnTo={returnTo}
    />
  );
  if (phone) {
    return (
      <PhoneSheet
        title={t('Add')}
        open={open}
        onOpenChange={(next) => !next && close()}
        className="[--drawer-content-max-height:calc(100dvh-1rem)]!"
      >
        {panel}
      </PhoneSheet>
    );
  }
  return (
    <FloatingSheet
      title={t('Add')}
      open={open}
      onClose={close}
      // A tablet held upright: just over the dock, in reach (design 402-T).
      // While a tile is dragged, gone from sight and from under the pointer:
      // it can cover the whole photo the tile is for.
      className="top-1/2 max-h-[calc(100%-32px)] w-[640px] -translate-y-1/2 pointer-coarse:portrait:top-auto pointer-coarse:portrait:bottom-[92px] pointer-coarse:portrait:max-h-[calc(100%-108px)] pointer-coarse:portrait:translate-y-0 transition-opacity has-data-dragged:pointer-events-none has-data-dragged:opacity-0 motion-reduce:transition-none"
    >
      {panel}
    </FloatingSheet>
  );
}
