import type { PropSchema } from '../../schema';
import { valueKey } from '../stroke-cache';
import { onDeviceLost } from './device';
import {
  closePicture,
  copyOfPicture,
  type Picture,
  pictureBytes,
} from './picture';
import type { GpuContext, GpuRenderer } from './renderer';

/*
 * Worker only. What is drawn from values alone, kept on the GPU by a key
 * of those values and the picture's size: a drawing layer's picture (a
 * shape, a text: `drawnFromValues`) and a mask that reads no picture (a
 * box, an ellipse, a path, brush strokes, with their soft edge:
 * `gpu/mask.ts`). A change elsewhere (a slider on a layer under them,
 * their own opacity or blend) then lays the same picture on again rather
 * than drawing it again: the canvas's coverage, its upload and a soft
 * edge's blur are paid once for the values, as Photoshop keeps a layer's
 * pixels. Copies in and out, exact (floats moved, not drawn again).
 *
 * The pictures count in the one memory budget (`cache.ts`): past it they
 * go, the least recently used first, right after the GPU's pool and
 * tables, and one let go is drawn again when asked. A lost device takes
 * them all.
 */

type Kept = {
  device: GPUDevice;
  picture: Picture;
  bytes: number;
  used: number;
};

const kept = new Map<string, Kept>();
let clock = 0;
let bytesKept = 0;
let onKept: (() => void) | null = null;

/** Runs `listener` whenever a picture is kept: the budget may be past. */
export function whenDrawingsKept(listener: () => void) {
  onKept = listener;
}

function forget(key: string) {
  const found = kept.get(key);
  if (!found) return;
  kept.delete(key);
  bytesKept -= found.bytes;
  closePicture(found.device, found.picture);
}

/** A copy of the picture kept by `key` (the caller's), or null when none is. */
export function keptDrawing(device: GPUDevice, key: string): Picture | null {
  const found = kept.get(key);
  if (!found || found.device !== device) return null;
  found.used = ++clock;
  return copyOfPicture(device, found.picture);
}

/** Keeps a copy of `picture`, drawn from what `key` names; the caller keeps `picture`. */
export function keepDrawing(device: GPUDevice, key: string, picture: Picture) {
  forget(key);
  const copy = copyOfPicture(device, picture);
  const bytes = pictureBytes(copy);
  kept.set(key, { device, picture: copy, bytes, used: ++clock });
  bytesKept += bytes;
  onKept?.();
}

/** Bytes the kept pictures hold. */
export const keptDrawingBytes = () => bytesKept;

/** Lets kept pictures go, the least recently used first, until `bytes` are freed: the bytes freed. */
export function letGoKeptDrawings(bytes: number): number {
  if (bytes <= 0) return 0;
  const byAge = [...kept.entries()].sort((a, b) => a[1].used - b[1].used);
  let freed = 0;
  for (const [key, each] of byAge) {
    if (freed >= bytes) break;
    freed += each.bytes;
    forget(key);
  }
  return freed;
}

/** Lets every kept picture go. */
export function forgetKeptDrawings() {
  for (const key of [...kept.keys()]) forget(key);
}

onDeviceLost(() => forgetKeptDrawings());

/**
 * A drawing layer's renderer whose picture is kept (`keptDrawing`): its
 * own values (its spec's props: not the opacity, blend or mask the engine
 * lays it on with), the picture's size and scale are all it draws
 * from, never the pixels under it. Kept only when it read nothing else
 * while drawing (another photo or layer, a brush's art, an asset, what is
 * under a board): those can change while its values stay.
 */
export function drawnFromValues<S extends PropSchema>(
  { kind, props: own }: { kind: string; props: S },
  render: GpuRenderer<S>,
): GpuRenderer<S> {
  const names = Object.keys(own);
  return async (input, props, context) => {
    const values = Object.fromEntries(
      names.map((name) => [name, (props as Record<string, unknown>)[name]]),
    );
    const key = valueKey(
      `${kind} ${input.width}x${input.height} at ${context.scale}`,
      values,
    );
    const found = keptDrawing(context.device, key);
    if (found) return found;
    let read = false;
    const reads =
      <A extends unknown[], R>(call: (...args: A) => R) =>
      (...args: A): R => {
        read = true;
        return call(...args);
      };
    const watched: GpuContext = {
      ...context,
      photo: reads(context.photo),
      ...(context.asset ? { asset: reads(context.asset) } : {}),
      ...(context.layer ? { layer: reads(context.layer) } : {}),
      ...(context.art ? { art: reads(context.art) } : {}),
      get under() {
        read = true;
        return context.under;
      },
    };
    const out = await render(input, props, watched);
    if (!read && out !== input) keepDrawing(context.device, key, out);
    return out;
  };
}
