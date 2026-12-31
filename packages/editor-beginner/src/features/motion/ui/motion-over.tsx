'use client';

import { animationOf, timelineOf } from '@photo/doc';
import { type Photo, usePlayer } from '@photo/editor';

import { useMotion } from '../model/motion';
import { FramesOver } from './frames-over';
import { TimelineOver } from './timeline-over';

/** Whether a moment is shown in the photo's place: once something moves, or a later moment is gone to. */
export function useMomentShown(photo: Photo): boolean {
  const on = useMotion((s) => s.on);
  const mode = useMotion((s) => s.mode);
  // Tried from the start, or gone to later than that.
  const isLater = usePlayer(
    (s) => s.photoId === photo.id && (s.isPlaying || s.time > 0),
  );
  return (
    on &&
    (!!timelineOf(photo) ||
      !!animationOf(photo) ||
      (mode === 'timeline' && isLater))
  );
}

/** The moment shown, over the photo. */
export const MotionOver = ({ photo }: { photo: Photo }) =>
  !timelineOf(photo) && animationOf(photo) ? (
    <FramesOver photo={photo} />
  ) : (
    <TimelineOver photo={photo} />
  );
