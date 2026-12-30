import type { Size } from '../../core/types';
import type { PixelBox } from '../../retouch/pixels';
import type { EdgeBrush, EdgeStroke } from './brushes';
import { coverOf, type Swath, swathOf, tilesUnder } from './capsules';
import type { ReadMask } from './cells';
import { type Found, findFade, findReach, findUnder } from './find';
import type { NoiseTable } from './noise';
import type { PixelBlocks } from './pixels';
import { byte, type MaskPart, type Steps } from './plane';
import { readMask } from './radius';

/*
 * What is painted on a selection's edge, stroke after stroke, over the mask
 * as it was: found again from the picture under the brush, added, taken
 * away, or put back as it was first. Kept by tiles, apart from the mask they
 * lie on: how much of it they cover, so the mask under them may change (a
 * radius dragged) and what was painted stays.
 *
 * A stroke is found again against what the strokes before it left, and
 * never changes what is outside it. What was found is remembered by the
 * stroke and by all it read, told by a name of each tile that says what it
 * is made of: a stroke added or undone, or a mask changed somewhere else,
 * works out no other stroke again.
 */

/** Pixels a side of a tile. */
export const PAINTED = 256;
/** How often a pixel is found again, each time farther. */
export const AGAIN = 3;

/** What the strokes left on a tile, a byte a pixel each: `PAINTED` a side, cut at the picture's edge. */
export type PaintedTile = {
  /** How much is in, times how much they cover. */
  held: Uint8Array<ArrayBuffer>;
  /** How much they cover. */
  over: Uint8Array<ArrayBuffer>;
  /** How much of it is as it was first. */
  back: Uint8Array<ArrayBuffer>;
  /** How often it was found again. */
  times: Uint8Array<ArrayBuffer>;
};

export const blankTile = (): PaintedTile => {
  const blank = () => new Uint8Array(PAINTED * PAINTED);
  return { held: blank(), over: blank(), back: blank(), times: blank() };
};

/** A tile of its own with the same on it. */
export const copied = ({
  held,
  over,
  back,
  times,
}: PaintedTile): PaintedTile => ({
  held: held.slice(),
  over: over.slice(),
  back: back.slice(),
  times: times.slice(),
});

/** The box of a tile, by its number along the rows. */
export function tileBox(tile: number, { width, height }: Size) {
  const across = Math.ceil(width / PAINTED);
  const x = (tile % across) * PAINTED;
  const y = Math.floor(tile / across) * PAINTED;
  return {
    x,
    y,
    width: Math.min(PAINTED, width - x),
    height: Math.min(PAINTED, height - y),
  };
}

/** How far a stroke's way may be left for a straighter one, in pixels. */
const slackOf = (brush: EdgeBrush, reach: number) =>
  brush === 'find' ? Math.max(0.1, reach / 100) : 0.1;

/** A stroke on a picture of a size. */
export function strokeSwath({ brush, size, points }: EdgeStroke, of: Size) {
  // To a thousandth: a crop put back leaves a share a hair off.
  const width = Math.round(size * Math.min(of.width, of.height) * 10) / 1000;
  return swathOf(points, Math.max(1, width), of, slackOf(brush, width / 2));
}

/** Where a picture lies in the one its cells are laid over: at its corner, but for what a crop took off. */
export type Laying = { x: number; y: number };

/** A swath where the picture is laid. */
export const laidSwath = (
  { pieces, reach, size }: Swath,
  { x, y }: Laying,
): Swath =>
  x || y
    ? {
        pieces: pieces.map(({ ax, ay, bx, by }) => ({
          ax: ax + x,
          ay: ay + y,
          bx: bx + x,
          by: by + y,
        })),
        reach,
        size: { width: size.width + x, height: size.height + y },
      }
    : { pieces, reach, size };

/** `amount` of 255 of what was and the rest of what is new. */
const mixed = (was: number, now: number, amount: number) =>
  was + ((now - was) * amount) / 255;

