/*
 * Pure. Golden results for G3 (docs/high-bit-pipeline.md §4): what the 8-bit
 * engine gives, frozen before P7 deletes it, so the GPU engine is still held
 * to it afterwards. A whole result is too large to keep in the repository
 * for every case (a 1536 × 1024 picture is 6 MB), so a golden keeps a
 * fingerprint of the 8-bit RGBA result, as text:
 * - the mean of each of GRID × GRID cells as it shows (each color times its
 *   alpha, as the 8-bit engine's premultiplied canvas holds it, and the
 *   alpha), in 1/256 of a level: whatever moves a cell's color;
 * - the exact bytes at UNIFORM points spread evenly over it (the R2
 *   sequence, worked out again from the size, so not kept);
 * - the exact bytes, and where, at the RISKY pixels of each cell where the
 *   result changes most from its neighbours: edges, where two engines part
 *   first.
 * Another result (straight floats 0–1, or bytes) is held to it by
 * `layerApart`'s rule at the kept pixels (`max`, `over`) and by its cell
 * means (`cells`), in levels of 255. Works in the worker, the window and
 * Node alike.
 */

/** Cells across and down (fewer when the picture is smaller). */
export const GOLDEN_GRID = 16;
/** Pixels kept spread evenly over the picture. */
export const GOLDEN_UNIFORM = 512;
/** Pixels kept in each cell where the result changes most. */
export const GOLDEN_RISKY = 2;

/** A result's fingerprint (base64 fields: little-endian binary). */
export type Golden = {
  width: number;
  height: number;
  /** Each cell's mean RGBA as it shows, in levels × 256, as Uint16s, row by row. */
  cells: string;
  /** RGBA bytes at the first `GOLDEN_UNIFORM` points of `uniformPoints`. */
  uniform: string;
  /** Per cell, its risky pixels: the index in the picture (Uint32) and RGBA bytes. */
  risky: string;
};

/** How far a result is from a golden, in levels of 255. */
export type GoldenApart = {
  /** The largest difference at the kept pixels (`layerApart`'s rule); NaN for a NaN or another size. */
  max: number;
  /** The largest difference of a cell's mean as it shows; NaN as `max`. */
  cells: number;
  /** The share of the kept channels more than a level apart. */
  over: number;
  /** When the result is another size: both sizes. */
  size?: string;
  /** Where `max` is: the pixel, the golden's bytes and the result's RGBA in levels (to work out its exact value there). */
  worst?: { x: number; y: number; golden: number[]; result: number[] };
};

/** A picture as RGBA: straight floats 0–1, or 8-bit bytes. */
export type GoldenPicture = {
  data: Float32Array | Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
};

/** FNV-1a of `bytes`, eight hex digits: whether an input is still the one a golden was made from. */
export function bytesHash(bytes: ArrayLike<number>): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i] & 255;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** The cells of a picture: column and row edges in pixels. */
function cellEdges(width: number, height: number) {
  const columns = Math.min(GOLDEN_GRID, width);
  const rows = Math.min(GOLDEN_GRID, height);
  const xs = Array.from({ length: columns + 1 }, (_, c) =>
    Math.floor((c * width) / columns),
  );
  const ys = Array.from({ length: rows + 1 }, (_, r) =>
    Math.floor((r * height) / rows),
  );
  return { columns, rows, xs, ys };
}

/**
 * The first `count` points of the R2 sequence over a picture, as pixel
 * indices: spread evenly, the same wherever worked out (only products,
 * sums and floors of doubles).
 */
export function uniformPoints(
  width: number,
  height: number,
  count = GOLDEN_UNIFORM,
): number[] {
  const g = 1.324717957244746;
  const a1 = 1 / g;
  const a2 = 1 / (g * g);
  const points: number[] = [];
  for (let n = 1; n <= count; n++) {
    const u = (0.5 + a1 * n) % 1;
    const v = (0.5 + a2 * n) % 1;
    const x = Math.min(width - 1, Math.floor(u * width));
    const y = Math.min(height - 1, Math.floor(v * height));
    points.push(y * width + x);
  }
  return points;
}

/** A byte's channel as it shows: a color times its alpha byte, rounded as a premultiplied canvas holds it. */
const shownByte = (bytes: ArrayLike<number>, i: number) =>
  i % 4 === 3
    ? bytes[i]
    : Math.round((bytes[i] * bytes[i - (i % 4) + 3]) / 255);

/** How much pixel `p` differs, as it shows, from its right and lower neighbours. */
function changeAt(
  bytes: ArrayLike<number>,
  width: number,
  height: number,
  p: number,
) {
  const x = p % width;
  const y = (p - x) / width;
  let most = 0;
  for (const q of [
    x + 1 < width ? p + 1 : -1,
    y + 1 < height ? p + width : -1,
  ]) {
    if (q < 0) continue;
    for (let c = 0; c < 4; c++) {
      most = Math.max(
        most,
        Math.abs(shownByte(bytes, p * 4 + c) - shownByte(bytes, q * 4 + c)),
      );
    }
  }
  return most;
}

function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(text);
}

function fromBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

