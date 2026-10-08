/*
 * A picture run through a model in square tiles, so a large photo fits in
 * memory and a model with a fixed input size takes any picture. Tiles
 * overlap and are blended where they do: each tile's weight falls towards
 * the edges it shares with another, so no seam shows where the model saw
 * less around a pixel. A picture smaller than a tile is mirrored out to the
 * tile's size. Plain arithmetic on RGBA bytes, no canvas.
 */

/** RGBA pixels, 8 bits a channel, row by row: the shape of `ImageData`. */
export type TilePixels = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

export type TileSpec = {
  /** Width and height of every tile the model sees, in pixels. */
  size: number;
  /** Pixels two neighbouring tiles share at least, blended across. */
  overlap: number;
};

/**
 * One tile's picture, red, green then blue planes of `size` × `size`, 0–1,
 * in; the same out. Resolves to what the model made of it.
 */
export type TileRun = (
  tile: Float32Array,
  done: number,
  total: number,
) => Promise<ArrayLike<number>>;

/**
 * Where tiles start along a side of `length`: `size` apart less `overlap`,
 * the last one ending at the edge. One tile at 0 when it fits.
 */
export function tileStarts(
  length: number,
  size: number,
  overlap: number,
): number[] {
  if (length <= size) return [0];
  const step = Math.max(1, size - overlap);
  const count = Math.ceil((length - size) / step) + 1;
  // Spread evenly, so every pair shares at least `overlap`.
  return Array.from({ length: count }, (_, i) =>
    Math.round((i * (length - size)) / (count - 1)),
  );
}

/**
 * A tile's weight at `at` (0 … size − 1) along one side: rising over the
 * first `overlap` pixels when a tile comes before it, falling over the last
 * when one comes after. Never 0, so every pixel has a weight.
 */
export function rampWeight(
  at: number,
  size: number,
  overlap: number,
  before: boolean,
  after: boolean,
): number {
  let weight = 1;
  if (before && at < overlap) weight = Math.min(weight, (at + 0.5) / overlap);
  if (after && size - 1 - at < overlap) {
    weight = Math.min(weight, (size - at - 0.5) / overlap);
  }
  return weight;
}

/** `at` mirrored back inside 0 … length − 1 (… 2 1 0 1 2 …). */
function mirror(at: number, length: number): number {
  if (length === 1) return 0;
  const period = 2 * (length - 1);
  const folded = ((at % period) + period) % period;
  return folded < length ? folded : period - folded;
}

/**
 * The picture after `run` saw it in tiles: color from the blended tiles,
 * alpha as it was. Tiles run one after another, so memory stays at one.
 */
export async function mapTiles(
  picture: TilePixels,
  { size, overlap }: TileSpec,
  run: TileRun,
): Promise<TilePixels> {
  const { width, height, data } = picture;
  const xs = tileStarts(width, size, overlap);
  const ys = tileStarts(height, size, overlap);
  const total = xs.length * ys.length;
  const area = size * size;
  const sum = new Float32Array(width * height * 3);
  const weights = new Float32Array(width * height);
  const tile = new Float32Array(3 * area);
  const rowWeight = new Float32Array(size);
  const columnWeight = new Float32Array(size);
  let done = 0;
  for (let ty = 0; ty < ys.length; ty++) {
    const top = ys[ty];
    for (let i = 0; i < size; i++) {
      rowWeight[i] = rampWeight(i, size, overlap, ty > 0, ty < ys.length - 1);
    }
    for (let tx = 0; tx < xs.length; tx++) {
      const left = xs[tx];
      for (let i = 0; i < size; i++) {
        columnWeight[i] = rampWeight(
          i,
          size,
          overlap,
          tx > 0,
          tx < xs.length - 1,
        );
      }
      for (let y = 0; y < size; y++) {
        const from = mirror(top + y, height) * width;
        for (let x = 0; x < size; x++) {
          const at = (from + mirror(left + x, width)) * 4;
          const to = y * size + x;
          tile[to] = data[at] / 255;
          tile[area + to] = data[at + 1] / 255;
          tile[2 * area + to] = data[at + 2] / 255;
        }
      }
      const out = await run(tile, done, total);
      done++;
      // Only the part on the picture: a mirrored margin is the model's room.
      const rows = Math.min(size, height - top);
      const columns = Math.min(size, width - left);
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < columns; x++) {
          const weight = rowWeight[y] * columnWeight[x];
          const from = y * size + x;
          const to = (top + y) * width + left + x;
          weights[to] += weight;
          sum[to * 3] += out[from] * weight;
          sum[to * 3 + 1] += out[area + from] * weight;
          sum[to * 3 + 2] += out[2 * area + from] * weight;
        }
      }
    }
  }
  const result = new Uint8ClampedArray(data.length);
  for (let i = 0; i < weights.length; i++) {
    // The clamped array rounds to the nearest.
    const scale = 255 / weights[i];
    result[i * 4] = sum[i * 3] * scale;
    result[i * 4 + 1] = sum[i * 3 + 1] * scale;
    result[i * 4 + 2] = sum[i * 3 + 2] * scale;
    result[i * 4 + 3] = data[i * 4 + 3];
  }
  return { width, height, data: result };
}
