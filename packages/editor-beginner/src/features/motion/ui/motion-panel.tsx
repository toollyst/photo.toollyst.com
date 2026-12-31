'use client';

import { type Photo, watchTimeline } from '@photo/editor';
import { useEffect } from 'react';

import { modeOf, useMotion } from '../model/motion';
import { Frames } from './frames';
import { Timeline } from './timeline';

/** Under the photo while it is made to move: its timeline, or its frames. */
export function MotionPanel({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  // Gone to and played before anything moves too.
  const { id } = photo;
  useEffect(() => {
    const stop = watchTimeline(id, () => {});
    return () => {
      stop();
      // What was picked is of that photo.
      useMotion.setState({ keys: [], frames: [0], view: false });
    };
  }, [id]);
  const mode = useMotion((s) => modeOf(photo, s.mode));
  const Part = mode === 'timeline' ? Timeline : Frames;
  return <Part photo={photo} className={className} />;
}
