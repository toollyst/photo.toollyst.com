import type { Size } from '../core/types';
import type { RenderContext, Shots } from '../layers/define';

/*
 * Worker only. A layer's shots, a few of them in hand at a time: this photo
 * and the others it is merged with.
 */

export type HeldShots = {
  /** How many there are, this photo the first. */
  count: number;
  /** Which photo shot `k` is; this one has no name here. */
  idOf: (k: number) => string | null;
  sizes: Size[];
  /** Shot `k`'s pixels, in hand until others were asked for since. */
  get: (k: number) => Promise<ImageBitmap>;
  /** Rows `from` up to `to` of shot `k` alone, the caller's to close. */
  rows: (k: number, from: number, to: number) => Promise<ImageBitmap>;
};

const cutRows = (picture: ImageBitmap, from: number, to: number) =>
  createImageBitmap(picture, 0, from, picture.width, to - from);

/** This photo and `ids` (those that are open), the last `room` asked for held. */
export async function heldShots(
  input: ImageBitmap,
  ids: readonly string[],
  context: Pick<RenderContext, 'photo' | 'shots'>,
  room: number,
): Promise<HeldShots> {
  const shots: Shots = context.shots ?? {
    take: async (id) => context.photo(id),
    done: () => {},
    size: async (id) => context.photo(id),
    rows: async (id, from, to) => {
      const photo = context.photo(id);
      return photo && cutRows(photo, from, to);
    },
  };
  const there: string[] = [];
  const sizes = [{ width: input.width, height: input.height }];
  for (const id of ids) {
    const size = await shots.size(id);
    if (!size) continue;
    there.push(id);
    sizes.push({ width: size.width, height: size.height });
  }
  const held: string[] = [];
  return {
    count: there.length + 1,
    sizes,
    idOf: (k) => there[k - 1] ?? null,
    async get(k) {
      if (!k) return input;
      const id = there[k - 1];
      const at = held.indexOf(id);
      if (at >= 0) held.splice(at, 1);
      else if (held.length >= room) {
        while (held.length >= room) shots.done(held.shift() as string);
        // What they took is closed in a task of its own, before more is read.
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      const shot = await shots.take(id);
      if (!shot) throw new Error('A photo to merge is gone.');
      held.push(id);
      return shot;
    },
    async rows(k, from, to) {
      const rows = k
        ? await shots.rows(there[k - 1], from, to)
        : await cutRows(input, from, to);
      if (!rows) throw new Error('A photo to merge is gone.');
      return rows;
    },
  };
}
