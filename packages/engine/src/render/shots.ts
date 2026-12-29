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
  /** Shot `k`'s pixels, in hand until others were asked for since. */
  get: (k: number) => Promise<ImageBitmap>;
};

/** This photo and `ids` (those that are open), the last `room` asked for held. */
export async function heldShots(
  input: ImageBitmap,
  ids: readonly string[],
  context: Pick<RenderContext, 'photo' | 'shots'>,
  room: number,
): Promise<HeldShots & { sizes: { width: number; height: number }[] }> {
  const shots: Shots = context.shots ?? {
    take: async (id) => context.photo(id),
    done: () => {},
  };
  const there: string[] = [];
  const sizes = [{ width: input.width, height: input.height }];
  for (const id of ids) {
    const shot = await shots.take(id);
    if (!shot) continue;
    there.push(id);
    sizes.push({ width: shot.width, height: shot.height });
    shots.done(id);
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
      else {
        while (held.length >= room) shots.done(held.shift() as string);
      }
      const shot = await shots.take(id);
      if (!shot) throw new Error('A photo to merge is gone.');
      held.push(id);
      return shot;
    },
  };
}
