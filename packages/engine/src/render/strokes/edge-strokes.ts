import { stableStringify } from '../../core/hash';
import type { Size } from '../../core/types';
import type { EdgeSettings, EdgeWork } from '../../selection/edging/edged';
import type { NoiseTable } from '../../selection/edging/noise';
import {
  copied,
  type LaidBefore,
  PAINTED,
  type PaintedTile,
} from '../../selection/edging/strokes';
import { taken } from '../breath';
import { type Asker, SELECTED, selecting } from '../models/answering';
import {
  hex,
  letGoOfPicture,
  pixelsHash,
  planesKept,
} from '../models/model-pictures';

/*
 * Worker only. What strokes on an edge found, kept with the photo as what a
 * model answers is (`answering.ts`): by the picture, the mask they are on
 * and the strokes themselves. Two hundred take seconds to be found again, so
 * a selection or a mask opened again, or on another device, goes on from
 * them: a value of its edge changed finds none again, a stroke added only
 * itself.
 */

const KIND = 'strokes';
/** The hand rests this long (ms) before what it painted is kept: each stroke is no answer of its own. */
const RESTED = 1500;

const PIXELS = PAINTED * PAINTED;
const PARTS = ['held', 'over', 'back', 'times'] as const;

/** Tiles as planes of bytes, one tile after another. */
const TILES = planesKept<LaidBefore>({
  to({ count, tiles }) {
    const numbers = [...tiles.keys()];
    const planes = Object.fromEntries(
      PARTS.map((part) => {
        const all = new Uint8ClampedArray(numbers.length * PIXELS);
        numbers.forEach((number, i) => {
          all.set((tiles.get(number) as PaintedTile)[part], i * PIXELS);
        });
        return [part, all];
      }),
    );
    return { about: { count, numbers }, planes };
  },
  from({ about, planes }) {
    const { count, numbers } = about as { count: number; numbers: number[] };
    if (
      PARTS.some((part) => planes[part]?.length !== numbers.length * PIXELS)
    ) {
      throw new Error('These are no strokes on an edge.');
    }
    const tiles = new Map(
      numbers.map((number, i): [number, PaintedTile] => [
        number,
        Object.fromEntries(
          PARTS.map((part) => {
            const { buffer, byteOffset } = planes[part];
            return [
              part,
              new Uint8Array(buffer, byteOffset + i * PIXELS, PIXELS).slice(),
            ];
          }),
        ) as PaintedTile,
      ]),
    );
    return { count, tiles };
  },
});

const digest = async (data: BufferSource | string) =>
  hex(
    await crypto.subtle.digest(
      'SHA-256',
      typeof data === 'string' ? new TextEncoder().encode(data) : data,
    ),
  ).slice(0, 32);

const digests = new WeakMap<object, Promise<string>>();
/** A mask's bytes by name, worked out once. */
function named(mask: Uint8Array | Uint8ClampedArray): Promise<string> {
  let name = digests.get(mask);
  if (!name) {
    name = digest(mask as Uint8Array<ArrayBuffer>);
    digests.set(mask, name);
  }
  return name;
}

type On = {
  work: EdgeWork;
  settings: EdgeSettings;
  /** The picture they are found in, and how much of it is noise. */
  pixels: ImageBitmap;
  noise: NoiseTable | null;
};

/** What the first stroke, the first two … all of them are kept by, on this mask of this picture. */
async function* keysOf({ work, settings, pixels, noise }: On) {
  const { size, at } = work;
  // Read at once: the picture is only here while it is worked on.
  const hash = pixelsHash(pixels);
  const mask = await named(await taken(work.smooth(settings)));
  const picture = await hash;
  let name = await digest(stableStringify([size, at, mask, noise]));
  for (const { brush, size: wide, points } of settings.strokes) {
    name = await digest(`${name} ${brush} ${wide} ${points.join(' ')}`);
    yield `${KIND}-app-${name}-${picture}`;
  }
}

const finds = ({ strokes }: EdgeSettings) =>
  strokes.some(({ brush }) => brush === 'find');

/** Who asks for what is selected on the photo a layer's mask is of: the strokes on either are kept alike. */
const keeperOf = (asker: Asker): Asker =>
  selecting(asker.answers.photo as Parameters<typeof selecting>[0]);

const tell = (asker: Asker, key: string, { width, height }: Size) =>
  asker.answers.used({
    step: SELECTED,
    size: 'full',
    ask: KIND,
    look: asker.look,
    key,
    on: [width, height],
  });

/** Has the work go on from the most of its strokes that were kept, when none are laid on it yet; whether there were any. */
export async function strokesKept(
  asker: Asker | undefined,
  on: On,
): Promise<boolean> {
  const { work, settings } = on;
  if (!asker || work.painted || !finds(settings)) return false;
  const by = keeperOf(asker);
  const { photo } = by.answers;
  const had = new Set(by.answers.known()?.keys[SELECTED] ?? []);
  let last = '';
  let most: string | undefined;
  for await (const key of keysOf(on)) {
    last = key;
    if (had.has(key)) most = key;
  }
  for (const key of new Set([last, most])) {
    const kept = key ? await TILES.read(key, photo) : null;
    if (!key || !kept) continue;
    work.goesOn(kept);
    names.set(work, { key, photo });
    tell(by, key, work.size);
    return true;
  }
  return false;
}

/** What each work's strokes were kept as last. */
const names = new WeakMap<EdgeWork, { key: string; photo: object }>();
const waiting = new WeakMap<EdgeWork, ReturnType<typeof setTimeout>>();

/** Keeps what is painted on the work once the hand rests, in place of what was before. */
export function keepStrokes(asker: Asker | undefined, on: On) {
  const { work, settings } = on;
  if (!asker) return;
  clearTimeout(waiting.get(work));
  if (!finds(settings) || !work.painted) return;
  const by = keeperOf(asker);
  const { photo } = by.answers;
  const count = settings.strokes.length;
  const key = lastOf(on).catch(() => null);
  waiting.set(
    work,
    setTimeout(async () => {
      const name = await key;
      const { painted } = work;
      if (!name || !painted || work.laid !== count) return;
      const before = names.get(work);
      if (before?.key !== name) {
        if (!(await TILES.read(name, photo))) {
          // Another stroke may be laid while this one is written.
          const tiles = new Map(
            [...painted].map(([number, tile]) => [number, copied(tile)]),
          );
          TILES.keep(name, { count, tiles }, photo);
        }
        if (before) letGoOfPicture(before.key, before.photo);
        names.set(work, { key: name, photo });
      }
      tell(by, name, work.size);
    }, RESTED),
  );
}

async function lastOf(on: On): Promise<string | null> {
  let last: string | null = null;
  for await (const key of keysOf(on)) last = key;
  return last;
}
