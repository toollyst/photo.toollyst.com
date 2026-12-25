'use client';

import {
  BrushHandles,
  type Photo,
  type ToolStageProps,
  usePhotoStore,
  usePieces,
  useT,
} from '@photo/editor';
import type { Stroke } from '@photo/engine';

import { usePaintedPictures } from '../lib/use-pictures';
import { HISTORY_BRUSH, paint, useHistoryBrush } from '../model/paint';
import { PaintedStrokes } from './painted-strokes';

const NONE: readonly Stroke[] = [];

function Painting({
  photo,
  image,
}: { photo: Photo } & Pick<ToolStageProps, 'image'>) {
  const t = useT();
  const waiting = usePieces<Stroke>(photo.id);
  const fresh = useHistoryBrush((s) => s.fresh[photo.id] ?? NONE);
  const soft = useHistoryBrush((s) => s.soft);
  const { was, under } = usePaintedPictures(photo);
  const strokes = [...fresh, ...waiting];
  return (
    <BrushHandles
      tool={HISTORY_BRUSH}
      strokes={strokes}
      feather={0}
      invert={false}
      // Until the picture they show is here.
      tinted={!was}
      shown={
        was
          ? (live) => (
              <PaintedStrokes
                strokes={strokes}
                live={live && { ...live, soft }}
                was={was}
                under={under}
                image={image}
              />
            )
          : undefined
      }
      bar={false}
      image={image}
      label={t('History brush')}
      about={t(
        'Paint where the photo should be as it was. Erase takes that back.',
      )}
      onStroke={(stroke) => paint(photo.id, { ...stroke, soft })}
    />
  );
}

/** Paints the photo back as it was at a moment, and shows it there under the hand. */
export function HistoryBrushStage({ photoId, image }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Painting photo={photo} image={image} /> : null;
}