/** The golden of an 8-bit RGBA result (straight, as a canvas gives it back). */
export function goldenOf(
  bytes: ArrayLike<number>,
  width: number,
  height: number,
): Golden {
  if (bytes.length !== width * height * 4) {
    throw new Error(`${bytes.length} bytes are not ${width} × ${height} RGBA.`);
  }
  const { columns, rows, xs, ys } = cellEdges(width, height);
  const cells = new Uint16Array(columns * rows * 4);
  const risky = new DataView(
    new ArrayBuffer(columns * rows * GOLDEN_RISKY * 8),
  );
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const sums = [0, 0, 0, 0];
      // The cell's risky pixels, most changing first; ties to the first.
      const best: { p: number; change: number }[] = [];
      for (let y = ys[row]; y < ys[row + 1]; y++) {
        for (let x = xs[column]; x < xs[column + 1]; x++) {
          const p = y * width + x;
          for (let c = 0; c < 4; c++) sums[c] += shownByte(bytes, p * 4 + c);
          const change = changeAt(bytes, width, height, p);
          if (
            best.length < GOLDEN_RISKY ||
            change > best[best.length - 1].change
          ) {
            best.push({ p, change });
            best.sort((a, b) => b.change - a.change || a.p - b.p);
            if (best.length > GOLDEN_RISKY) best.pop();
          }
        }
      }
      const cell = row * columns + column;
      const count = (xs[column + 1] - xs[column]) * (ys[row + 1] - ys[row]);
      for (let c = 0; c < 4; c++) {
        cells[cell * 4 + c] = Math.round((sums[c] / count) * 256);
      }
      for (let k = 0; k < GOLDEN_RISKY; k++) {
        // A cell of one pixel keeps it twice.
        const p = (best[k] ?? best[0]).p;
        const at = (cell * GOLDEN_RISKY + k) * 8;
        risky.setUint32(at, p, true);
        for (let c = 0; c < 4; c++)
          risky.setUint8(at + 4 + c, bytes[p * 4 + c]);
      }
    }
  }
  const uniform = new Uint8Array(GOLDEN_UNIFORM * 4);
  for (const [n, p] of uniformPoints(width, height).entries()) {
    for (let c = 0; c < 4; c++) uniform[n * 4 + c] = bytes[p * 4 + c];
  }
  const cellBytes = new Uint8Array(cells.length * 2);
  const view = new DataView(cellBytes.buffer);
  for (const [i, value] of cells.entries()) view.setUint16(i * 2, value, true);
  return {
    width,
    height,
    cells: toBase64(cellBytes),
    uniform: toBase64(uniform),
    risky: toBase64(new Uint8Array(risky.buffer)),
  };
}

const unit = (v: number) => Math.min(1, Math.max(0, v));
const levels = (v: number) => Math.round(v * 100) / 100;

/**
 * How far `result` is from `golden`, in levels of 255: at the kept pixels
 * as `layerApart` compares (each color times the golden's alpha byte, and
 * the alpha; `result` clipped to 0–1 as 8 bits hold it), and each cell's
 * mean as it shows (the result's color times its own alpha). A NaN in
 * `result` fails both (NaN), wherever it is.
 */
export function goldenApart(
  golden: Golden,
  result: GoldenPicture,
): GoldenApart {
  const { width, height } = golden;
  if (result.width !== width || result.height !== height) {
    return {
      max: Number.NaN,
      cells: Number.NaN,
      over: 1,
      size: `${result.width}×${result.height}, not ${width}×${height}`,
    };
  }
  const bytes = !(result.data instanceof Float32Array);
  const at = (i: number) =>
    bytes ? result.data[i] / 255 : (result.data[i] as number);
  for (let i = 0; i < result.data.length; i++) {
    if (Number.isNaN(at(i))) {
      return { max: Number.NaN, cells: Number.NaN, over: 1 };
    }
  }
  // The kept pixels: where, and their bytes.
  const kept: { p: number; rgba: number[] }[] = [];
  const uniform = fromBase64(golden.uniform);
  for (const [n, p] of uniformPoints(width, height).entries()) {
    kept.push({ p, rgba: [...uniform.subarray(n * 4, n * 4 + 4)] });
  }
  const risky = fromBase64(golden.risky);
  const riskyView = new DataView(risky.buffer);
  for (let at8 = 0; at8 < risky.length; at8 += 8) {
    kept.push({
      p: riskyView.getUint32(at8, true),
      rgba: [...risky.subarray(at8 + 4, at8 + 8)],
    });
  }
  let max = 0;
  let over = 0;
  let worst: GoldenApart['worst'];
  for (const { p, rgba } of kept) {
    const alpha = rgba[3];
    for (let c = 0; c < 4; c++) {
      const v = unit(at(p * 4 + c));
      const apart =
        c === 3
          ? Math.abs(v * 255 - alpha)
          : Math.abs(v * alpha - Math.round((rgba[c] * alpha) / 255));
      if (apart > max) {
        max = apart;
        worst = {
          x: p % width,
          y: Math.floor(p / width),
          golden: rgba,
          result: [0, 1, 2, 3].map((k) => levels(at(p * 4 + k) * 255)),
        };
      }
      if (apart > 1) over++;
    }
  }
  const { columns, rows, xs, ys } = cellEdges(width, height);
  const cellBytes = fromBase64(golden.cells);
  const cellView = new DataView(cellBytes.buffer);
  let cells = 0;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const sums = [0, 0, 0, 0];
      for (let y = ys[row]; y < ys[row + 1]; y++) {
        for (let x = xs[column]; x < xs[column + 1]; x++) {
          const i = (y * width + x) * 4;
          const alpha = unit(at(i + 3));
          for (let c = 0; c < 3; c++) sums[c] += unit(at(i + c)) * alpha * 255;
          sums[3] += alpha * 255;
        }
      }
      const cell = row * columns + column;
      const count = (xs[column + 1] - xs[column]) * (ys[row + 1] - ys[row]);
      for (let c = 0; c < 4; c++) {
        const kept = cellView.getUint16((cell * 4 + c) * 2, true) / 256;
        cells = Math.max(cells, Math.abs(sums[c] / count - kept));
      }
    }
  }
  return {
    max: levels(max),
    cells: levels(cells),
    over: over / (kept.length * 4),
    ...(worst ? { worst } : {}),
  };
}
