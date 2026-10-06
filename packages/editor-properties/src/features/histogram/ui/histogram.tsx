'use client';

import { type Frame, useT } from '@photo/editor';
import { renderEngine } from '@photo/engine';
import { cn } from '@photo/ui/lib/utils';
import { useEffect, useState } from 'react';
import { channelPaths, countChannels, HISTOGRAM_HEIGHT } from '../lib/count';

/** The long side, in pixels, of the copy the histogram counts. */
const SAMPLE_SIDE = 256;

type Paths = ReturnType<typeof channelPaths>;

/** Counts a small copy of the frame's pixels. */
async function pathsOf(photoId: string, frame: Frame): Promise<Paths> {
  const bitmap = await renderEngine.frame(photoId, frame.key, {
    maxSide: SAMPLE_SIDE,
    preview: frame.preview,
  });
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('No 2D canvas.');
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    return channelPaths(countChannels(data));
  } finally {
    bitmap.close();
  }
}

/**
 * Red, green and blue levels of a frame, from dark (left) to bright (right).
 * Keeps the last graph until the next is ready, and its height never changes.
 */
export function Histogram({
  photoId,
  frame,
  className,
  decorative = false,
}: {
  photoId: string;
  frame: Frame;
  className?: string;
  /** Behind something else (the curve editor): not announced. */
  decorative?: boolean;
}) {
  const t = useT();
  const [paths, setPaths] = useState<Paths | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` changes when the pixels do
  useEffect(() => {
    let cancelled = false;
    pathsOf(photoId, frame)
      .then((next) => {
        if (!cancelled) setPaths(next);
      })
      .catch(() => {
        // Not calculated yet; the next version brings it.
      });
    return () => {
      cancelled = true;
    };
  }, [photoId, frame.key, frame.version, frame.preview]);

  return (
    <svg
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : t('Histogram')}
      aria-hidden={decorative || undefined}
      viewBox={`0 0 256 ${HISTOGRAM_HEIGHT}`}
      preserveAspectRatio="none"
      className={cn('block h-16 w-full rounded-lg bg-muted', className)}
    >
      {paths ? (
        <>
          <path
            data-channel="red"
            d={paths.red}
            className="fill-histogram-red/45"
          />
          <path
            data-channel="green"
            d={paths.green}
            className="fill-histogram-green/45"
          />
          <path
            data-channel="blue"
            d={paths.blue}
            className="fill-histogram-blue/45"
          />
        </>
      ) : null}
    </svg>
  );
}
