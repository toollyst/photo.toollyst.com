import { blankPixels, type PixelBox, type Pixels } from '../retouch/pixels';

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

/**
 * A box of the picture as the model takes it: RGB planes, 0–1. Past the
 * picture's edges, the picture mirrored.
 */
export function tilePlanes(picture: Pixels, box: PixelBox): Float32Array {
  const count = box.width * box.height;
  const planes = new Float32Array(3 * count);
  for (let y = 0; y < box.height; y++) {
    const row = mirror(box.y + y, picture.height) * picture.width;
    for (let x = 0; x < box.width; x++) {
      const from = (row + mirror(box.x + x, picture.width)) * 4;
      const to = y * box.width + x;
      for (let c = 0; c < 3; c++) {
        planes[c * count + to] = picture.data[from + c] / 255;
      }
    }
  }
  return planes;
}

/**
 * What the model drew (RGB planes, about 0–1, `stride` wide and `rows` high)
 * as opaque pixels: the `width` × `height` at its top left.
 */
export function planePixels(
  planes: ArrayLike<number>,
  width: number,
  height: number,
  stride = width,
  rows = height,
): Pixels {
  const plane = stride * rows;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = y * stride + x;
      const to = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) data[to + c] = planes[c * plane + from] * 255;
      data[to + 3] = 255;
    }
  }
  return { width, height, data };
}

/** Half the size: each pixel the average of the four it covers. */
export function halve(pixels: Pixels): Pixels {
  const width = Math.floor(pixels.width / 2);
  const height = Math.floor(pixels.height / 2);
  const data = new Uint8ClampedArray(width * height * 4);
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
  return { width, height, data };
}

/** Whether any pixel is less than opaque. */
export function hasTransparency({ data }: Pixels): boolean {
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
  return false;
}

/**
 * Gives an upscaled tile the picture's transparency, scaled smoothly
 * (bilinear): the model draws colors only.
 */
export function withAlpha(
  tile: Pixels,
  picture: Pixels,
  box: PixelBox,
  factor: number,
): Pixels {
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
const ramp = (at: number, length: number) =>
  at < length ? (at + 0.5) / length : 1;

/**
 * A tile faded in over what is `under` it: across its first `left` columns
 * and `top` rows (where the tiles before it are) from them to it.
 */
export function blendTile(
  tile: Pixels,
  under: Pixels | null,
  left: number,
  top: number,
): Pixels {
  if (!under || (!left && !top)) return tile;
  const data = new Uint8ClampedArray(tile.data);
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
  return { width: tile.width, height: tile.height, data };
}

/**
 * Runs `picture` through `model` tile by tile into `sink` (the result's
 * size, empty), telling `progress` the share done before each tile.
 */
export async function runTiles(
  picture: Pixels,
  plan: TilePlan,
  model: TileModel,
  sink: TileSink,
  progress: (done: number) => void = () => {},
): Promise<void> {
  const { factor, scale } = plan;
  const clear = hasTransparency(picture);
  const tiles = tilesOf(picture.width, picture.height, plan.tile, plan.overlap);
  for (const [index, tile] of tiles.entries()) {
    progress(index / tiles.length);
    const seen = plan.fixed
      ? { ...tile, width: plan.tile, height: plan.tile }
      : tile;
    const drawn = await model(
      tilePlanes(picture, seen),
      seen.width,
      seen.height,
    );
    let pixels = planePixels(
      drawn,
      tile.width * scale,
      tile.height * scale,
      seen.width * scale,
      seen.height * scale,
    );
    if (scale === factor * 2) pixels = halve(pixels);
    if (clear) pixels = withAlpha(pixels, picture, tile, factor);
    const x = tile.x * factor;
    const y = tile.y * factor;
    const left = tile.left * factor;
    const top = tile.top * factor;
    const under =
      left || top
        ? sink.read({ x, y, width: pixels.width, height: pixels.height })
        : null;
    sink.write(blendTile(pixels, under, left, top), x, y);
  }
  progress(1);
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
