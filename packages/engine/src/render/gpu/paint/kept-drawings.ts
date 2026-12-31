import type { PropSchema } from '../../../schema';
import { valueKey } from '../../strokes/stroke-cache';
import { type PixelTest, testedBoxesOf } from '../bounds';
import { onDeviceLost } from '../device';
import { emptyPicture } from '../empty';
import {
  boxOfPicture,
  closePicture,
  copyInto,
  copyOfPicture,
  type Picture,
  type PictureBox,
  pictureBytes,
} from '../picture';
import type { GpuContext, GpuRenderer } from '../renderer';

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
 * Only the box a drawing covers is kept, as Photoshop keeps a layer's
 * pixels within its bounds: a text on a 24 MP canvas holds a few MB, not
 * the canvas's 384. Outside the box every channel is exactly 0, so laying
 * the box on a clear picture gives the drawing back bit for bit. The box
 * is measured on the GPU after the drawing is kept (the render does not
 * wait for it); until then the whole picture is kept.
 *
 * The pictures count in the one memory budget (`cache.ts`): past it they
 * go, the least recently used first, right after the GPU's pool and
 * tables, and one let go is drawn again when asked. A lost device takes
 * them all.
 */

type Kept = {
  device: GPUDevice;
  /** What is drawn: the whole picture, or its box (null: nothing drawn). */
  picture: Picture | null;
  /** Where `picture` lies in the whole, and the whole's size. */
  at: { x: number; y: number };
  width: number;
  height: number;
  bytes: number;
  used: number;
};

/** Pixels any channel of which is not 0: what a clear picture does not give back. */
const ANYTHING: PixelTest = {
  name: 'not clear',
  code: /* wgsl */ `
fn test(c: vec4f, at: vec2u) -> u32 {
  return select(0u, 2u, any(c != vec4f(0.0)));
}
`,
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
  if (found.picture) closePicture(found.device, found.picture);
}

/** A copy of the picture kept by `key` (the caller's), or null when none is. */
export function keptDrawing(device: GPUDevice, key: string): Picture | null {
  const found = kept.get(key);
  if (!found || found.device !== device) return null;
  found.used = ++clock;
  const { picture, at, width, height } = found;
  if (picture && picture.width === width && picture.height === height) {
    return copyOfPicture(device, picture);
  }
  const out = emptyPicture(device, width, height);
  if (picture) copyInto(device, picture, out, at.x, at.y);
  return out;
}

/** Keeps a copy of `picture`, drawn from what `key` names; the caller keeps `picture`. */
export function keepDrawing(device: GPUDevice, key: string, picture: Picture) {
  forget(key);
  const copy = copyOfPicture(device, picture);
  const whole: Kept = {
    device,
    picture: copy,
    at: { x: 0, y: 0 },
    width: copy.width,
    height: copy.height,
    bytes: pictureBytes(copy),
    used: ++clock,
  };
  kept.set(key, whole);
  bytesKept += whole.bytes;
  onKept?.();
  testedBoxesOf(device, copy, ANYTHING).then(
    ({ sure }) => keepBox(key, whole, sure),
    // Kept whole: still exact, only larger.
    () => {},
  );
}

/** The kept `whole` cut to `box` (null: nothing drawn), unless it went meanwhile. */
function keepBox(key: string, whole: Kept, box: PictureBox | null) {
  const copy = whole.picture;
  if (kept.get(key) !== whole || !copy) return;
  if (box && box.width === copy.width && box.height === copy.height) return;
  const part = box ? boxOfPicture(whole.device, copy, box) : null;
  const bytes = part ? pictureBytes(part) : 0;
  kept.set(key, {
    ...whole,
    picture: part,
    at: box ? { x: box.x, y: box.y } : { x: 0, y: 0 },
    bytes,
  });
  bytesKept += bytes - whole.bytes;
  closePicture(whole.device, copy);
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
