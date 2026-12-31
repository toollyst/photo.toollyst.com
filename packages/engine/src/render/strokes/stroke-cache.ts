import { stableStringify } from '../../core/hash';

/*
 * Worker only. What a layer's earlier strokes drew, kept so a new stroke
 * draws only itself on top (RT-139, the user, 2026-10-25): every stroke
 * stays a value, none is dropped, and a layer that draws its strokes in
 * turn (paint, a brush mask, retouching, liquify, a painted area) asks
 * here for the longest run of them, from the first, already drawn and
 * draws the rest. Adding the n-th stroke then costs one stroke, not n.
 *
 * A drawing is found by a key of all it depends on: the layer's other
 * settings and size, the pictures its strokes read, and every stroke so
 * far (`strokeKeys`), so a changed earlier stroke finds an earlier drawing
 * or none, never a wrong one. A layer keeps a drawing and the one it went
 * on from (an undo of the last stroke finds it); the one before that goes.
 * The drawings are pixels in the worker's one memory budget: `cache.ts`
 * counts them and lets the least recently used go, and one let go is
 * drawn again from the strokes. Pure apart from the drawings it holds, so
 * the tests run it as the worker does.
 */

/* ---------- keys ---------- */

/** A number's 64 bits, read as two words. */
const float = new Float64Array(1);
const words = new Uint32Array(float.buffer);

/**
 * 64 bits of everything fed in, in two lanes mixed differently: no two
 * drawings a cache holds share a key. Values are walked as they are
 * (each number's bits, objects' keys in their order), never written out
 * as text: a stroke's thousands of points hash in their own time. Keys in
 * another order give another key, which only misses a drawing.
 */
class Hash {
  private a = 0x811c9dc5;
  private b = 0x9747b28c;

  private word(n: number) {
    this.a = Math.imul(this.a ^ n, 0x01000193);
    this.b = Math.imul(this.b ^ n, 0x5bd1e995);
    this.b ^= this.b >>> 15;
  }

  text(text: string) {
    this.word(0x7e57 ^ text.length);
    for (let i = 0; i < text.length; i++) this.word(text.charCodeAt(i));
  }

  value(value: unknown) {
    if (typeof value === 'number') {
      float[0] = value;
      this.word(0x6e);
      this.word(words[0]);
      this.word(words[1]);
    } else if (typeof value === 'string') {
      this.text(value);
    } else if (typeof value === 'boolean') {
      this.word(value ? 0x7472 : 0x6661);
    } else if (Array.isArray(value)) {
      this.word(0x5b ^ (value.length << 8));
      for (const each of value) this.value(each);
    } else if (value && typeof value === 'object') {
      this.word(0x7b);
      for (const [key, each] of Object.entries(value)) {
        // A key left undefined draws as one left out.
        if (each === undefined) continue;
        this.text(key);
        this.value(each);
      }
      this.word(0x7d);
    } else {
      this.word(0x6e75);
    }
  }

  key(): string {
    const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
    return hex(this.a) + hex(this.b);
  }
}

/**
 * The key of each run of `strokes` from the first: `keys[k]` stands for
 * `base` (what else the drawing depends on) and `strokes[0..k)`, so there
 * is one more key than strokes. `reads(index)` names what that stroke
 * reads besides itself (a picture's `pictureKey`), '' for nothing.
 */
export function strokeKeys(
  base: string,
  strokes: readonly unknown[],
  reads: (index: number) => string = () => '',
): string[] {
  const hash = new Hash();
  hash.text(base);
  const keys = [hash.key()];
  for (let i = 0; i < strokes.length; i++) {
    hash.value(strokes[i]);
    hash.text(reads(i));
    keys.push(hash.key());
  }
  return keys;
}

/** The key of `value` under `base`, walked as `strokeKeys` walks a stroke. */
export function valueKey(base: string, value: unknown): string {
  const hash = new Hash();
  hash.text(base);
  hash.value(value);
  return hash.key();
}

/**
 * A layer's own settings (those of its spec, `schema`) but its strokes
 * (`strokes`), as a key's part: what else its drawing depends on. Not the
 * opacity, blend or mask the engine lays the drawing on with.
 */
