'use client';

import { cn } from '@photo/editor';
import { type ReactNode, useEffect, useRef, useSyncExternalStore } from 'react';

import type { TilePictures } from '../lib/tile-picture';

/** Device pixels a picture is drawn at, at most: past 2 none can tell. */
export const MOST_RATIO = 2;

/**
 * What a layer does, on the middle of the photo at the tile's own pixels
 * (never scaled down again, so a fine effect stays seen). Its icon until
 * it is drawn, and when it can't be.
 */
export function TilePicture({
  id,
  pictures,
  icon,
  className,
}: {
  id: string;
  pictures: TilePictures;
  /** Shown until it is drawn. */
  icon?: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const url = useSyncExternalStore(
    pictures.subscribe,
    () => pictures.url(id),
    () => null,
  );
  // Drawn only while the tile is in view.
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return pictures.unsee(id);
        // Its size laid out, whatever the sheet's opening scales it to.
        const { width, height } = getComputedStyle(box);
        const ratio = Math.min(MOST_RATIO, window.devicePixelRatio);
        pictures.see(id, {
          width: Math.floor(Number.parseFloat(width) * ratio),
          height: Math.floor(Number.parseFloat(height) * ratio),
        });
      },
      { root: box.closest('[data-tiles]') },
    );
    observer.observe(box);
    return () => {
      observer.disconnect();
      pictures.unsee(id);
    };
  }, [id, pictures]);
  return (
    <span
      ref={ref}
      className={cn(
        'flex items-center justify-center overflow-hidden',
        className,
      )}
    >
      {url ? (
        // biome-ignore lint/performance/noImgElement: a picture made here, by its blob
        <img
          src={url}
          alt=""
          decoding="sync"
          draggable={false}
          className="size-full object-cover"
        />
      ) : (
        icon
      )}
    </span>
  );
}
