import {
  blankPixels,
  type LevelPixels,
  type PixelBox,
  type Pixels,
} from '../../retouch/pixels';

/*
 * A picture run through a model in tiles, on plain RGBA arrays (no canvas,
 * so tests run it in Node): the model sees one tile at a time, which bounds
 * the memory it needs whatever the photo's size, and a model with a fixed
 * input size takes any picture. Tiles overlap, and each one is faded in
 * over the ones before it across the overlap, so the edges of a tile (where
 * the model saw no picture around) never show as a seam. Upscaling and
 * reducing noise both run here.
 */

/** A tile of the input, and how far it overlaps the tiles left of and above it. */
export type Tile = PixelBox & { left: number; top: number };

/** How a model runs: its tile size, its overlap, and its own scale. */
export type TilePlan = {
  /** Longest side of a tile, in input pixels. */
  tile: number;
  /**
   * Whether the model sees every tile `tile` × `tile`, the picture mirrored
   * out past its edges where it is smaller (a model with a fixed input).
   */
  fixed?: boolean;
  /** Least overlap of neighbouring tiles, in input pixels. */
  overlap: number;
  /** How many times larger the model draws a tile. */
  scale: number;
  /** How many times larger the result is: the model's scale, or half of it (1 and 1 for the same size). */
  factor: number;
};

/** A model run on one tile: its pixels as RGB planes, 0–1; the drawn planes. */
export type TileModel = (
  planes: Float32Array,
  width: number,
  height: number,
) => Promise<ArrayLike<number>>;

/** Where the result goes: what is there already, and putting pixels in. */
export type TileSink = {
  read(box: PixelBox): Pixels;
  write(pixels: Pixels, x: number, y: number): void;
};

/**
 * Where unrounded tiles go: each laid with its corner at (`x`, `y`) over
 * what is there, faded in across the `left` columns and `top` rows the
 * tiles before it cover (`blendTile`'s ramps). Only colors (levels,
 * 0–255, opaque): the result's alpha is the sink's owner's to give it
 * (`withAlpha` over the whole of it).
 */
export type LevelTileSink = {
  lay(
    tile: LevelPixels,
    x: number,
    y: number,
    left: number,
    top: number,
  ): void | Promise<void>;
};

/** Where tiles `tile` long start along a side, overlapping by at least `overlap`. */
export function tileStarts(
  size: number,
  tile: number,
  overlap: number,
): number[] {
  if (size <= tile) return [0];
  const starts: number[] = [];
  for (let at = 0; at + tile < size; at += tile - overlap) starts.push(at);
  starts.push(size - tile);
  return starts;
}

/** The tiles that cover a `width` × `height` picture, row by row. */
export function tilesOf(
  width: number,
  height: number,
  tile: number,
  overlap: number,
): Tile[] {
  const side = (size: number) => {
    const length = Math.min(tile, size);
    return tileStarts(size, tile, overlap).map((at, i, all) => ({
      at,
      length,
      // How much of this tile the one before it covers.
      before: i ? all[i - 1] + length - at : 0,
    }));
  };
  const columns = side(width);
  return side(height).flatMap((row) =>
    columns.map((column) => ({
      x: column.at,
      y: row.at,
      width: column.length,
      height: row.length,
      left: column.before,
      top: row.before,
    })),
  );
}

/** `at` mirrored back inside 0 … length − 1 (… 2 1 0 1 2 …). */
function mirror(at: number, length: number): number {
  if (length === 1) return 0;
  const period = 2 * (length - 1);
  const folded = ((at % period) + period) % period;
  return folded < length ? folded : period - folded;
}

/** Each byte as the model takes it, 0–1: `byte / 255` as a 32-bit float. */
const UNIT = Float32Array.from({ length: 256 }, (_, byte) => byte / 255);

/**
 * A box of the picture as the model takes it: RGB planes, 0–1. Past the
 * picture's edges, the picture mirrored.
 */
