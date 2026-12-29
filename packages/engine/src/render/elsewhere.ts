/*
 * Worker only. What a photo keeps on the device that wasn't given with it:
 * the pixels, and the models' answers, that only its history draws. A work
 * may hold gigabytes of them, and most are never gone back to, so the
 * window tells their names alone, and brings one when a layer asks for it:
 * the photo undone to there, a moment compared with, or painted back.
 */

export type ElsewhereKind = 'asset' | 'answer';

const nameOf = (kind: ElsewhereKind, key: string) => `${kind} ${key}`;

const there = new Set<string>();
const coming = new Map<string, Promise<void>>();
const asked = new Map<number, () => void>();
let nextId = 1;
let ask: (id: number, kind: ElsewhereKind, key: string) => void = () => {};

/** How the window is asked: it answers with `brought`, once what it brings was sent. */
export function connectElsewhere(next: typeof ask) {
  ask = next;
}

/** Those the window can bring, or can no more. */
export function noteElsewhere(
  kind: ElsewhereKind,
  keys: readonly string[],
  isThere: boolean,
) {
  for (const key of keys) {
    if (isThere) there.add(nameOf(kind, key));
    else there.delete(nameOf(kind, key));
  }
}

/** The window brought what was asked for, or couldn't. */
export function brought(id: number) {
  asked.get(id)?.();
  asked.delete(id);
}

/** Resolves once it is here, or can't be; null when the window has none: nothing to wait for. */
export function bring(kind: ElsewhereKind, key: string): Promise<void> | null {
  const name = nameOf(kind, key);
  const on = coming.get(name);
  if (on) return on;
  if (!there.delete(name)) return null;
  const next = new Promise<void>((resolve) => {
    const id = nextId++;
    asked.set(id, resolve);
    ask(id, kind, key);
  }).then(() => {
    coming.delete(name);
  });
  coming.set(name, next);
  return next;
}
