import { LOOK_NUMBERS, lookSizes } from '@photo/engine';
import { create } from 'zustand';

import { files } from '../../../shared/platform';
import { worksKept } from './store';
import { inWorkTurn, onForgetLists } from './turns';

/*
 * What the photos show, as numbers words are compared with (the `looks`
 * model's, engine `closeness`), so each photo is looked at once:
 *   library/looks/<n>   512 photos: how long its list is (4 bytes), the list
 *                       (the model, and each photo's id and when it was
 *                       looked at), then their numbers
 * A new photo writes its own file again, not all of them. Kept on this
 * device only, and as good as gone when it doesn't read: the photos are
 * looked at again.
 */

const FOLDER = 'library/looks';
const EACH = 512;

type Place = { id: string; at: number } | null;

/** A photo looked at: its numbers, and the `updatedAt` it had. */
export type Look = { id: string; at: number; numbers: Int8Array };

type Kept = {
  model: string;
  places: Place[];
  /** Every photo's numbers, one after another, by their place. */
  numbers: Int8Array;
  /** How large each photo's are together (`lookSizes`). */
  sizes: Float32Array;
  placeOf: Map<string, number>;
};

/** How many are looked at, which changes as they are; null until read. */
export const useLooksStore = create<{ count: number | null }>()(() => ({
  count: null,
}));

let kept: Kept | null = null;

const none = (model: string): Kept => ({
  model,
  places: [],
  numbers: new Int8Array(0),
  sizes: new Float32Array(0),
  placeOf: new Map(),
});

const tell = () =>
  useLooksStore.setState({ count: kept ? kept.placeOf.size : null });

/** One file's photos; null when it isn't the model's, or doesn't read. */
async function readFile(
  n: number,
  model: string,
): Promise<{ places: Place[]; numbers: Int8Array } | 'none' | null> {
  const file = await files().read(`${FOLDER}/${n}`);
  if (!file) return 'none';
  try {
    const bytes = await file.arrayBuffer();
    const length = new DataView(bytes).getUint32(0, true);
    const said = JSON.parse(
      new TextDecoder().decode(new Uint8Array(bytes, 4, length)),
    ) as { model?: string; photos?: ([string, number] | null)[] };
    const photos = said.photos ?? [];
    const numbers = new Int8Array(bytes, 4 + length);
    const isWhole = numbers.length === photos.length * LOOK_NUMBERS;
    if (said.model !== model || !isWhole) return null;
    return {
      places: photos.map((each) => each && { id: each[0], at: each[1] }),
      numbers,
    };
  } catch {
    return null;
  }
}

async function load(model: string): Promise<Kept> {
  if (kept?.model === model) return kept;
  const next = none(model);
  const parts: Int8Array[] = [];
  for (let n = 0; ; n++) {
    const part = await readFile(n, model);
    if (part === 'none') break;
    // Its room stays, for photos to come: the files after it keep theirs.
    const places = part?.places ?? [];
    const numbers = new Int8Array(EACH * LOOK_NUMBERS);
    if (part) numbers.set(part.numbers.subarray(0, numbers.length));
    parts.push(numbers);
    for (let i = 0; i < EACH; i++) {
      const place = places[i] ?? null;
      if (place && !next.placeOf.has(place.id)) {
        next.placeOf.set(place.id, next.places.length);
        next.places.push(place);
      } else next.places.push(null);
    }
  }
  next.numbers = new Int8Array(parts.length * EACH * LOOK_NUMBERS);
  parts.forEach((part, n) => {
    next.numbers.set(part, n * EACH * LOOK_NUMBERS);
  });
  next.sizes = lookSizes(next.numbers);
  // One that has gone is close to nothing.
  next.places.forEach((place, n) => {
    if (!place) next.sizes[n] = 0;
  });
  kept = next;
  tell();
  return next;
}

async function write(now: Kept, n: number) {
  const from = n * EACH;
  const places = now.places.slice(from, from + EACH);
  while (places.length && !places.at(-1)) places.pop();
  const list = new TextEncoder().encode(
    JSON.stringify({
      model: now.model,
      photos: places.map((place) => place && [place.id, place.at]),
    }),
  );
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, list.length, true);
  await files().write(
    `${FOLDER}/${n}`,
    new Blob([
      length,
      list,
      now.numbers.slice(
        from * LOOK_NUMBERS,
        (from + places.length) * LOOK_NUMBERS,
      ),
    ]),
  );
}

/** What is kept of the photos for this model, read the first time. */
export const loadLooks = (model: string): Promise<Kept> =>
  inWorkTurn('list:looks', () => load(model));

/** Keeps what photos show; photos that are `gone` give their room. */
export const keepLooks = (
  model: string,
  looks: readonly Look[],
  gone: readonly string[] = [],
): Promise<void> =>
  inWorkTurn('list:looks', async () => {
    if (!worksKept()) return;
    const now = await load(model);
    const changed = new Set<number>();
    for (const id of gone) {
      const place = now.placeOf.get(id);
      if (place === undefined) continue;
      now.places[place] = null;
      now.sizes[place] = 0;
      now.placeOf.delete(id);
      changed.add(Math.floor(place / EACH));
    }
    let free = 0;
    for (const { id, at, numbers } of looks) {
      let place = now.placeOf.get(id);
      if (place === undefined) {
        while (free < now.places.length && now.places[free]) free++;
        place = free;
        if (place === now.places.length) {
          for (let i = 0; i < EACH; i++) now.places.push(null);
          const more = new Int8Array(now.places.length * LOOK_NUMBERS);
          more.set(now.numbers);
          now.numbers = more;
          const sizes = new Float32Array(now.places.length);
          sizes.set(now.sizes);
          now.sizes = sizes;
        }
      }
      now.places[place] = { id, at };
      now.placeOf.set(id, place);
      now.numbers.set(numbers, place * LOOK_NUMBERS);
      now.sizes[place] = lookSizes(numbers)[0];
      changed.add(Math.floor(place / EACH));
    }
    tell();
    for (const n of changed) await write(now, n);
  });

/** What is in memory goes, when this device keeps the library no more. */
onForgetLists('looks', () => {
  kept = null;
  tell();
});
