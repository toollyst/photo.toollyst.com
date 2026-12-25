'use client';

import { type Photo, useSelectionBox, useT } from '@photo/editor';
import { useState } from 'react';

import { areaName } from '../../../shared/lib/area-name';

/**
 * What is selected of the photo, said once as it changes to those who don't
 * see the line round it: its shape and how large it is.
 */
export function SelectionSaid({ photo }: { photo: Photo }) {
  const t = useT();
  const now = useSelectionBox(photo.id);
  const [said, setSaid] = useState('');
  const { area } = photo;
  const words = !area
    ? said && t('Nothing is selected')
    : now?.current && now.selected
      ? t('{name}, {width} × {height} pixels', {
          name: areaName(area, t),
          width: now.selected.width,
          height: now.selected.height,
        })
      : // Not known yet.
        said;
  if (words !== said) setSaid(words);
  return (
    <p role="status" data-selection-said className="sr-only">
      {words}
    </p>
  );
}