/**
 * Paints a stroke on one tile over what the strokes before left there.
 * `found`: what is under it, for one that finds it, in `pixels`, which are
 * laid `at`. False when it covers none of it.
 */
export function paintTile(
  tile: PaintedTile,
  number: number,
  brush: EdgeBrush,
  swath: Swath,
  found: Found | null,
  pixels: PixelBlocks | null,
  at: Laying = { x: 0, y: 0 },
): boolean {
  const box = tileBox(number, swath.size);
  const many = box.width * box.height;
  const cover = new Uint8Array(many);
  const finds = brush === 'find';
  if (finds && !(found && pixels)) return false;
  if (!coverOf(swath, box, finds ? findFade(swath.reach) : 0, cover)) {
    return false;
  }
  const { held, over, back, times } = tile;
  const values = new Uint8Array(finds ? many : 0);
  if (finds) {
    for (let p = 0; p < many; p++) if (times[p] >= AGAIN) cover[p] = 0;
    const there = { ...box, x: box.x + at.x, y: box.y + at.y };
    found?.onto(pixels as PixelBlocks, there, cover, values);
  }
  for (let p = 0; p < many; p++) {
    const amount = cover[p];
    if (!amount) continue;
    if (brush === 'back') {
      held[p] = byte(mixed(held[p], 0, amount));
      over[p] = byte(mixed(over[p], 0, amount));
      back[p] = byte(mixed(back[p], 255, amount));
    } else {
      const value = finds ? values[p] : brush === 'add' ? 255 : 0;
      held[p] = byte(mixed(held[p], value, amount));
      over[p] = byte(mixed(over[p], 255, amount));
      back[p] = byte(mixed(back[p], 0, amount));
    }
    times[p] = finds ? times[p] + 1 : 0;
  }
  return true;
}

/** What is painted on a tile, by its number; undefined where nothing is. */
export type TileOf = (number: number) => PaintedTile | undefined;

/** A mask where it is laid, with what is painted so far on it: what the next stroke is found against. */
export const readPainted =
  (mask: MaskPart, size: Size, at: Laying, tileOf: TileOf): ReadMask =>
  (left, top, width, height, out) => {
    readMask(mask)(left, top, width, height, out);
    const across = Math.ceil(size.width / PAINTED);
    // From here on in the picture's own pixels.
    const [x, y] = [left - at.x, top - at.y];
    const last = Math.floor((x + width - 1) / PAINTED);
    const bottom = Math.floor((y + height - 1) / PAINTED);
    for (let ty = Math.max(0, Math.floor(y / PAINTED)); ty <= bottom; ty++) {
      for (let tx = Math.max(0, Math.floor(x / PAINTED)); tx <= last; tx++) {
        const tile = tileOf(ty * across + tx);
        if (!tile) continue;
        const { held, over } = tile;
        const wide = Math.min(PAINTED, size.width - tx * PAINTED);
        const x0 = Math.max(x, tx * PAINTED);
        const x1 = Math.min(x + width, tx * PAINTED + wide);
        const y0 = Math.max(y, ty * PAINTED);
        const y1 = Math.min(y + height, (ty + 1) * PAINTED);
        for (let py = y0; py < y1; py++) {
          let p = (py - ty * PAINTED) * wide + x0 - tx * PAINTED;
          let o = (py - y) * width + x0 - x;
          for (let px = x0; px < x1; px++, p++, o++) {
            const covers = over[p];
            if (covers) out[o] = byte(held[p] + mixed(out[o], 0, covers));
          }
        }
      }
    }
  };

