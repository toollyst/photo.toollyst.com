'use client';

import type { MediaClip } from '@photo/doc';
import { ClipPictures, cn, drawClip } from '@photo/editor';
import type { TimelineTrack } from '@photo/engine';
import { useEffect, useRef } from 'react';

/** Which part of the timeline is seen, in pixels from its start. */
export type Seen = { from: number; to: number };

/** The pictures of every clip shown, got once; let go a little after the last is gone. */
let shared: { pictures: ClipPictures; users: number } | null = null;

function usePictures(see: () => void) {
  const last = useRef(see);
  useEffect(() => {
    last.current = see;
  });
  useEffect(() => {
    shared ??= { pictures: new ClipPictures(), users: 0 };
    const own = shared;
    own.users += 1;
    const stop = own.pictures.watch(() => last.current());
    last.current();
    return () => {
      stop();
      own.users -= 1;
      setTimeout(() => {
        if (own.users) return;
        own.pictures.close();
        if (shared === own) shared = null;
      }, 500);
    };
  }, []);
}

/** What a clip plays, on its bar: pictures along it, and its sound as a wave. */
export function ClipPicture({
  clip,
  track,
  scale,
  seen,
  className,
}: {
  clip: MediaClip;
  track: TimelineTrack | undefined;
  /** Pixels a second. */
  scale: number;
  seen: Seen;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const start = clip.start * scale;
  const long = (clip.end - clip.start) * scale;
  const left = Math.max(0, Math.floor(seen.from - start));
  const width = Math.min(long, Math.ceil(seen.to - start)) - left;
  const { fadeIn = 0, fadeOut = 0 } = track ?? {};
  const seconds = clip.end - clip.start;
  const draw = () => {
    const element = canvas.current;
    if (!element || !shared || width <= 0) return;
    drawClip(element, shared.pictures, {
      asset: clip.asset,
      from: clip.from,
      speed: clip.speed,
      volume: clip.volume / 100,
      loudness: (t) =>
        Math.min(1, fadeIn ? t / fadeIn : 1) *
        Math.min(1, fadeOut ? (seconds - t) / fadeOut : 1),
      scale,
      left,
      width,
      height: element.clientHeight,
      isFilm: clip.kind === 'video',
    });
  };
  usePictures(draw);
  // Whatever of it is another, it is drawn again.
  useEffect(draw);
  if (width <= 0) return null;
  return (
    <canvas
      ref={canvas}
      data-clip-picture={clip.kind}
      className={cn('pointer-events-none absolute inset-y-0 h-full', className)}
      style={{ left, width }}
    />
  );
}
