'use client';

import { useEffect, useState } from 'react';

import { letGoOfUrl } from '../../../shared/lib/image';
import { readWorkThumb } from '../lib/repository';

/*
 * Works' thumbnails, read from the device only when one is about to show:
 * thousands of works open with Home, a screenful of pictures. The ones shown
 * last are kept ready, so going back over them reads nothing.
 */

/** How many are kept ready beyond those showing. */
const KEPT = 600;

type Thumb = {
  /** Which picture it is (`Work.picture`). */
  picture: number;
  url: string | null;
  /** How many cards show it now. */
  shown: number;
};

/** By work id, the ones shown longest ago first. */
const thumbs = new Map<string, Thumb>();

function trim() {
  if (thumbs.size <= KEPT) return;
  let spare = thumbs.size - KEPT;
  for (const [id, thumb] of thumbs) {
    if (!spare) return;
    if (thumb.shown) continue;
    forgetThumb(id);
    spare -= 1;
  }
}

/** Lets a work's thumbnail go: it was forgotten. */
export function forgetThumb(id: string) {
  const thumb = thumbs.get(id);
  thumbs.delete(id);
  if (thumb?.url) letGoOfUrl(thumb.url);
}

export function forgetThumbs() {
  for (const id of [...thumbs.keys()]) forgetThumb(id);
}

/** Cards that wait for theirs, in the order they came on the screen. */
const waiting: (() => Promise<void>)[] = [];
let reading = 0;
/** How many are read at once. */
const AT_ONCE = 16;

/** What a frame may spend making thumbnails ready: Chromium takes about a millisecond for each. */
const FRAME_MS = 4;
const made: (() => void)[] = [];
let isMaking = false;

/** Makes those read ready, a few a frame, so scrolling never waits for them. */
function make() {
  isMaking = made.length > 0;
  if (!isMaking) return;
  requestAnimationFrame(() => {
    const until = performance.now() + FRAME_MS;
    do made.shift()?.();
    while (made.length && performance.now() < until);
    make();
  });
}

function next() {
  while (reading < AT_ONCE) {
    const read = waiting.shift();
    if (!read) return;
    reading += 1;
    void read().finally(() => {
      reading -= 1;
      next();
    });
  }
}

/** A work's thumbnail in bytes of its own: a card's picture isn't lost as its file is written over. */
async function bytesOf(id: string): Promise<Blob | null> {
  for (let turn = 0; turn < 3; turn++) {
    const file = await readWorkThumb(id).catch(() => null);
    if (!file) return null;
    // Written over as it is read: read again.
    const bytes = await file.arrayBuffer().catch(() => null);
    if (bytes) return new Blob([bytes], { type: file.type });
  }
  return null;
}

/**
 * Reads a work's thumbnail for a card, and tells it: at once when it is
 * here, else once it is read. A card gone before its turn asks for nothing.
 */
function ask(
  id: string,
  picture: number,
  isShown: () => boolean,
  tell: (url: string | null) => void,
) {
  waiting.push(async () => {
    const thumb = thumbs.get(id);
    if (!thumb || !isShown()) return;
    if (thumb.picture === picture) return tell(thumb.url);
    const file = await bytesOf(id);
    if (!isShown()) return;
    made.push(() => {
      if (!isShown()) return;
      const before = thumb.url;
      // Forgotten meanwhile, or another card of it was first.
      if (thumbs.get(id) === thumb && thumb.picture !== picture) {
        thumb.url = file ? URL.createObjectURL(file) : null;
        thumb.picture = picture;
        if (before) letGoOfUrl(before);
      }
      tell(thumb.url);
    });
    if (!isMaking) make();
  });
  next();
}

/**
 * A work's thumbnail, ready to show: read when a card shows it, and null
 * until then. While a new one is read, the one before it stays.
 */
export function useWorkThumb(
  id: string,
  picture: number | null,
): string | null {
  const [url, setUrl] = useState(() => thumbs.get(id)?.url ?? null);
  useEffect(() => {
    if (picture === null) return;
    let isShown = true;
    // The last shown goes last.
    const thumb = thumbs.get(id) ?? { picture: -1, url: null, shown: 0 };
    thumbs.delete(id);
    thumbs.set(id, thumb);
    thumb.shown += 1;
    if (thumb.picture === picture) setUrl(thumb.url);
    else ask(id, picture, () => isShown, setUrl);
    return () => {
      isShown = false;
      thumb.shown -= 1;
      trim();
    };
  }, [id, picture]);
  return picture === null ? null : url;
}
