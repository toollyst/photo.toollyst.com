import type { PixelBox } from './pixels';
import { holeRegions, type Regions } from './regions';

/*
 * A thing much longer than it is wide (a wire across the sky), filled piece
 * by piece along it. The model sees 512 pixels of whatever it is given: a
 * square round the whole wire shrinks it many times over and what is drawn
 * comes back as a soft band. Each piece is filled from a square round it
 * alone, at nearly the photo's own size, over the pieces before it. A
 * person or a car stays whole: it is cut only where it is thin. Pure.
 */

/** How long a piece is, in shares of the photo's shorter side (docs/build/items/S-30.md, the wires of a known truth). */
const LONG = 0.12;
/** The shortest a piece is, in pixels: the model's square is that part of the photo as it is. */
const SHORTEST = 232;
/** A thing is cut only where it is at most so much of a piece across. */
const THIN = 1 / 3;
/** A piece may be so much longer or shorter, for the thinnest place near. */
const GIVE = 0.25;
/** A net of wires isn't cut into more than this: its pieces are longer. */
const MOST = 32;

/** Regions of a hole (`holeRegions`): numbered from 1 in the order they are filled. */
export type Pieces = {
  boxes: PixelBox[];
  /** For each pixel its piece; 0 outside of the hole. */
  labels: Int32Array;
  /** For each piece, the last of its thing: those from it on are not filled yet when it is. */
  last: number[];
};

/** Where to cut along a thing `length` long that is `across[i]` pixels at `i`: none when it is short, or thin nowhere. */
export function cutsAlong(across: ArrayLike<number>, piece: number): number[] {
  const { length } = across;
  const cuts: number[] = [];
  const most = length - Math.ceil(piece / 2);
  let from = 0;
  while (length - from > (1 + 2 * GIVE) * piece) {
    const near = from + Math.ceil((1 - GIVE) * piece);
    const far = Math.min(most, from + Math.floor((1 + GIVE) * piece));
    // Of the places near as good as the thinnest, the one a piece away.
    let least = THIN * piece;
    for (let at = near; at <= far; at++) least = Math.min(least, across[at]);
    const good = Math.min(THIN * piece, least * (1 + GIVE) + 1);
    let cut = -1;
    for (let at = near; at <= far; at++) {
      if (across[at] > good) continue;
      const off = Math.abs(at - from - piece);
      if (cut < 0 || off < Math.abs(cut - from - piece)) cut = at;
    }
    // Thick here: the first place past it that isn't.
    for (let at = far + 1; cut < 0 && at <= most; at++) {
      if (across[at] <= THIN * piece) cut = at;
    }
    if (cut < 0) break;
    cuts.push(cut);
    from = cut;
  }
  return cuts;
}

/** The regions of a hole on a `width` × `height` photo, the long thin ones in pieces; null when there are none of those. */
export function longPieces(
  regions: Regions,
  width: number,
  height: number,
): Pieces | null {
  const { boxes, speckled } = regions;
  if (speckled) return null;
  const across = Math.max(width, height);
  let piece = Math.max(SHORTEST, LONG * Math.min(width, height));
  for (; piece < across; piece *= 1.5) {
    const cut = inPieces(regions, width, piece);
    if (cut.boxes.length === boxes.length) return null;
    if (cut.boxes.length - boxes.length < MOST) return cut;
  }
  return null;
}

/** The regions on a `width`-wide photo with those cut that are longer than `piece`, where they are thin. */
function inPieces(
  { boxes, labels: whole }: Regions,
  width: number,
  piece: number,
): Pieces {
  const labels = whole.slice();
  const out: Pieces = { boxes: [], labels, last: [] };
  // Numbered past the regions while they are cut, and from 1 after that.
  let next = boxes.length;
  const order: number[] = [];
  const cut = (box: PixelBox, label: number) => {
    const wide = box.width >= box.height;
    const across = new Uint32Array(wide ? box.width : box.height);
    if (across.length > piece) {
      for (let y = 0; y < box.height; y++) {
        const row = (y + box.y) * width + box.x;
        for (let x = 0; x < box.width; x++) {
          if (labels[row + x] === label) across[wide ? x : y]++;
        }
      }
    }
    const cuts = cutsAlong(across, piece);
    if (!cuts.length) {
      out.boxes.push(box);
      order.push(label);
      return;
    }
    const ends = [0, ...cuts, across.length];
    for (let i = 0; i + 1 < ends.length; i++) {
      const [start, size] = [ends[i], ends[i + 1] - ends[i]];
      const slice = wide
        ? { ...box, x: box.x + start, width: size }
        : { ...box, y: box.y + start, height: size };
      const here = new Uint8Array(slice.width * slice.height);
      for (let y = 0; y < slice.height; y++) {
        const row = (y + slice.y) * width + slice.x;
        for (let x = 0; x < slice.width; x++) {
          here[y * slice.width + x] = labels[row + x] === label ? 1 : 0;
        }
      }
      // Two arms of it here are two things, each to be cut the other way.
      const parts = holeRegions(here, slice.width, slice.height);
      const first = next;
      next += parts.boxes.length;
      for (let at = 0; at < here.length; at++) {
        if (!parts.labels[at]) continue;
        const x = at % slice.width;
        const y = (at - x) / slice.width;
        labels[(y + slice.y) * width + x + slice.x] = first + parts.labels[at];
      }
      parts.boxes.forEach((each, n) => {
        cut(
          { ...each, x: each.x + slice.x, y: each.y + slice.y },
          first + n + 1,
        );
      });
    }
  };
  boxes.forEach((box, i) => {
    const before = out.boxes.length;
    cut(box, i + 1);
    const count = out.boxes.length;
    for (let n = before; n < count; n++) out.last.push(count);
  });
  if (next > boxes.length) {
    const numbers = new Int32Array(next + 1);
    order.forEach((label, n) => {
      numbers[label] = n + 1;
    });
    for (let i = 0; i < labels.length; i++) labels[i] = numbers[labels[i]];
  }
  return out;
}
