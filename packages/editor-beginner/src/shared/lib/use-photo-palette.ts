'use client';

import type { Photo } from '@photo/editor';
import { palette } from '@photo/engine';
import { useEffect, useState } from 'react';

/** Read from a small copy: a few thousand pixels say the colors well. */
const SIDE = 64;
const found = new Map<string, string[]>();

async function colorsOf(url: string, count: number): Promise<string[]> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const scale = SIDE / Math.max(image.naturalWidth, image.naturalHeight, 1);
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return [];
  context.drawImage(image, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height);
  return palette(pixels, count).map((entry) => entry.color);
}

/**
 * The photo's main colors (#rrggbb), most used first: colors for text and
 * shapes that belong with the picture. Empty until they are read.
 */
export function usePhotoPalette(photo: Photo, count = 5): string[] {
  const url = photo.source.thumbUrl;
  const key = `${url}|${count}`;
  const [colors, setColors] = useState<string[]>(() => found.get(key) ?? []);
  const [shownFor, setShownFor] = useState(key);
  if (shownFor !== key) {
    setShownFor(key);
    setColors(found.get(key) ?? []);
  }
  useEffect(() => {
    if (found.has(key)) return;
    let live = true;
    colorsOf(url, count)
      .then((read) => {
        found.set(key, read);
        if (live) setColors(read);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [key, url, count]);
  return colors;
}
