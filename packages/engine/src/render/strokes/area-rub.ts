import type { Size } from '../../core/types';
import { SeenPicture } from '../../selection/spread/ground';
import { type Laid, laidOf, layOn } from '../../selection/spread/lay';
import { Spread } from '../../selection/spread/spread';
import type { SpreadStroke } from '../../selection/spread/strokes';
import { breather } from '../breath';
import { holdElsewhere } from '../memory-budget';
import { strokeKeys } from './stroke-cache';

/*
 * Worker only. Strokes rubbed over a picture to select on it (Quick
 * Selection, a thing brushed over), one after another on what is selected
 * already. What each took is kept by all it was made of, so a stroke added
 * costs one stroke and an undo none.
 */

/** What a picture's strokes are worked out on, and what they took. */
type Kept = {
  /** The picture they look at, by name; null: kept for this once. */
  name: string | null;
  spread: Spread | null;
  laid: Map<string, Laid | null>;
};

/** Two: the photo on the screen, and one more (what is proposed). */
const KEPT = 2;

class Rubs {
  private kept: Kept[] = [];

  of(name: string | null): Kept {
    const found = name !== null && this.kept.find((each) => each.name === name);
    const now = found || { name, spread: null, laid: new Map() };
    if (name !== null) {
      this.kept = [
        now,
        ...this.kept.filter((each) => each !== now).slice(0, KEPT - 1),
      ];
    }
    return now;
  }

  /** What they take, all of it to be had back: it is worked out again. */
  tell() {
    let bytes = 0;
    for (const { spread, laid } of this.kept) {
      if (spread) bytes += spread.seen.pixels.data.length + spread.seen.bytes;
      for (const each of laid.values()) bytes += each?.data.length ?? 0;
    }
    holdElsewhere('rubs', { bytes, idle: bytes }, () => {
      this.kept = [];
      this.tell();
    });
  }
}

const rubs = new Rubs();

/** What a stroke takes of a picture, of those painted: `strokes` up to it, the last. */
export type TakeStroke = (
  strokes: readonly SpreadStroke[],
  mask: Uint8Array,
) => Promise<Laid | null>;

/**
 * Lays strokes on `mask` (a byte a pixel of a picture of `size`), each on
 * what those before it left. `look`: the picture they look at, by name, and
 * `before`: all else the mask is made of; what they took is kept by both.
 */
export async function rubbed(
  mask: Uint8Array,
  size: Size,
  strokes: readonly SpreadStroke[],
  { look, before, given, live }: Look,
  take: (kept: { spread: Spread | null }) => TakeStroke,
): Promise<void> {
  const kept = rubs.of(look);
  const keys = strokeKeys('rub', [before, ...strokes]);
  const pause = breather();
  try {
    const takes = take(kept);
    for (let i = 0; i < strokes.length; i++) {
      const key = keys[i + 2];
      let laid = kept.laid.get(key);
      if (laid === undefined) {
        if (given && i === strokes.length - 1) laid = await given;
        if (laid === undefined)
          laid = await takes(strokes.slice(0, i + 1), mask);
        kept.laid.set(key, laid);
      }
      if (laid) layOn(mask, size, laid, !!strokes[i].erase);
      await pause();
      if (live && !live()) throw new Error('Something else is wanted by now.');
    }
  } finally {
    rubs.tell();
  }
}

export type Look = {
  look: string | null;
  before: unknown;
  /** What the last of them took, found already under the hand (`GivenRubs`). */
  given?: Promise<Laid | null | undefined>;
  /** Whether it is still wanted. */
  live?(): boolean;
};

/** Quick Selection's strokes, spread to the edges of what they are on: `pixels` reads the picture the first time. */
export const spreading =
  (pixels: () => Promise<Uint8ClampedArray>, size: Size) =>
  (kept: { spread: Spread | null }): TakeStroke =>
  async (strokes, mask) => {
    kept.spread ??= new Spread(
      new SeenPicture({ ...size, data: await pixels() }),
    );
    const before = strokes.slice(0, -1);
    const taken = kept.spread.take(mask, before, strokes[strokes.length - 1]);
    return taken && laidOf(taken);
  };

/** As many as are waited for or not asked about yet: the last ones. */
const GIVEN = 4;

type Coming = {
  laid: Promise<Laid | null | undefined>;
  give: (laid?: Laid | null) => void;
};

/**
 * What the last stroke of areas took, as the selection worker found it while
 * it was under the hand, by the name of all it was found by: said to be on
 * its way as the stroke is let go of, so it isn't worked out here as well.
 */
export class GivenRubs {
  private readonly coming = new Map<string, Coming>();

  /** It is on its way: who asks for it waits. */
  expect(name: string) {
    let give: Coming['give'] = () => undefined;
    const laid = new Promise<Laid | null | undefined>((resolve) => {
      give = resolve;
    });
    this.coming.get(name)?.give();
    this.coming.delete(name);
    this.coming.set(name, { laid, give });
    if (this.coming.size > GIVEN) {
      const [[first, { give: leave }]] = this.coming;
      leave();
      this.coming.delete(first);
    }
  }

  /** Here it is (null: it took nothing), or left out, it won't come: worked out here then. */
  give(name: string, laid?: Laid | null) {
    this.coming.get(name)?.give(laid);
  }

  of(name: string) {
    return this.coming.get(name)?.laid;
  }
}
