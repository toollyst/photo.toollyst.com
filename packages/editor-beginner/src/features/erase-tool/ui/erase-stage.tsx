'use client';

import {
  addPiece,
  BrushHandles,
  type ToolStageProps,
  usePieces,
  useT,
} from '@photo/editor';
import type { Stroke } from '@photo/engine';

/** What should go, painted over the photo and tinted until Done. */
export function EraseStage({ photoId, image }: ToolStageProps) {
  const t = useT();
  const strokes = usePieces<Stroke>(photoId);
  return (
    <BrushHandles
      tool="erase"
      strokes={strokes}
      feather={0}
      invert={false}
      tinted
      image={image}
      label={t('Erase')}
      bar={false}
      onStroke={(stroke) => addPiece(photoId, stroke)}
    />
  );
}
