/*
 * Pictures larger than the memory a piece of work may hold, held in
 * tiles: the tiles not used for the longest go to a disk past a limit
 * (the engine's scratch, `render/scratch.ts`) and are read back, as they
 * were, when they are needed again (high-bit-pipeline.md §3, the user
 * 2026-10-24: "Photoshop's way, 70 % of RAM and the disk"). Work that
 * reads a part gets a copy of it (`Plane.read`), counted against the same
 * limit until it gives it back (`SpillPool.done`), so the limit bounds
 * what the work holds, not what it can make. A part reads only the tiles
 * it lies on, so a narrow strip down the picture reads no more than
 * itself. Pure: the disk is handed in.
 */

/** Where tiles go past the limit: raw bytes, read back as they were (`render/scratch.ts`'s `Scratch`). */
export interface SpillDisk {
  /** Writes `data`; its name, or null when there is no room (or the disk says no). */
  write(data: ArrayBufferView): Promise<string | null>;
  read(name: string): Promise<ArrayBuffer>;
  remove(name: string): void;
}

/** Values a plane holds: floats, or bytes (where a picture covers). */
export type Values = Float32Array | Uint8Array;
type Make = { new (length: number): Values; new (buffer: ArrayBuffer): Values };

/** Thrown when a tile had to go to the disk and the disk had no room for it. */
export class OutOfDisk extends Error {
  constructor(readonly bytes: number) {
    super('The disk’s scratch had no room for the rest.');
  }
}

/** A part of a plane in whole pixels. */
export type Box = { x: number; y: number; width: number; height: number };

type Tile = Box & {
  data: Values | null;
  /** Its file on the disk while it holds these values (written, not changed since). */
  file: string | null;
  used: number;
  pins: number;
};

/** The most bytes a band of rows read off the GPU stages at once. */
const BAND_BYTES = 64 * 1024 * 1024;
/** A tile's side at most: 512 px (4 MiB of RGBA floats). */
const TILE_SIDE = 512;

/**
 * The memory one piece of work may hold (`limit`) and the disk past it.
 * Keeps count of what it held at most and what went to the disk.
 */
export class SpillPool {
  /** Bytes held now: tiles in memory and parts handed out. */
  held = 0;
  /** The most it held at once. */
  peak = 0;
  /** Bytes on the disk now, and the most at once. */
  onDisk = 0;
  peakOnDisk = 0;
  /** Bytes written to the disk and read back, all told. */
  written = 0;
  readBack = 0;
  private readonly planes = new Set<Plane>();
  private tick = 0;

  /**
   * `limit` bytes in memory; `disk` past it (none: the work holds what it
   * must, past the limit); `told` hears each change in what it holds.
   */
  constructor(
    readonly limit: number,
    readonly disk: SpillDisk | null,
    private readonly told?: (change: number) => void,
  ) {}

  /** A plane of `width` × `height` with `channels` values a pixel, all 0 until written. */
  plane(
    width: number,
    height: number,
    channels: number,
    kind: 'float' | 'byte' = 'float',
  ): Plane {
    const plane = new Plane(this, width, height, channels, kind);
    this.planes.add(plane);
    return plane;
  }

  /** The rows of `rowBytes` a band read at once holds: an eighth of the limit, 64 MiB at most, a row at least. */
  bandRows(rowBytes: number): number {
    const most = Math.min(BAND_BYTES, Math.max(4096, this.limit / 8));
    return Math.max(1, Math.floor(most / Math.max(1, rowBytes)));
  }

  /**
   * A tile's size for `pixel` bytes a pixel: about square, 512 px a
   * side at most, and a sixteenth of the limit at most (16 px a side at
   * least), so many fit in memory at once.
   */
  tileOf(pixel: number): { cols: number; rows: number } {
    const most = Math.max(4096, this.limit / 16);
    const cols = Math.min(
      TILE_SIDE,
      Math.max(16, Math.floor(Math.sqrt(most / pixel))),
    );
    const rows = Math.min(
      TILE_SIDE,
      Math.max(1, Math.floor(most / (cols * pixel))),
    );
    return { cols, rows };
  }

