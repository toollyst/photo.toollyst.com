import {
  binsOf,
  colorTable,
  exactColors,
  type Read,
} from '../adjust/few-colors/table';
import { rgbOfHex } from '../core/color/color-space';
import type { TableColor } from '../core/color/table';
import { createCanvas } from './canvas';
import { fitSide } from './screen/copy-sizes';

/*
 * Worker only. The table a picture in few colors is drawn in: what the
 * layer draws with (`layers/few-colors`), and what the window is told of it
 * (`CountAsk.table`), so the colors shown to be changed are those there are.
 */

export type TableAsk = {
  from: 'picture' | 'own';
  count: number;
  /** Kept in it. */
  table: readonly TableColor[];
  /** Shades between are mixed of them. */
  mixed: boolean;
};

type Rgb = [number, number, number];
/** The colors a picture is told in, and what each is drawn as: clear where it has no color. */
export type Drawn = { table: Rgb[]; as: (Rgb | null)[] };

/** The table is chosen from the picture at no more than this: a smaller copy has nearly the same one. */
const READ_SIDE = 512;

/** What a table's color is drawn as; null: clear. */
export const drawnAs = (color: string): Rgb | null =>
  color === 'transparent' ? null : (rgbOfHex(color) as Rgb);

/**
 * What was read of a picture, and its last tables by what was asked: how
 * many there are dragged, it isn't read again; the grain dragged, or the
 * colors told to the window, no table is chosen anew.
 */
type Known = Read & { tables: Map<string, Drawn> };
const known = new WeakMap<ImageBitmap, Known>();
const MOST_KEPT = 4;
/** As many colors as a table has at the most. */
const MOST = 256;

function read(input: ImageBitmap, pixels: () => Uint8ClampedArray): Known {
  const data = pixels();
  const exact = exactColors({ data }, MOST) as Rgb[] | null;
  // One of a few colors has none of those between them that making it smaller makes.
  const bins = binsOf({ data: exact ? data : smaller(input, data) });
  return { exact, bins, tables: new Map() };
}

/** A picture's pixels, made smaller where it is larger than is read. */
function smaller(input: ImageBitmap, data: Uint8ClampedArray) {
  const size = fitSide(input, READ_SIDE);
  if (size.width >= input.width) return data;
  const [canvas, context] = createCanvas(size.width, size.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(input, 0, 0, size.width, size.height);
  const copy = context.getImageData(0, 0, size.width, size.height).data;
  canvas.width = 0;
  return copy;
}

/** The table a picture is drawn in; `pixels`: its own, read only when they are needed. */
export function chosenTable(
  input: ImageBitmap,
  pixels: () => Uint8ClampedArray,
  { from, count, table: kept, mixed }: TableAsk,
): Drawn {
  const held = kept.map(({ color }) => rgbOfHex(color) as Rgb);
  const drawn = (table: Rgb[]) => drawnBy(table, kept);
  if (from === 'own' && held.length) return drawn(held);
  const of = known.get(input) ?? read(input, pixels);
  known.set(input, of);
  const name = JSON.stringify([count, kept, mixed]);
  const had = of.tables.get(name);
  if (had) return had;
  const made = drawn(colorTable(of, count, held, mixed) as Rgb[]);
  of.tables.set(name, made);
  const [oldest] = of.tables.keys();
  if (of.tables.size > MOST_KEPT) of.tables.delete(oldest);
  return made;
}

/** A table with what each color of it is drawn as. */
function drawnBy(table: Rgb[], kept: readonly TableColor[]): Drawn {
  const as = new Map(
    kept.map(({ color, as }) => [
      String(rgbOfHex(color)),
      drawnAs(as ?? color),
    ]),
  );
  return {
    table,
    as: table.map((color) => {
      const other = as.get(String(color));
      return other === undefined ? color : other;
    }),
  };
}
