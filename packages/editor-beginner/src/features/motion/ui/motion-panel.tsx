'use client';

import type { Photo } from '@photo/editor';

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
  const mode = useMotion((s) => modeOf(photo, s.mode));
  const Part = mode === 'timeline' ? Timeline : Frames;
  return <Part photo={photo} className={className} />;
}
