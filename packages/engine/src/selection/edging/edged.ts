import type { Size } from '../../core/types';
import type { EdgeStroke } from './brushes';
import { firmer } from './contrast';
import { evened } from './even';
import { feathered } from './feather';
import { edgeMoved } from './move';
import type { NoiseTable } from './noise';
import type { PixelBlocks } from './pixels';
import type { MaskPart, ReadPixels, Steps } from './plane';
import { foundAgain } from './radius';
import { inWhole, Specks } from './specks';
import { type LaidBefore, type Laying, laidOver, Strokes } from './strokes';

/*
 * A selection's edge refined, in the one order it is always done in: specks
 * cleared, evened, found again from the picture along its radius, the
 * strokes painted on it in turn, then firmer or in whole, moved, and, by
 * whoever asked, softened and inverted. What each of the slow ones made is
 * kept, so a value changed works out only what comes after it, and a stroke
 * added only itself.
 */

/** Lengths in pixels of the picture. */
export type EdgeSettings = {
  /** Pieces and holes smaller than a square this wide go; 0: none. */
  specks: number;
  /** How far it is evened. */
  even: number;
  /** How far each side of the edge the picture decides. */
  radius: number;
  /** 0–100: a soft edge made firmer. */
  contrast: number;
  /** Its pieces in whole instead, the rest out (`AreaEdge.whole`). */
  whole?: boolean;
  /** Out (+) or in (−). */
  move: number;
  strokes: readonly EdgeStroke[];
};

type Made = {
  of: string;
  from: Uint8Array | Uint8ClampedArray;
  data: Uint8Array;
};

/** The size of the picture one is laid in. */
export const laidSize = ({ width, height }: Size, { x, y }: Laying): Size => ({
  width: width + x,
  height: height + y,
});

/** One mask of a whole picture, and what was worked out of its edge last. */
export class EdgeWork {
  private readonly specks: Specks;
  private readonly made = new Map<string, Made>();
  private strokes: Strokes | null = null;
  /** What strokes left before this was worked on, to go on from. */
  private before: LaidBefore | null = null;
  /** What picture it was last found again in, by name, and the noise in it. */
  private seen: string | null = null;
  private noise: NoiseTable | null = null;

  constructor(
    readonly size: Size,
    /** The mask before any of it, a byte a pixel. */
    readonly first: Uint8Array | Uint8ClampedArray,
    /** Those of the picture as it is laid (`at`). */
    readonly pixels: PixelBlocks,
    /** Where the picture lies in the one it was first refined on (`AreaEdge.corner`). */
    readonly at: Laying = { x: 0, y: 0 },
  ) {
    this.specks = new Specks(this.part(first));
  }

  private part(data: Uint8Array | Uint8ClampedArray): MaskPart {
    return { data, ...this.at, ...this.size, of: laidSize(this.size, this.at) };
  }

  /** The picture it is found again in from now on, by name, with its noise: another than before, and what was found in that goes. */
  looksAt(name: string, read: ReadPixels, noise: NoiseTable | null = null) {
    if (this.seen !== null && this.seen !== name) {
      this.pixels.clear();
      this.made.delete('radius');
      this.strokes = null;
      this.before = null;
    }
    this.seen = name;
    this.noise = noise;
    this.pixels.readFrom(read);
  }

  /** What is painted on it, by tile. */
  get painted() {
    return this.strokes?.tiles ?? null;
  }

  /** Has what the first strokes left kept from before: taken when they are laid next, none being here. */
  goesOn(before: LaidBefore) {
    if (!this.strokes) this.before = before;
  }

  /** How many strokes that is, from the first. */
  get laid(): number {
    return this.strokes?.count ?? 0;
  }

  /** Bytes it takes. */
  get bytes(): number {
    const seen = new Set<unknown>([this.first]);
    let sum = this.first.byteLength + this.specks.bytes + this.pixels.bytes;
    for (const { data } of this.made.values()) {
      if (seen.has(data)) continue;
      seen.add(data);
      sum += data.byteLength;
    }
    return sum + (this.strokes?.bytes ?? 0);
  }

  /** What a step made of the mask before it, kept until either is another. */
  private *step(
    name: string,
    value: number,
    from: Uint8Array | Uint8ClampedArray,
    make: () => Steps<Uint8Array>,
  ): Steps<Uint8Array | Uint8ClampedArray> {
    if (!value) {
      this.made.delete(name);
      return from;
    }
    const known = this.made.get(name);
    if (known?.from === from && known.of === `${value}`) return known.data;
    // The one before goes first: both together are never needed.
    this.made.delete(name);
    const data = yield* make();
    this.made.set(name, { of: `${value}`, from, data });
    return data;
  }

  /** The mask strokes are painted on: its specks cleared, evened. */
  *smooth({
    specks,
    even,
  }: Pick<EdgeSettings, 'specks' | 'even'>): Steps<
    Uint8Array | Uint8ClampedArray
  > {
    const clean = yield* this.step('specks', specks, this.first, () =>
      this.cleared(specks),
    );
    yield;
    return yield* this.step('even', even, clean, () =>
      evened(this.part(clean), even),
    );
  }

  /** The mask up to where strokes are painted on it, and with them. */
  *found(
    settings: EdgeSettings,
    done?: (found: number, of: number) => void,
  ): Steps<Uint8Array> {
    const { radius, strokes } = settings;
    const smooth = yield* this.smooth(settings);
    yield;
    const again = yield* this.step('radius', radius, smooth, () =>
      foundAgain(this.part(smooth), this.pixels, radius, this.noise),
    );
    yield;
    if (strokes.length || this.strokes) {
      this.strokes ??= new Strokes(
        this.size,
        this.pixels,
        smooth,
        this.at,
        this.noise,
        this.before,
      );
      this.before = null;
      yield* this.strokes.lays(strokes, smooth, done);
      if (!strokes.length) this.strokes = null;
    }
    const out = new Uint8Array(again);
    if (this.strokes) laidOver(out, this.first, this.strokes.tiles, this.size);
    return out;
  }

  private *cleared(specks: number): Steps<Uint8Array> {
    yield;
    return this.specks.without(specks);
  }

  /** The mask with all of it. `done`: how many strokes are found again, of how many. */
  *refined(
    settings: EdgeSettings,
    done?: (found: number, of: number) => void,
  ): Steps<Uint8Array> {
    const out = yield* this.found(settings, done);
    yield;
    return yield* this.after(out, settings);
  }

  private *after(
    found: Uint8Array,
    settings: Pick<EdgeSettings, 'contrast' | 'whole' | 'move'>,
  ): Steps<Uint8Array> {
    const { contrast, whole, move } = settings;
    const firm = whole
      ? inWhole(this.part(found))
      : firmer(found as Uint8Array<ArrayBuffer>, contrast);
    if (!move) return firm;
    yield;
    return yield* edgeMoved(this.part(firm), move);
  }
}

/** A mask softened by `feather` pixels, then turned to all it isn't: what comes last. */
export function* softened(
  mask: MaskPart,
  feather: number,
  invert: boolean,
): Steps<Uint8Array> {
  const out = yield* feathered(mask, feather);
  if (invert) for (let p = 0; p < out.length; p++) out[p] = 255 - out[p];
  return out;
}
