import { maskJob } from '@photo/doc';
import { stableStringify } from '@photo/engine';
import { useEffect } from 'react';
import { create } from 'zustand';

import {
  layerFrame,
  maskSmall,
  type Photo,
  usePhotoStore,
} from '../../../entities/photo';
import { useTools } from '../../../shared/tools';

/*
 * A layer's mask as the layers' list shows it, white where it shows. Only
 * what is on the screen is drawn, one at a time, as the photo rests; no
 * model is asked for it. The one before stays until the next is there.
 */

/** How long its longer side is, in pixels: twice what the list shows. */
const SIDE = 64;

export type MaskThumb = {
  /** What it was drawn of. */
  name: string;
  width: number;
  height: number;
  /** A byte a pixel; null when only a model could tell. */
  data: Uint8Array<ArrayBuffer> | null;
};

export const useMaskThumbs = create<Record<string, MaskThumb | undefined>>(
  () => ({}),
);

const keyOf = (photoId: string, id: string) => `${photoId} ${id}`;

/** What the list shows now, by key: how many show it. */
const wanted = new Map<string, { photoId: string; id: string; by: number }>();
let asking = false;

const names = new WeakMap<Photo, Map<string, string | null>>();

/** What a layer's mask is drawn of, by name; null when it has none. */
function nameOf(photo: Photo, id: string): string | null {
  const known = names.get(photo) ?? new Map<string, string | null>();
  names.set(photo, known);
  const before = known.get(id);
  if (before !== undefined) return before;
  const made = maskJob(photo, id);
  const { width, height } = layerFrame(photo);
  const name = made
    ? `${width}×${height} ${stableStringify([made.job.parts, made.job.feather, made.job.invert, made.job.modify ?? null])}`
    : null;
  known.set(id, name);
  return name;
}

/** The next that isn't as it is now. */
function next() {
  const { photos, computing } = usePhotoStore.getState();
  if (useTools.getState().following) return null;
  for (const [key, { photoId, id }] of wanted) {
    const photo = photos[photoId];
    if (!photo || computing[photoId]) continue;
    const name = nameOf(photo, id);
    if (name && useMaskThumbs.getState()[key]?.name !== name) {
      return { key, photo, id, name };
    }
  }
  return null;
}

async function drawNext() {
  const found = !asking && next();
  if (!found) return;
  asking = true;
  const { key, photo, id, name } = found;
  const frame = layerFrame(photo);
  const by = Math.min(1, SIDE / Math.max(frame.width, frame.height));
  const size = {
    width: Math.max(1, Math.round(frame.width * by)),
    height: Math.max(1, Math.round(frame.height * by)),
  };
  const made = maskJob(photo, id);
  let data: MaskThumb['data'] = null;
  try {
    if (made) data = (await maskSmall(photo.id, made, size)).data;
  } catch {
    // Only a model could tell: its sign stands for it.
  }
  asking = false;
  if (wanted.has(key)) {
    useMaskThumbs.setState({ [key]: { name, ...size, data } });
  }
  void drawNext();
}

let looking = false;
/** Once what changed is over: a photo changed is being calculated by then. */
function lookSoon() {
  if (looking) return;
  looking = true;
  queueMicrotask(() => {
    looking = false;
    void drawNext();
  });
}

let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  usePhotoStore.subscribe(lookSoon);
  useTools.subscribe((state, before) => {
    if (before.following && !state.following) void drawNext();
  });
}

/** The picture of a layer's mask while it is on the screen; null until it is there. */
export function useMaskThumb(photoId: string, id: string): MaskThumb | null {
  const key = keyOf(photoId, id);
  useEffect(() => {
    listen();
    const known = wanted.get(key);
    wanted.set(key, { photoId, id, by: (known?.by ?? 0) + 1 });
    void drawNext();
    return () => {
      const now = wanted.get(key);
      if (!now) return;
      if (now.by > 1) wanted.set(key, { ...now, by: now.by - 1 });
      else {
        wanted.delete(key);
        useMaskThumbs.setState({ [key]: undefined });
      }
    };
  }, [key, photoId, id]);
  return useMaskThumbs((s) => s[key]) ?? null;
}