  /** Room for `bytes` more, tiles not used for the longest written out first; then counted as held. */
  async take(bytes: number): Promise<void> {
    while (this.held + bytes > this.limit) {
      const tile = this.oldest();
      if (!tile) break;
      await tile.plane.spill(tile.tile);
    }
    this.count(bytes);
  }

  /** Gives back parts handed out (`Plane.read`) or bytes taken. */
  done(...parts: (Values | number)[]) {
    for (const part of parts) {
      this.count(-(typeof part === 'number' ? part : part.byteLength));
    }
  }

  /** Lets every plane go, its files with it, and anything still handed out. */
  close() {
    for (const plane of [...this.planes]) plane.close();
    if (this.held) this.count(-this.held);
  }

  /** @internal */
  count(bytes: number) {
    this.held += bytes;
    if (this.held > this.peak) this.peak = this.held;
    this.told?.(bytes);
  }

  /** @internal */
  stamp() {
    return ++this.tick;
  }

  /** @internal */
  forget(plane: Plane) {
    this.planes.delete(plane);
  }

  /** @internal */
  disked(bytes: number) {
    this.onDisk += bytes;
    if (this.onDisk > this.peakOnDisk) this.peakOnDisk = this.onDisk;
  }

  private oldest(): { plane: Plane; tile: Tile } | null {
    let best: { plane: Plane; tile: Tile } | null = null;
    for (const plane of this.planes) {
      for (const tile of plane.tiles) {
        if (!tile.data || tile.pins) continue;
        if (!best || tile.used < best.tile.used) best = { plane, tile };
      }
    }
    return best;
  }
}

/**
 * What a part of a picture's values is read from (`Plane.read`): a plane,
 * or values kept elsewhere read straight from there (another photo where
 * the engine keeps it). The copy it gives is counted in its pool until it
 * is given back (`SpillPool.done`).
 */
export interface PlaneReader {
  readonly width: number;
  readonly height: number;
  readonly channels: number;
  read(box?: Box): Promise<Values>;
}

/**
 * A picture's values (`channels` a pixel, row by row) in tiles, held in
 * memory or on the disk as the pool's limit lets.
 */
export class Plane implements PlaneReader {
  /** @internal */
  readonly tiles: Tile[] = [];
  /** Its tiles' width: a strip this wide down the plane reads only itself. */
  readonly tileWidth: number;
  private readonly make: Make;
  private readonly size: number;
  private closed = false;

  /** @internal Made by `SpillPool.plane`. */
  constructor(
    private readonly pool: SpillPool,
    readonly width: number,
    readonly height: number,
    readonly channels: number,
    kind: 'float' | 'byte',
  ) {
    this.make = (kind === 'float' ? Float32Array : Uint8Array) as Make;
    this.size = kind === 'float' ? 4 : 1;
    const tile = pool.tileOf(channels * this.size);
    const cols = Math.min(width, tile.cols);
    const rows = tile.rows;
    this.tileWidth = cols;
    for (let y = 0; y < height; y += rows) {
      for (let x = 0; x < width; x += cols) {
        this.tiles.push({
          x,
          y,
          width: Math.min(cols, width - x),
          height: Math.min(rows, height - y),
          data: null,
          file: null,
          used: 0,
          pins: 0,
        });
      }
    }
  }

  /** The values in `box` (all of it by default), row by row: a copy the caller gives back (`SpillPool.done`). */
  async read(box: Box = this.whole()): Promise<Values> {
    const out = new this.make(box.width * box.height * this.channels);
    await this.pool.take(out.byteLength);
    await this.each(box, false, (data, from, to, length) =>
      out.set(data.subarray(from, from + length), to),
    );
    return out;
  }

  /** Writes `values` (row by row, `box`'s size; all of the plane by default) into `box`. */
  async write(values: Values, box: Box = this.whole()): Promise<void> {
    await this.each(box, true, (data, from, to, length) =>
      data.set(values.subarray(to, to + length), from),
    );
  }

