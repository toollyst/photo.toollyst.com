import { colorTable, exactColors } from '../adjust/few-colors/table';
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

/** The last tables of a picture, by what was asked: the grain dragged, or the colors told to the window, chooses none anew. */
const chosen = new WeakMap<ImageBitmap, Map<string, Drawn>>();
const MOST_KEPT = 4;

/** The table a picture is drawn in; `pixels`: its own, read only when they are needed. */
export function chosenTable(
  input: ImageBitmap,
  pixels: () => Uint8ClampedArray,
  ask: TableAsk,
): Drawn {
  const { from, count, table, mixed } = ask;
  const name = JSON.stringify([from, count, table, mixed]);
  const kept = chosen.get(input) ?? new Map<string, Drawn>();
  const had = kept.get(name);
  if (had) return had;
  const made = choose(input, pixels, ask);
  kept.set(name, made);
  const [oldest] = kept.keys();
  if (kept.size > MOST_KEPT) kept.delete(oldest);
  chosen.set(input, kept);
  return made;
}

function choose(
  input: ImageBitmap,
  pixels: () => Uint8ClampedArray,
  { from, count, table: kept, mixed }: TableAsk,
): Drawn {
  const held = kept.map(({ color }) => rgbOfHex(color) as Rgb);
  const as = new Map(
    kept.map(({ color, as }) => [
      String(rgbOfHex(color)),
      drawnAs(as ?? color),
    ]),
  );
  const whole = (table: Rgb[]) => ({
    table,
    as: table.map((color) => {
      const other = as.get(String(color));
      return other === undefined ? color : other;
    }),
  });
  if (from === 'own' && held.length) return whole(held);
  const data = pixels();
  const few = exactColors({ data }, count);
  const size = fitSide(input, READ_SIDE);
  let read = data;
  if (!few && size.width < input.width) {
    const [canvas, context] = createCanvas(size.width, size.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(input, 0, 0, size.width, size.height);
    read = context.getImageData(0, 0, size.width, size.height).data;
    canvas.width = 0;
  }
  return whole(colorTable({ data: read }, count, held, mixed) as Rgb[]);
}