export function settingsKey(
  schema: Record<string, unknown>,
  props: Record<string, unknown>,
  strokes: string,
): string {
  return stableStringify(
    Object.fromEntries(
      Object.keys(schema)
        .filter((key) => key !== strokes)
        .map((key) => [key, props[key]]),
    ),
  );
}

const pictureIds = new WeakMap<object, string>();
let lastPicture = 0;

/**
 * A key for the pixels of a picture (a bitmap or a GPU picture): the same
 * key for the same picture object, which never changes, and for one the
 * pipeline says has the same pixels (`samePixels`).
 */
export function pictureKey(picture: object | null | undefined): string {
  if (!picture) return 'none';
  let id = pictureIds.get(picture);
  if (!id) {
    id = `picture ${++lastPicture}`;
    pictureIds.set(picture, id);
  }
  return id;
}

/**
 * Tells that `picture` holds pixels `key` names (`'clear'`, or another
 * picture's `pictureKey`): a board's clear buffer, made again each run,
 * then finds what was drawn over the last one.
 */
export function samePixels(picture: object, key: string) {
  pictureIds.set(picture, key);
}

/* ---------- the drawings ---------- */

type Kept = {
  value: unknown;
  bytes: number;
  used: number;
  /** The key of the drawing this one went on from. */
  from: string | null;
  close: (value: unknown) => void;
};

const kept = new Map<string, Kept>();
let clock = 0;
let bytesKept = 0;
let painted = 0;
const listeners: (() => void)[] = [];

/** Calls `listener` whenever a drawing is kept: the budget may be past. */
export function whenStrokesKept(listener: () => void) {
  listeners.push(listener);
}

/** What a run of strokes drew: how many (`done`), and the drawing. */
export type Drawn<T> = { done: number; value: T };

/**
 * The longest run of strokes (from the first) whose drawing is kept, by
 * their `strokeKeys`; null when none is (draw them all).
 */
export function drawnSoFar<T>(keys: readonly string[]): Drawn<T> | null {
  for (let done = keys.length - 1; done > 0; done--) {
    const found = kept.get(keys[done]);
    if (found) {
      found.used = ++clock;
      return { done, value: found.value as T };
    }
  }
  return null;
}

function forget(key: string) {
  const found = kept.get(key);
  if (!found) return;
  kept.delete(key);
  bytesKept -= found.bytes;
  found.close(found.value);
}

/**
 * Keeps `value`, what the strokes of `keys` drew, all of them (`bytes` of
 * memory; `close` lets it go). `from` is how many were drawn already
 * (`drawnSoFar`), null when all were drawn now: that drawing stays, the
 * one it went on from goes. Nothing is kept for no strokes.
 */
export function keepDrawn<T>(
  keys: readonly string[],
  from: number | null,
  value: T,
  bytes: number,
  close: (value: T) => void,
) {
  const done = keys.length - 1;
  const key = keys[done];
  if (done < 1 || from === done) {
    close(value);
    return;
  }
  painted += done - (from ?? 0);
  forget(key);
  const parent = from !== null && from > 0 ? keys[from] : null;
  const before = parent ? kept.get(parent)?.from : null;
  if (before && before !== key) forget(before);
  kept.set(key, {
    value,
    bytes,
    used: ++clock,
    from: parent,
    close: close as (value: unknown) => void,
  });
  bytesKept += bytes;
  for (const listener of listeners) listener();
}

/** How many strokes were painted so far, not laid on as kept: for a bench. */
export const strokesPainted = () => painted;

/** Bytes the kept drawings hold. */
export const strokeDrawingBytes = () => bytesKept;

/**
 * Lets kept drawings go, the least recently used first, until `bytes`
 * are freed, keeping the `newest` most recently used: the bytes freed.
 */
export function letGoStrokeDrawings(bytes: number, newest = 0): number {
  if (bytes <= 0) return 0;
  const byAge = [...kept.entries()].sort((a, b) => a[1].used - b[1].used);
  let freed = 0;
  for (const [key, each] of byAge.slice(
    0,
    Math.max(0, byAge.length - newest),
  )) {
    if (freed >= bytes) break;
    freed += each.bytes;
    forget(key);
  }
  return freed;
}

/** Lets every kept drawing go. */
export function forgetStrokeDrawings() {
  for (const key of [...kept.keys()]) forget(key);
}