/** Whether a pixel, where it is laid, was found again as often as it is. */
export const tiredAt =
  (size: Size, at: Laying, tileOf: TileOf) => (left: number, top: number) => {
    const [x, y] = [left - at.x, top - at.y];
    if (x < 0 || y < 0) return false;
    const across = Math.ceil(size.width / PAINTED);
    const [tx, ty] = [Math.floor(x / PAINTED), Math.floor(y / PAINTED)];
    const tile = tileOf(ty * across + tx);
    if (!tile) return false;
    const wide = Math.min(PAINTED, size.width - tx * PAINTED);
    return tile.times[(y - ty * PAINTED) * wide + x - tx * PAINTED] >= AGAIN;
  };

/** A name made of names: 53 bits, so no two are ever the same here. */
export function named(...parts: (string | number)[]): number {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (const part of parts) {
    const text = String(part);
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      a = Math.imul(a ^ code, 2654435761);
      b = Math.imul(b ^ code, 1597334677);
    }
    a = Math.imul(a ^ 31, 2654435761);
    b = Math.imul(b ^ 31, 1597334677);
  }
  a =
    Math.imul(a ^ (a >>> 16), 2246822507) ^
    Math.imul(b ^ (b >>> 13), 3266489909);
  b =
    Math.imul(b ^ (b >>> 16), 2246822507) ^
    Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}

/** A name of a tile's bytes. */
function bytesNamed(
  { data, width }: { data: Uint8Array | Uint8ClampedArray; width: number },
  box: { x: number; y: number; width: number; height: number },
): number {
  let a = 1779033703;
  let b = 3144134277;
  for (let y = box.y; y < box.y + box.height; y++) {
    const row = y * width;
    for (let p = row + box.x; p < row + box.x + box.width; p++) {
      a = Math.imul(a ^ data[p], 597399067);
      b = Math.imul(b ^ data[p], 2869860233);
      b ^= b >>> 15;
    }
    a ^= a >>> 17;
  }
  return 4294967296 * (2097151 & b) + (a >>> 0);
}

/** A stroke as it was last laid: where it goes, and what of it each step is called. */
type Laid = {
  stroke: EdgeStroke;
  swath: Swath;
  /** Told by the stroke itself. */
  name: string;
  /** The tiles it covers, and those it reads. */
  tiles: number[];
  reads: number[];
};

type Kept = PaintedTile & {
  /** The name of what is on it. */
  name: number;
};

/** What some strokes left, all together, as it is kept to go on from: which ones, by how many from the first. */
export type LaidBefore = {
  count: number;
  tiles: ReadonlyMap<number, PaintedTile>;
};

/** The same once the strokes there are are told to be those. */
type Base = LaidBefore & {
  /** What each stroke is called, and each tile once they are all on it. */
  strokes: readonly number[];
  names: ReadonlyMap<number, number>;
};

/** The most that is kept of what was found, in bytes. */
const KEPT = 96 << 20;

/** The strokes of one selection's edge, over one mask of a whole picture. */
export class Strokes {
  /** What is painted, by tile. */
  readonly tiles = new Map<number, Kept>();
  /** What was found under strokes, by the name of all they read. */
  private readonly found = new Map<number, Found | null>();
  private bytesFound = 0;
  private laid: Laid[] = [];
  private mask: { data: Uint8Array | Uint8ClampedArray; width: number };
  /** The names of the mask's own tiles, as far as they were asked for. */
  private names = new Map<number, number>();

  constructor(
    private readonly size: Size,
    /** Those of the picture as it is laid (`at`). */
    private readonly pixels: PixelBlocks,
    mask: Uint8Array | Uint8ClampedArray,
    private readonly at: Laying = { x: 0, y: 0 },
    /** The picture's. */
    private readonly noise: NoiseTable | null = null,
    /** What the first of them left before, on this very mask and picture. */
    private before: LaidBefore | null = null,
  ) {
    this.mask = { data: mask, width: size.width };
  }

  private base: Base | null = null;

