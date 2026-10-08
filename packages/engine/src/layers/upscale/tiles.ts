import type { PixelBox, Pixels } from '../../retouch/pixels';

/*
 * Upscaling in tiles, on plain RGBA arrays (no canvas, so tests run it in
 * Node): a model sees one tile of the picture at a time, which bounds the
 * memory it needs whatever the photo's size. Tiles overlap, and each one is
 * faded in over the ones before it across the overlap, so the edges of a
 * tile (where the model saw no picture around) never show as a seam.
 */

/** A tile of the input, and how far it overlaps the tiles left of and above it. */
export type Tile = PixelBox & { left: number; top: number };

/** How a model upscales: its tile size, its overlap, and its own scale. */
export type TilePlan = {
  /** Longest side of a tile, in input pixels. */
  tile: number;
  /** Least overlap of neighbouring tiles, in input pixels. */
  overlap: number;
  /** How many times larger the model draws a tile. */
  scale: number;
  /** How many times larger the result is: the model's scale, or half of it. */
  factor: number;
};

/** A model run on one tile: its pixels as RGB planes, 0–1; the drawn planes. */
export type TileModel = (
  planes: Float32Array,
  width: number,
  height: number,
) => Promise<Float32Array>;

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

/** A box of the picture as the model takes it: RGB planes, 0–1. */
export function tilePlanes(picture: Pixels, box: PixelBox): Float32Array {
  const count = box.width * box.height;
  const planes = new Float32Array(3 * count);
  for (let y = 0; y < box.height; y++) {
    for (let x = 0; x < box.width; x++) {
      const from = ((box.y + y) * picture.width + box.x + x) * 4;
      const to = y * box.width + x;
      for (let c = 0; c < 3; c++) {
        planes[c * count + to] = picture.data[from + c] / 255;
      }
    }
  }
  return planes;
}

/** What the model drew (RGB planes, about 0–1) as opaque pixels. */
export function planePixels(
  planes: Float32Array,
  width: number,
  height: number,
): Pixels {
  const count = width * height;
  const data = new Uint8ClampedArray(count * 4);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) data[i * 4 + c] = planes[c * count + i] * 255;
    data[i * 4 + 3] = 255;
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
 * Upscales `picture` tile by tile into `sink` (the result's size, empty),
 * telling `progress` the share done before each tile.
 */
export async function upscaleTiles(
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
    const drawn = await model(
      tilePlanes(picture, tile),
      tile.width,
      tile.height,
    );
    let pixels = planePixels(drawn, tile.width * scale, tile.height * scale);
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
