import type { Desk } from '../layers/define';
import type { ModelPictures } from './protocol';
import { type PhotoState, screenOf } from './state';

/*
 * Worker only. Which of the pictures models drew (`model-pictures.ts`) a
 * photo's layers are finished with, at full size and on the smaller copy:
 * the window keeps those with the photo's work and its project file. Known
 * by what each layer is drawn on, so an undo tells of the ones before.
 */

/** Layers told of at most: undone further back, they are found by their pixels all the same. */
const REMEMBERED = 200;

const nameOf = (under: string, size: 'full' | 'copy') => `${size} ${under}`;

/** A layer drawn on what `under` names is finished with the picture `key`. */
export function noteDrew(
  photo: PhotoState,
  under: string,
  { key, size }: Parameters<Desk['drew']>[0],
) {
  photo.drew ??= new Map();
  const { drew } = photo;
  const name = nameOf(under, size);
  if (drew.get(name) === key) return;
  drew.delete(name);
  drew.set(name, key);
  const [oldest] = drew.keys();
  if (drew.size > REMEMBERED) drew.delete(oldest);
  screenOf(photo).drew?.(drewNow(photo));
}

/** The pictures the photo's layers are finished with as they are now, by step id. */
export function drewNow(photo: PhotoState): Record<string, ModelPictures> {
  const now: Record<string, ModelPictures> = {};
  photo.jobs.forEach((job, index) => {
    if (!job.enabled) return;
    const under = photo.chains[index - 1] ?? 'source';
    const of = (size: 'full' | 'copy') => {
      const key = photo.drew?.get(nameOf(under, size));
      // A key begins with the kind of layer it is for.
      return key && job.layers.some(({ kind }) => key.startsWith(`${kind}-`))
        ? { [size]: key }
        : {};
    };
    const pictures = { ...of('full'), ...of('copy') };
    if (Object.keys(pictures).length) now[job.id] = pictures;
  });
  return now;
}
