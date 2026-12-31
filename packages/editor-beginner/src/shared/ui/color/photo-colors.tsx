'use client';

import { colorsOf } from '@photo/doc';
import {
  type ColorSources,
  ColorSourcesContext,
  newSwatch,
  type Photo,
  swatchOnLayers,
  usePhotoStore,
} from '@photo/editor';
import { type ReactNode, useMemo } from 'react';

import { usePhotoPalette } from '../../lib/use/use-photo-palette';
import { openForm } from '../../model/stage/opened-view';
import { dropColor } from '../../model/tools/color-drop';

const COUNT = 7;

/** What every color picker of the editor offers: the photo's own colors, its swatches, and one off the photo. */
export function PhotoColors({
  photo,
  children,
}: {
  photo: Photo;
  children: ReactNode;
}) {
  const palette = usePhotoPalette(photo, COUNT);
  const { id } = photo;
  const swatches = usePhotoStore((s) => s.photos[id]?.library?.swatches);
  const sources = useMemo(
    (): ColorSources => ({
      photo: palette,
      swatches: swatches ?? [],
      drop: (onPick) => dropColor(id, onPick),
      keep: (color) => {
        newSwatch(id, { name: color, color });
      },
      manage: () => openForm(id, 'swatches'),
      subscribe: usePhotoStore.subscribe,
      followed: ({ stepId, at }) => {
        const step = usePhotoStore
          .getState()
          .photos[id]?.steps.find((each) => each.id === stepId);
        const place = step && colorsOf(step).find((each) => each.at === at);
        // One changed by hand since goes its own way.
        return place &&
          swatches?.some(
            (each) => each.id === place.swatch && each.color === place.color,
          )
          ? place.swatch
          : null;
      },
      put: ({ stepId, at }, swatchId) => {
        swatchOnLayers(id, [stepId], swatchId, at);
      },
    }),
    [id, swatches, palette],
  );
  return <ColorSourcesContext value={sources}>{children}</ColorSourcesContext>;
}