export function tilePlanes(picture: Pixels, box: PixelBox): Float32Array {
  const count = box.width * box.height;
  const planes = new Float32Array(3 * count);
  const { data } = picture;
  // Where each column reads, mirrored once for the whole tile.
  const columns = new Int32Array(box.width);
  for (let x = 0; x < box.width; x++) {
    columns[x] = mirror(box.x + x, picture.width) * 4;
  }
  for (let y = 0; y < box.height; y++) {
    const row = mirror(box.y + y, picture.height) * picture.width * 4;
    const to = y * box.width;
    for (let x = 0; x < box.width; x++) {
      const from = row + columns[x];
      planes[to + x] = UNIT[data[from]];
      planes[count + to + x] = UNIT[data[from + 1]];
      planes[2 * count + to + x] = UNIT[data[from + 2]];
    }
  }
  return planes;
}

/**
 * What the model drew (RGB planes, about 0–1, `stride` wide and `rows` high)
 * as opaque pixels: the `width` × `height` at its top left. Bytes, or
 * levels (`levels`) kept unrounded, clipped to 0–255 as bytes are: past
 * that is the model overshooting, not the picture's light.
 */
function planePixels(
  planes: ArrayLike<number>,
  width: number,
  height: number,
  stride: number,
  rows: number,
  levels: boolean,
): Pixels | LevelPixels {
  const plane = stride * rows;
  const data = levels
    ? new Float32Array(width * height * 4)
    : new Uint8ClampedArray(width * height * 4);
  const level = (v: number) => Math.min(255, Math.max(0, v * 255));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = y * stride + x;
      const to = (y * width + x) * 4;
      data[to] = level(planes[from]);
      data[to + 1] = level(planes[plane + from]);
      data[to + 2] = level(planes[2 * plane + from]);
      data[to + 3] = 255;
    }
  }
  return { width, height, data } as Pixels | LevelPixels;
}

/** An array of `length` of the kind `data` is: bytes round, levels don't. */
const likeData = <T extends Uint8ClampedArray | Float32Array>(
  data: T,
  length: number,
): T => new (data.constructor as new (length: number) => T)(length);

/** Half the size: each pixel the average of the four it covers. */
export function halve<T extends Pixels | LevelPixels>(pixels: T): T {
  const width = Math.floor(pixels.width / 2);
  const height = Math.floor(pixels.height / 2);
  const data = likeData(pixels.data, width * height * 4);
  const row = pixels.width * 4;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y * 2 * pixels.width + x * 2) * 4;
      for (let c = 0; c < 4; c++) {
        data[(y * width + x) * 4 + c] =
          (pixels.data[from + c] +
            pixels.data[from + 4 + c] +
            pixels.data[from + row + c] +
            pixels.data[from + row + 4 + c]) /
          4;
      }
    }
  }
  return { width, height, data } as T;
}

/** Whether any pixel is less than opaque. */
export function hasTransparency({ data }: Pixels): boolean {
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
  return false;
}

/**
 * Gives an upscaled tile (`box` of the picture, `factor` times larger) the
 * picture's transparency, scaled smoothly (bilinear, edges held): the
 * model draws colors only. In place; the tile.
 */
export function withAlpha<T extends Pixels | LevelPixels>(
  tile: T,
  picture: Pixels | LevelPixels,
  box: { x: number; y: number },
  factor: number,
): T {
  const alpha = (x: number, y: number) =>
    picture.data[
      (Math.min(picture.height - 1, Math.max(0, y)) * picture.width +
        Math.min(picture.width - 1, Math.max(0, x))) *
        4 +
        3
    ];
  for (let y = 0; y < tile.height; y++) {
    const fy = box.y + (y + 0.5) / factor - 0.5;
    const y0 = Math.floor(fy);
    const ty = fy - y0;
    for (let x = 0; x < tile.width; x++) {
      const fx = box.x + (x + 0.5) / factor - 0.5;
      const x0 = Math.floor(fx);
      const tx = fx - x0;
      const top = alpha(x0, y0) * (1 - tx) + alpha(x0 + 1, y0) * tx;
      const bottom = alpha(x0, y0 + 1) * (1 - tx) + alpha(x0 + 1, y0 + 1) * tx;
      tile.data[(y * tile.width + x) * 4 + 3] = top * (1 - ty) + bottom * ty;
    }
  }
  return tile;
}

