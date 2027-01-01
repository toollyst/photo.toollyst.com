'use client';

import { cn, ImageStage, inputAt, stageOf, usePhotoStore } from '@photo/editor';
import { type CSSProperties, useEffect } from 'react';

/**
 * An open photo as it is now, only looked at, on a stage beside the one
 * worked on or in a window of its own: a press moves it. `view` names its
 * zoom and place among the stages'.
 */
export function LookedAt({
  photoId,
  view,
  ratio,
  className,
  style,
}: {
  photoId: string;
  view: string;
  ratio?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const results = usePhotoStore((s) => s.results[photoId]);
  const busy = usePhotoStore((s) => !!s.computing[photoId]);
  // One open and never looked at yet has no picture of its layers.
  useEffect(() => {
    void usePhotoStore.getState().computePhoto(photoId);
  }, [photoId]);
  if (!photo) return null;
  const image = stageOf(photoId, inputAt(photo, results, photo.steps.length));
  return (
    <ImageStage
      image={
        image.frame
          ? { ...image, frame: { ...image.frame, beside: true } }
          : image
      }
      alt={photo.name}
      busy={busy}
      zoom={view}
      ratio={ratio}
      aside
      hand="pan"
      className={cn('isolate bg-dots', className)}
      style={style}
    />
  );
}