  /** Goes on from what was kept, while the first strokes are the ones it is of: how many of them needn't be laid again. */
  private from(
    names: readonly number[],
    steps: ReadonlyMap<number, readonly { stroke: number; name: number }[]>,
  ): number {
    const { before } = this;
    this.before = null;
    if (before && names.length >= before.count) {
      const last = new Map<number, number>();
      for (const [tile, those] of steps) {
        const step = [...those]
          .reverse()
          .find(({ stroke }) => stroke < before.count);
        if (step) last.set(tile, step.name);
      }
      // One of other strokes covers other tiles.
      if (
        last.size === before.tiles.size &&
        [...last.keys()].every((tile) => before.tiles.has(tile))
      ) {
        this.base = {
          ...before,
          strokes: names.slice(0, before.count),
          names: last,
        };
      }
    }
    if (this.base?.strokes.some((name, i) => names[i] !== name)) {
      this.base = null;
    }
    return this.base?.count ?? 0;
  }

  /** The mask where the picture is laid. */
  private part(): MaskPart {
    const { size, at } = this;
    return {
      data: this.mask.data,
      ...at,
      ...size,
      of: { width: size.width + at.x, height: size.height + at.y },
    };
  }

  /** How many are laid, all of them; none while they are being. */
  count = 0;

  /** Bytes it takes. */
  get bytes(): number {
    const tiles = this.tiles.size + (this.base?.tiles.size ?? 0);
    return tiles * 4 * PAINTED * PAINTED + this.bytesFound;
  }

  private lay(stroke: EdgeStroke): Laid {
    const swath = strokeSwath(stroke, this.size);
    const { reach } = swath;
    const tiles = tilesUnder(swath, PAINTED, reach + 1);
    return {
      stroke,
      swath,
      name: `${stroke.brush} ${stroke.size} ${stroke.points.join(' ')}`,
      tiles,
      reads:
        stroke.brush === 'find'
          ? tilesUnder(swath, PAINTED, reach + findReach(reach))
          : [],
    };
  }

  private blank(tile: number): number {
    let name = this.names.get(tile);
    if (name === undefined) {
      name = bytesNamed(this.mask, tileBox(tile, this.size));
      this.names.set(tile, name);
    }
    return name;
  }