/** 0 at the start of an overlap `length` long, rising to 1 at its end; 1 past it. */
export const ramp = (at: number, length: number) =>
  at < length ? (at + 0.5) / length : 1;

/**
 * A tile faded in over what is `under` it: across its first `left` columns
 * and `top` rows (where the tiles before it are) from them to it.
 */
export function blendTile<T extends Pixels | LevelPixels>(
  tile: T,
  under: T | null,
  left: number,
  top: number,
): T {
  if (!under || (!left && !top)) return tile;
  const data = tile.data.slice();
  const rows = Math.min(tile.height, Math.max(top, 0));
  for (let y = 0; y < tile.height; y++) {
    const wy = ramp(y, top);
    // Past the overlaps, the tile alone.
    const columns = y < rows ? tile.width : Math.min(tile.width, left);
    for (let x = 0; x < columns; x++) {
      const w = wy * ramp(x, left);
      const i = (y * tile.width + x) * 4;
      for (let c = 0; c < 4; c++) {
        data[i + c] = tile.data[i + c] * w + under.data[i + c] * (1 - w);
      }
    }
  }
  return { width: tile.width, height: tile.height, data } as T;
}

/** What a run of tiles tells, and asks, as it goes. */
export type TileRun = {
  /** Tiles laid of all of them: 0 before the first, then after each one. */
  progress?: (done: number, total: number) => void;
  /**
   * Throws when the result is no longer wanted (its layer changed or went):
   * asked before each tile goes to the model, so a run that is replaced
   * stops after the tile it is drawing, never at its end.
   */
  check?: () => void;
};

/**
 * Runs `picture` through `model` tile by tile into `sink` (the result's
 * size, empty), telling `progress` the tiles laid and asking `check`
 * before each tile goes to the model. A `LevelTileSink` is given each tile
 * unrounded and lays it itself.
 *
 * The model is given the next tile before the one it is drawing comes
 * back, so it never waits while a tile is laid and the next one made
 * (`model` takes a call while another is out: the model worker queues
 * them); tiles are laid in their order all the same.
 */
export async function runTiles(
  picture: Pixels,
  plan: TilePlan,
  model: TileModel,
  sink: TileSink | LevelTileSink,
  { progress = () => {}, check = () => {} }: TileRun = {},
): Promise<void> {
  const { factor, scale } = plan;
  const levels = 'lay' in sink;
  const clear = !levels && hasTransparency(picture);
  const tiles = tilesOf(picture.width, picture.height, plan.tile, plan.overlap);
  const seenOf = (tile: Tile) =>
    plan.fixed ? { ...tile, width: plan.tile, height: plan.tile } : tile;
  const draw = (index: number) => {
    check();
    const seen = seenOf(tiles[index]);
    const drawing = model(tilePlanes(picture, seen), seen.width, seen.height);
    // Waited for in turn; if a tile before it fails, its failure is moot.
    drawing.catch(() => undefined);
    return drawing;
  };
  progress(0, tiles.length);
  let next = tiles.length ? draw(0) : null;
  for (const [index, tile] of tiles.entries()) {
    const drawing = next as Promise<ArrayLike<number>>;
    next = index + 1 < tiles.length ? draw(index + 1) : null;
    const seen = seenOf(tile);
    const drawn = await drawing;
    let pixels = planePixels(
      drawn,
      tile.width * scale,
      tile.height * scale,
      seen.width * scale,
      seen.height * scale,
      levels,
    );
    if (scale === factor * 2) pixels = halve(pixels);
    const x = tile.x * factor;
    const y = tile.y * factor;
    const left = tile.left * factor;
    const top = tile.top * factor;
    if (levels) {
      await sink.lay(pixels as LevelPixels, x, y, left, top);
    } else {
      let bytes = pixels as Pixels;
      if (clear) bytes = withAlpha(bytes, picture, tile, factor);
      const under =
        left || top
          ? sink.read({ x, y, width: bytes.width, height: bytes.height })
          : null;
      sink.write(blendTile(bytes, under, left, top), x, y);
    }
    progress(index + 1, tiles.length);
  }
}

