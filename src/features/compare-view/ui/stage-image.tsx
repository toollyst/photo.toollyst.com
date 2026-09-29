'use client';

import { renderEngine } from '@photo/engine';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/src/shared/lib/utils';

/**
 * Something the stage can show: a file by URL, or pixels that live in the
 * render worker, fetched by photo and frame key.
 */
export type StageImage = {
  width: number;
  height: number;
  thumbUrl?: string;
  url?: string;
  frame?: { photoId: string; key: string; version: string };
};

type StageLayerProps = {
  image: StageImage;
  alt: string;
  /** Displayed size in CSS pixels. */
  size: { width: number; height: number };
  className?: string;
};

/** Draws worker pixels at display resolution. Keeps the last picture until the next one is ready. */
function FrameCanvas({
  photoId,
  frameKey,
  version,
  size,
  thumbUrl,
  alt,
  className,
}: {
  photoId: string;
  frameKey: string;
  version: string;
  size: { width: number; height: number };
  thumbUrl?: string;
  alt: string;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` changes when the pixels do
  useEffect(() => {
    let cancelled = false;
    let loaded: ImageBitmap | null = null;
    renderEngine
      .frame(photoId, frameKey)
      .then((next) => {
        if (cancelled) next.close();
        else {
          loaded = next;
          setBitmap(next);
        }
      })
      .catch(() => {
        // Not calculated yet; the next version brings it.
      });
    return () => {
      cancelled = true;
      loaded?.close();
    };
  }, [photoId, frameKey, version]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !bitmap) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(size.width * ratio));
    canvas.height = Math.max(1, Math.round(size.height * ratio));
    const context = canvas.getContext('2d');
    if (!context) return;
    context.imageSmoothingQuality = 'high';
    try {
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    } catch {
      // Replaced while resizing; the new bitmap draws next.
    }
  }, [bitmap, size.width, size.height]);

  return (
    <>
      {!bitmap && thumbUrl ? (
        <Image
          src={thumbUrl}
          alt=""
          fill
          unoptimized
          className={cn('object-contain blur-sm', className)}
        />
      ) : null}
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={alt}
        className={cn('absolute inset-0 size-full', className)}
      />
    </>
  );
}

export function StageLayer({ image, alt, size, className }: StageLayerProps) {
  if (image.frame) {
    return (
      <FrameCanvas
        photoId={image.frame.photoId}
        frameKey={image.frame.key}
        version={image.frame.version}
        size={size}
        thumbUrl={image.thumbUrl}
        alt={alt}
        className={className}
      />
    );
  }
  return (
    <Image
      src={image.url ?? image.thumbUrl ?? ''}
      alt={alt}
      fill
      unoptimized
      className={cn('object-contain', className)}
    />
  );
}