  /**
   * Lays these strokes over `mask` in place of those before. `done`: how
   * many of those to be found again are, of how many, as it goes.
   */
  *lays(
    strokes: readonly EdgeStroke[],
    mask: Uint8Array | Uint8ClampedArray,
    done?: (found: number, of: number) => void,
  ): Steps<void> {
    if (mask !== this.mask.data) {
      this.mask = { data: mask, width: this.size.width };
      this.names.clear();
    }
    const before = this.laid;
    this.count = 0;
    this.laid = strokes.map((stroke, i) =>
      before[i]?.stroke === stroke ? before[i] : this.lay(stroke),
    );
    // What each tile is called after each stroke on it, and each stroke by what it read.
    const steps = new Map<number, { stroke: number; name: number }[]>();
    const at = (tile: number) =>
      steps.get(tile)?.at(-1)?.name ?? this.blank(tile);
    const names = this.laid.map(({ name, tiles, reads }, i) => {
      const own = named(name, ...reads.map(at));
      const next = tiles.map((tile) => named(at(tile), own));
      tiles.forEach((tile, k) => {
        const those = steps.get(tile);
        const step = { stroke: i, name: next[k] };
        if (those) those.push(step);
        else steps.set(tile, [step]);
      });
      return own;
    });
    const known = this.from(names, steps);
    const toFind = names.filter(
      (name, i) =>
        i >= known &&
        this.laid[i].stroke.brush === 'find' &&
        !this.found.has(name),
    ).length;
    let foundNow = 0;
    if (toFind) done?.(0, toFind);
    for (const tile of this.tiles.keys()) {
      if (!steps.has(tile)) this.tiles.delete(tile);
    }
    /** Brings a tile to what it is before stroke `until`. */
    const bring = (number: number, until: number) => {
      const those = steps.get(number);
      if (!those) return;
      const now = this.tiles.get(number);
      let next = 0;
      let tile = now;
      const upTo = (name: number | undefined) => {
        const at = those.findIndex((step) => step.name === name);
        return at >= 0 && those[at].stroke < until ? at + 1 : 0;
      };
      if (now) {
        next = upTo(now.name);
        if (!next && now.name !== this.blank(number)) tile = undefined;
      }
      // What was kept of the first ones, not laid here.
      const kept = this.base?.tiles.get(number);
      const name = this.base?.names.get(number);
      const after = kept ? upTo(name) : 0;
      if (kept && name !== undefined && after > next) {
        next = after;
        tile = { ...copied(kept), name };
      }
      if (next >= those.length || those[next].stroke >= until) {
        if (tile) this.tiles.set(number, tile);
        else this.tiles.delete(number);
        return;
      }
      tile ??= { ...blankTile(), name: this.blank(number) };
      for (; next < those.length && those[next].stroke < until; next++) {
        const { stroke, name } = those[next];
        const { swath, stroke: made } = this.laid[stroke];
        paintTile(
          tile,
          number,
          made.brush,
          swath,
          this.found.get(names[stroke]) ?? null,
          this.pixels,
          this.at,
        );
        tile.name = name;
      }
      this.tiles.set(number, tile);
    };
    for (let i = 0; i < this.laid.length; i++) {
      const { stroke, swath, reads } = this.laid[i];
      if (i < known || stroke.brush !== 'find' || this.found.has(names[i])) {
        continue;
      }
      for (const tile of reads) {
        bring(tile, i);
        yield;
      }
      const tileOf: TileOf = (number) => this.tiles.get(number);
      const found = yield* findUnder(
        laidSwath(swath, this.at),
        readPainted(this.part(), this.size, this.at, tileOf),
        tiredAt(this.size, this.at, tileOf),
        this.pixels,
        this.noise,
      );
      this.keep(names[i], found);
      done?.(++foundNow, toFind);
      yield;
    }
    for (const tile of steps.keys()) {
      bring(tile, this.laid.length);
      yield;
    }
    this.count = strokes.length;
    this.forget(new Set(names));
  }

  private keep(name: number, found: Found | null) {
    this.found.set(name, found);
    this.bytesFound += found?.bytes ?? 0;
  }

  /** Lets go of the oldest of what was found under strokes not there any more, past what is kept. */
  private forget(used: Set<number>) {
    for (const [name, found] of this.found) {
      if (this.bytesFound <= KEPT) return;
      if (used.has(name)) continue;
      this.found.delete(name);
      this.bytesFound -= found?.bytes ?? 0;
    }
  }
}

/**
 * Lays what is painted over a mask (written over), whole or the part of it
 * that lies at `box` of the picture: what is `first` where it was put back.
 */
export function laidOver(
  mask: Uint8Array,
  first: Uint8Array | Uint8ClampedArray,
  tiles: Iterable<readonly [number, PaintedTile]>,
  size: Size,
  box: PixelBox = { x: 0, y: 0, ...size },
): void {
  for (const [number, { held, over, back }] of tiles) {
    const tile = tileBox(number, size);
    const x0 = Math.max(tile.x, box.x);
    const x1 = Math.min(tile.x + tile.width, box.x + box.width);
    const y0 = Math.max(tile.y, box.y);
    const y1 = Math.min(tile.y + tile.height, box.y + box.height);
    for (let y = y0; y < y1; y++) {
      let p = (y - tile.y) * tile.width + x0 - tile.x;
      let at = (y - box.y) * box.width + x0 - box.x;
      for (let x = x0; x < x1; x++, p++, at++) {
        const covers = over[p];
        const put = back[p];
        if (!covers && !put) continue;
        mask[at] = byte(
          held[p] +
            (mask[at] * Math.max(0, 255 - covers - put) + first[at] * put) /
              255,
        );
      }
    }
  }
}
