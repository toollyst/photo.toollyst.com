'use client';

import { type Photo, useShownPicture, useT } from '@photo/editor';
import { hexOfRgb } from '@photo/engine';
import { useEffect } from 'react';

import { meanAt } from '../../lib/mean-color';
import { endColorDrop, useColorDrop } from '../../model/tools/color-drop';
import { Dropper } from './dropper';

/** Over whatever is in hand while a color is picked off the photo, as it shows; Escape or a press elsewhere calls it off. */
export function ColorDropper({ photo }: { photo: Photo }) {
  const asked = useColorDrop((s) => s.asked);
  return asked?.photoId === photo.id ? (
    <Asked photoId={photo.id} onPick={asked.onPick} />
  ) : null;
}

function Asked({
  photoId,
  onPick,
}: {
  photoId: string;
  onPick: (color: string) => void;
}) {
  const t = useT();
  const picture = useShownPicture(photoId, true);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      endColorDrop();
    };
    const onDown = ({ target }: PointerEvent) => {
      if (target instanceof Element && target.closest('[data-dropper]')) return;
      endColorDrop();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pointerdown', onDown, true);
      endColorDrop();
    };
  }, []);
  return (
    <Dropper
      picture={picture}
      label={t('Pick a color from the photo')}
      busy={!picture}
      onPick={async (place) => {
        const rgb = picture && meanAt(picture, place);
        endColorDrop();
        if (rgb) onPick(hexOfRgb(rgb));
      }}
    />
  );
}