  /** Lets its tiles go, in memory and on the disk. */
  close() {
    if (this.closed) return;
    this.closed = true;
    for (const tile of this.tiles) {
      if (tile.data) this.pool.count(-tile.data.byteLength);
      tile.data = null;
      this.drop(tile);
    }
    this.pool.forget(this);
  }

  /** @internal Writes a tile to the disk (unless it is there already) and lets it go from memory. */
  async spill(tile: Tile) {
    const data = tile.data;
    if (!data) return;
    tile.pins++;
    try {
      if (!tile.file) {
        const disk = this.pool.disk;
        const name = disk ? await disk.write(data) : null;
        if (!name) throw new OutOfDisk(data.byteLength);
        tile.file = name;
        this.pool.written += data.byteLength;
        this.pool.disked(data.byteLength);
      }
    } finally {
      tile.pins--;
    }
    tile.data = null;
    this.pool.count(-data.byteLength);
  }

  private whole(): Box {
    return { x: 0, y: 0, width: this.width, height: this.height };
  }

  /**
   * Each row of `box` on each tile it lies on, the tile in memory (read
   * back, or made when all of it is to be written): `row` copies `length`
   * values between the tile's `data` at `from` and the part's at `to`.
   */
  private async each(
    box: Box,
    changing: boolean,
    row: (data: Values, from: number, to: number, length: number) => void,
  ) {
    if (this.closed) throw new Error('This plane was let go.');
    const { channels } = this;
    for (const tile of this.tiles) {
      const x0 = Math.max(box.x, tile.x);
      const x1 = Math.min(box.x + box.width, tile.x + tile.width);
      const y0 = Math.max(box.y, tile.y);
      const y1 = Math.min(box.y + box.height, tile.y + tile.height);
      if (x0 >= x1 || y0 >= y1) continue;
      const all =
        changing &&
        x0 === tile.x &&
        y0 === tile.y &&
        x1 === tile.x + tile.width &&
        y1 === tile.y + tile.height;
      const data = await this.held(tile, all);
      const length = (x1 - x0) * channels;
      for (let y = y0; y < y1; y++) {
        row(
          data,
          ((y - tile.y) * tile.width + x0 - tile.x) * channels,
          ((y - box.y) * box.width + x0 - box.x) * channels,
          length,
        );
      }
      if (changing) this.drop(tile);
    }
  }

  /** The tile's values in memory: read back from the disk, or made (all 0; `fresh`: all to be written). */
  private async held(tile: Tile, fresh: boolean): Promise<Values> {
    tile.used = this.pool.stamp();
    if (tile.data) return tile.data;
    const length = tile.width * tile.height * this.channels;
    const bytes = length * this.size;
    tile.pins++;
    try {
      await this.pool.take(bytes);
      const disk = this.pool.disk;
      if (tile.file && disk && !fresh) {
        tile.data = new this.make(await disk.read(tile.file));
        this.pool.readBack += bytes;
      } else {
        tile.data = new this.make(length);
      }
    } finally {
      tile.pins--;
    }
    return tile.data;
  }

  /** Its file goes: the values in memory are the only ones now. */
  private drop(tile: Tile) {
    if (!tile.file) return;
    this.pool.disk?.remove(tile.file);
    this.pool.onDisk -= tile.width * tile.height * this.channels * this.size;
    tile.file = null;
  }
}

/** A disk in memory: for tests and benches, what the scratch does without one. */
export function memoryDisk(room = Number.POSITIVE_INFINITY): SpillDisk & {
  files: Map<string, ArrayBuffer>;
} {
  const files = new Map<string, ArrayBuffer>();
  let used = 0;
  let next = 0;
  return {
    files,
    async write(data) {
      if (used + data.byteLength > room) return null;
      used += data.byteLength;
      const copy = new Uint8Array(data.byteLength);
      copy.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
      const name = `tile-${++next}`;
      files.set(name, copy.buffer);
      return name;
    },
    async read(name) {
      const data = files.get(name);
      if (!data) throw new Error('No such tile.');
      return data.slice(0);
    },
    remove(name) {
      const data = files.get(name);
      if (data) used -= data.byteLength;
      files.delete(name);
    },
  };
}
