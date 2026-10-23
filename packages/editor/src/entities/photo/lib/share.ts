/*
 * Copies for the undo history that reuse what did not change. An edit
 * changes a few values of a document, so a copy of it shares every other
 * part with the copy before it: a thousand undo steps of a heavy document
 * (a LUT, many brush strokes) hold that document about once, not a
 * thousand times. The parts are never changed in place: undo copies them
 * back into the photo.
 */

/**
 * The copy last made of each part of a photo, by the part: an edit keeps
 * the parts it did not touch, so they find their copy wherever they moved
 * to (strokes after the oldest went). Checked before it is used.
 */
const copies = new WeakMap<object, unknown>();

const isPlain = (value: object): value is Record<string, unknown> => {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

/** An array's item that has an id: matched by it, so a layer added in front leaves the rest shared. */
const idOf = (value: unknown): string | undefined =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { id?: unknown }).id === 'string'
    ? (value as { id: string }).id
    : undefined;

function sameBytes(a: ArrayBufferView, b: ArrayBufferView): boolean {
  if (a.constructor !== b.constructor || a.byteLength !== b.byteLength)
    return false;
  const x = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  const y = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

/**
 * Parts already copied in this pass of copies (`share`'s `checked`): one
 * edit's copy of the photo before it and after it reach the same parts,
 * and nothing changes them in between, so the second finds them at once.
 */
type Checked = WeakSet<object> | undefined;

function shareArray(
  next: unknown[],
  previous: unknown,
  checked: Checked,
): unknown[] {
  const before = Array.isArray(previous) ? previous : [];
  let byId: Map<string | undefined, unknown> | undefined;
  let same = before.length === next.length;
  const out = new Array<unknown>(next.length);
  for (let i = 0; i < next.length; i++) {
    const item = next[i];
    let match = before[i];
    if (typeof item !== 'object' || item === null) {
      // Numbers of a stroke's points and the like: compared as they are.
      if (!Object.is(item, match)) same = false;
      out[i] = item;
      continue;
    }
    const id = idOf(item);
    if (id !== undefined && idOf(match) !== id) {
      byId ??= new Map(before.map((each) => [idOf(each), each]));
      match = byId.get(id);
    }
    const copy = share(item, match, checked);
    if (copy !== before[i]) same = false;
    out[i] = copy;
  }
  return same ? before : out;
}

function shareObject(
  next: Record<string, unknown>,
  previous: unknown,
  checked: Checked,
): Record<string, unknown> {
  const before =
    typeof previous === 'object' &&
    previous !== null &&
    !Array.isArray(previous) &&
    isPlain(previous)
      ? previous
      : undefined;
  const keys = Object.keys(next);
  let same = !!before && Object.keys(before).length === keys.length;
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    const had = before && Object.hasOwn(before, key);
    const copy = share(next[key], had ? before[key] : undefined, checked);
    if (!had || copy !== before[key]) same = false;
    out[key] = copy;
  }
  return same && before ? before : out;
}

/**
 * A deep copy of `next`, as `structuredClone` makes it, except that every
 * part equal to the same part of `previous` (an earlier copy), or to the
 * copy last made of that part, is that copy itself. All of `previous` when
 * nothing differs. Copies made with the same `checked` trust each other's
 * work: a part copied once is that copy again, unchecked (for copies made
 * one after another, with nothing changing the parts in between).
 */
export function share<T>(next: T, previous: unknown, checked?: Checked): T {
  if (typeof next !== 'object' || next === null) {
    return (Object.is(next, previous) ? previous : next) as T;
  }
  if (checked?.has(next)) return copies.get(next) as T;
  const copy = copyOf(next, copies.get(next) ?? previous, checked);
  copies.set(next, copy);
  checked?.add(next);
  return copy as T;
}

function copyOf(next: object, previous: unknown, checked: Checked): unknown {
  if (Array.isArray(next)) return shareArray(next, previous, checked);
  if (ArrayBuffer.isView(next)) {
    return ArrayBuffer.isView(previous) && sameBytes(next, previous)
      ? previous
      : structuredClone(next);
  }
  if (isPlain(next)) return shareObject(next, previous, checked);
  return structuredClone(next);
}
