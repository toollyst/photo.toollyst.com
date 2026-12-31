'use client';

import {
  BRUSH_SIZE,
  BrushHandles,
  type Photo,
  setBrush,
  type ToolStageProps,
  useBrush,
  usePhotoStore,
  usePieces,
  useT,
} from '@photo/editor';
import type { Stroke } from '@photo/engine';
import { useEffect } from 'react';

import { useBrushHand } from '../../../shared/lib/use/use-brush-hand';
import { usePaintedPictures } from '../lib/use-pictures';
import {
  HISTORY_BRUSH,
  paint,
  paintsWith,
  useHistoryBrush,
} from '../model/paint';
import { PaintedStrokes } from './painted-strokes';

function Painting({
  photo,
  image,
}: { photo: Photo } & Pick<ToolStageProps, 'image'>) {
  const t = useT();
  const strokes = usePieces<Stroke>(photo.id);
  const soft = useHistoryBrush((s) => s.soft);
  const { was, under } = usePaintedPictures(photo);
  const { size } = useBrush(HISTORY_BRUSH);
  useBrushHand({
    size: {
      get: () => Math.sqrt(size / BRUSH_SIZE.max),
      set: (at) => setBrush(HISTORY_BRUSH, { size: at * at * BRUSH_SIZE.max }),
    },
    soft: {
      get: () => useHistoryBrush.getState().soft,
      set: (soft) => useHistoryBrush.setState({ soft }),
    },
  });
  useEffect(() => paintsWith(photo.id, { was, under }), [photo.id, was, under]);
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
