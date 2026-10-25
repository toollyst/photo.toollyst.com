import { assets, tick } from '../state';
import { onDeviceLost } from './device';
import { BUFFER } from './flags';

/*
 * Worker only. Tables of floats a pass reads (`PixelPass.table`) on the
 * GPU. A table made from an asset (a LUT's .cube grid: 65³ is 3 MB, 256³
 * is 201 MB) goes up once per device and is used again (the user,
 * 2026-10-23), by the asset's id: an id always means the same file. It is
 * a cache like an asset's decoded pixels: let go when the asset goes, when
 * the device is lost, and under the render cache's memory budget
 * (`cache.ts`'s `trim`), and made again when asked. An asset's picture on
 * the GPU (`asset-pictures.ts`) is kept the same way, beside its tables.
 */

/** A table on the GPU, with what its pass needs to read it. */
export type AssetTable<T> = { buffer: GPUBuffer; info: T };

/** Something made from an asset and kept on the GPU: its bytes, when it was last used, and how it is let go. */
type Kept = {
  value: unknown;
  bytes: number;
  used: number;
  release: () => void;
};

const kept = new Map<GPUDevice, Map<string, Kept>>();

/** What is kept on `device` by `key` (an asset's id, and what was made from it after a NUL), marked used; undefined when nothing is. */
export function foundOnDevice(
  device: GPUDevice,
  key: string,
): unknown | undefined {
  const known = kept.get(device)?.get(key);
  if (known) known.used = tick();
  return known?.value;
}

/** Keeps `value` on `device` by `key`, `bytes` big, let go by `release`; gives it back. */
export function keepOnDevice<T>(
  device: GPUDevice,
  key: string,
  value: T,
  bytes: number,
  release: () => void,
): T {
  let entries = kept.get(device);
  if (!entries) {
    entries = new Map();
    kept.set(device, entries);
  }
  entries.set(key, { value, bytes, used: tick(), release });
  return value;
}

/**
 * A buffer the GPU refuses is only logged and reads as zeros: a table past
 * its limit is an error instead.
 */
export function checkTableFits(device: GPUDevice, table: Float32Array) {
  if (table.byteLength > device.limits.maxStorageBufferBindingSize) {
    throw new Error(
      `This table is too large for the GPU engine yet: ${Math.ceil(table.byteLength / 2 ** 20)} MB, over the GPU's ${Math.floor(device.limits.maxStorageBufferBindingSize / 2 ** 20)} MB.`,
    );
  }
}

/** `table` as a storage buffer on the GPU (`checkTableFits` first). */
export function uploadTable(device: GPUDevice, table: Float32Array): GPUBuffer {
  checkTableFits(device, table);
  const buffer = device.createBuffer({
    size: Math.max(16, table.byteLength),
    usage: BUFFER.STORAGE | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(buffer, 0, table);
  return buffer;
}

/**
 * The table made from `assetId` on `device`: the one already up, or
 * `make`'s, uploaded and kept. `info` is what `make` gave with it.
 */
export async function assetTable<T>(
  device: GPUDevice,
  assetId: string,
  make: () => Promise<{ table: Float32Array; info: T }>,
): Promise<AssetTable<T>> {
  const known = foundOnDevice(device, assetId);
  if (known) return known as AssetTable<T>;
  const { table, info } = await make();
  // Another run may have put it up while this one read the file.
  const meanwhile = kept.get(device)?.get(assetId);
  if (meanwhile) return meanwhile.value as AssetTable<T>;
  const buffer = uploadTable(device, table);
  // The asset went while its file was read: this run's, then let go.
  if (!assets.has(assetId)) {
    setTimeout(() => buffer.destroy(), 0);
    return { buffer, info };
  }
  return keepOnDevice(device, assetId, { buffer, info }, table.byteLength, () =>
    buffer.destroy(),
  );
}

/** Lets the tables and pictures made from an asset go: it changed or nothing uses it. */
export function forgetAssetTable(assetId: string) {
  for (const entries of kept.values()) {
    for (const [key, entry] of entries) {
      if (key !== assetId && !key.startsWith(`${assetId}\u0000`)) continue;
      // Work already handed to the GPU keeps it until it is done.
      entry.release();
      entries.delete(key);
    }
  }
}

/** Bytes of tables and pictures made from assets, kept on the GPU. */
export function assetTableBytes(): number {
  let total = 0;
  for (const tables of kept.values()) {
    for (const entry of tables.values()) total += entry.bytes;
  }
  return total;
}

/** Lets tables and pictures go, least recently used first, until `bytes` are freed; returns how many were. */
export function letGoAssetTables(bytes: number): number {
  const all = [...kept.values()].flatMap((entries) =>
    [...entries].map(([key, entry]) => ({ entries, key, entry })),
  );
  let freed = 0;
  for (const { entries, key, entry } of all.sort(
    (a, b) => a.entry.used - b.entry.used,
  )) {
    if (freed >= bytes) break;
    entry.release();
    entries.delete(key);
    freed += entry.bytes;
  }
  return freed;
}

// A lost device's buffers and textures are gone with it.
onDeviceLost(() => kept.clear());