/** A sink over plain pixels, `width` × `height`, clear. */
export function pixelSink(
  width: number,
  height: number,
): TileSink & { pixels: Pixels } {
  const pixels = blankPixels(width, height);
  return {
    pixels,
    read: (box) => {
      const data = new Uint8ClampedArray(box.width * box.height * 4);
      for (let y = 0; y < box.height; y++) {
        const from = ((box.y + y) * width + box.x) * 4;
        data.set(
          pixels.data.subarray(from, from + box.width * 4),
          y * box.width * 4,
        );
      }
      return { width: box.width, height: box.height, data };
    },
    write: (tile, x, y) => {
      for (let row = 0; row < tile.height; row++) {
        pixels.data.set(
          tile.data.subarray(row * tile.width * 4, (row + 1) * tile.width * 4),
          ((y + row) * width + x) * 4,
        );
      }
    },
  };
}

/**
 * A sink over RGB bytes `width` across: a picture's colors alone, as the
 * model gives them, and opaque; the picture's alpha is its owner's to give
 * it (`withAlpha` over the whole of it).
 */
export const colorSink = (
  colors: Uint8ClampedArray,
  width: number,
): TileSink => ({
  read: (box) => {
    const data = new Uint8ClampedArray(box.width * box.height * 4);
    for (let y = 0; y < box.height; y++) {
      let from = ((box.y + y) * width + box.x) * 3;
      let to = y * box.width * 4;
      for (let x = 0; x < box.width; x++, from += 3, to += 4) {
        data[to] = colors[from];
        data[to + 1] = colors[from + 1];
        data[to + 2] = colors[from + 2];
        data[to + 3] = 255;
      }
    }
    return { width: box.width, height: box.height, data };
  },
  write: (tile, x, y) => {
    for (let row = 0; row < tile.height; row++) {
      let from = row * tile.width * 4;
      let to = ((y + row) * width + x) * 3;
      for (let k = 0; k < tile.width; k++, from += 4, to += 3) {
        colors[to] = tile.data[from];
        colors[to + 1] = tile.data[from + 1];
        colors[to + 2] = tile.data[from + 2];
      }
    }
  },
});

/**
 * A sink over unrounded levels, `width` × `height`, clear: tiles laid as
 * `pixelSink` writes them, nothing rounded (the GPU engine's reference).
 */
export function levelSink(
  width: number,
  height: number,
): LevelTileSink & { pixels: LevelPixels } {
  const pixels: LevelPixels = {
    width,
    height,
    data: new Float32Array(width * height * 4),
  };
  const read = (box: PixelBox): LevelPixels => {
    const data = new Float32Array(box.width * box.height * 4);
    for (let y = 0; y < box.height; y++) {
      const from = ((box.y + y) * width + box.x) * 4;
      data.set(
        pixels.data.subarray(from, from + box.width * 4),
        y * box.width * 4,
      );
    }
    return { width: box.width, height: box.height, data };
  };
  return {
    pixels,
    lay: (tile, x, y, left, top) => {
      const under =
        left || top
          ? read({ x, y, width: tile.width, height: tile.height })
          : null;
      const laid = blendTile(tile, under, left, top);
      for (let row = 0; row < laid.height; row++) {
        pixels.data.set(
          laid.data.subarray(row * laid.width * 4, (row + 1) * laid.width * 4),
          ((y + row) * width + x) * 4,
        );
      }
    },
  };
}
