import type { PathData, PathPoint, PathXY } from '../core/path/vector-path';
import { resourceBlocks } from './psd-channels';

/*
 * The path a picture is cut out by, as Photoshop keeps it beside the
 * pixels (Clipping Path) and layout programs read it: among its image
 * resources, in a JPEG's, a TIFF's or a Photoshop file's. Its places are
 * 0–1 of the picture, so it is the same at any size. Bytes only.
 */

export type ClippingPath = {
  name: string;
  /** In 0–1 of the picture. */
  path: PathData;
  /** Where its outlines overlap is out (even-odd), else in. */
  evenOdd: boolean;
};

/** A path's resources: the saved paths, and which of them cuts. */
const PATHS = 2000;
const LAST_PATH = 2997;
const CLIPS = 2999;

/** What a 26-byte record says. */
const CLOSED = 0;
const OPEN = 3;
/** A point whose handles go together, or not: of a closed outline; 3 more, of an open one. */
const LINKED = 1;
const FREE = 2;
const FILL = 6;
const START = 8;

const RECORD = 26;
/** One of them in 8.24 fixed point. */
const ONE = 1 << 24;

const same = (a: PathXY, b: PathXY) =>
  Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;

/** Whether a point's handles lie on one line through it. */
function isLinked({ in: back, out, ...at }: PathPoint) {
  if (!back || !out) return false;
  const [ax, ay] = [at.x - back.x, at.y - back.y];
  const [bx, by] = [out.x - at.x, out.y - at.y];
  const far = Math.hypot(ax, ay) * Math.hypot(bx, by);
  return far > 0 && (ax * bx + ay * by) / far > 0.9999;
}

function pathRecords({ path, evenOdd }: ClippingPath): Uint8Array {
  const outlines = path.filter(({ points }) => points.length);
  const count =
    2 + outlines.reduce((sum, { points }) => sum + 1 + points.length, 0);
  const view = new DataView(new ArrayBuffer(count * RECORD));
  let at = 0;
  const next = (kind: number) => {
    const from = at;
    view.setUint16(from, kind);
    at += RECORD;
    return from + 2;
  };
  next(FILL);
  next(START);
  outlines.forEach(({ closed, points }, index) => {
    const head = next(closed ? CLOSED : OPEN);
    view.setUint16(head, points.length);
    // How it goes with those before it: put together, or out where they meet.
    view.setInt16(head + 2, evenOdd ? 0 : 1);
    view.setUint16(head + 4, 1);
    view.setUint16(head + 8, index);
    for (const point of points) {
      const from = next((isLinked(point) ? LINKED : FREE) + (closed ? 0 : 3));
      [point.in ?? point, point, point.out ?? point].forEach(({ x, y }, i) => {
        view.setInt32(from + i * 8, Math.round(y * ONE));
        view.setInt32(from + i * 8 + 4, Math.round(x * ONE));
      });
    }
  });
  return new Uint8Array(view.buffer);
}

function readRecords(bytes: Uint8Array): Omit<ClippingPath, 'name'> | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const path: PathData = [];
  let evenOdd = false;
  for (let at = 0; at + RECORD <= bytes.length; at += RECORD) {
    const kind = view.getUint16(at);
    if (kind === CLOSED || kind === OPEN) {
      evenOdd ||= view.getInt16(at + 4) === 0;
      path.push({ closed: kind === CLOSED, points: [] });
      continue;
    }
    if (![LINKED, FREE, LINKED + 3, FREE + 3].includes(kind)) continue;
    const [back, place, out] = [0, 1, 2].map((i) => ({
      x: view.getInt32(at + 2 + i * 8 + 4) / ONE,
      y: view.getInt32(at + 2 + i * 8) / ONE,
    }));
    path.at(-1)?.points.push({
      ...place,
      ...(same(back, place) ? {} : { in: back }),
      ...(same(out, place) ? {} : { out }),
    });
  }
  const outlines = path.filter(({ points }) => points.length > 1);
  return outlines.length ? { path: outlines, evenOdd } : null;
}

const pascalOf = (name: string) => {
  const bytes = [...name]
    .map((c) => c.charCodeAt(0))
    .map((c) => (c < 256 ? c : 63))
    .slice(0, 255);
  return [bytes.length, ...bytes];
};

const evened = (bytes: number[]) => (bytes.length % 2 ? [...bytes, 0] : bytes);

const block = (id: number, name: number[], data: Uint8Array): Uint8Array => {
  const head = [
    ...[0x38, 0x42, 0x49, 0x4d, id >> 8, id & 255],
    ...evened(name),
    ...[24, 16, 8, 0].map((shift) => (data.length >>> shift) & 255),
  ];
  const out = new Uint8Array(head.length + data.length + (data.length % 2));
  out.set(head);
  out.set(data, head.length);
  return out;
};

const joined = (parts: readonly Uint8Array[]) => {
  const out = new Uint8Array(
    parts.reduce((sum, { length }) => sum + length, 0),
  );
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

/** Image resources with the path that cuts the picture out in place of the one they had; null: with none. */
export function clippedResources(
  resources: Uint8Array,
  clipping: ClippingPath | null,
): Uint8Array {
  const blocks = resourceBlocks(resources, [0, resources.length]);
  const kept = blocks.flatMap(({ id, from, data: [, to] }) =>
    (id >= PATHS && id <= LAST_PATH) || id === CLIPS
      ? []
      : [joined([resources.subarray(from, to), new Uint8Array(to % 2)])],
  );
  if (!clipping) return joined(kept);
  const name = pascalOf(clipping.name);
  return joined([
    ...kept,
    block(PATHS, name, pathRecords(clipping)),
    block(CLIPS, [0, 0], Uint8Array.from(evened(name))),
  ]);
}

const textAt = (bytes: Uint8Array, at: number) =>
  String.fromCharCode(...bytes.subarray(at + 1, at + 1 + bytes[at]));

/** The path that cuts a picture out, among its image resources (`within` them); null when none does. */
export function readClippingPath(
  bytes: Uint8Array,
  within: [number, number] = [0, bytes.length],
): ClippingPath | null {
  const blocks = resourceBlocks(bytes, within);
  const clips = blocks.find(({ id }) => id === CLIPS);
  if (!clips || clips.data[1] > bytes.length) return null;
  const name = textAt(bytes, clips.data[0]);
  const own = blocks.find(
    ({ id, from }) =>
      id >= PATHS && id <= LAST_PATH && textAt(bytes, from + 6) === name,
  );
  const read = own && readRecords(bytes.subarray(...own.data));
  return read ? { name, ...read } : null;
}

const SIGN = '8BPS';
const PHOTOSHOP = 'Photoshop 3.0\0';
const TIFF_RESOURCES = 34377;
/** As far as a JPEG says things before its picture. */
const JPEG_HEAD = 4_000_000;

const ascii = (bytes: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...bytes.subarray(at, at + length));

/** Where the segments of a JPEG's image resources are, and where what it says of itself ends. */
function jpegSegments(bytes: Uint8Array) {
  const own: [from: number, to: number][] = [];
  let end = 2;
  let at = 2;
  while (
    at + 4 <= bytes.length &&
    bytes[at] === 0xff &&
    bytes[at + 1] !== 0xda
  ) {
    const to = at + 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
    if (
      bytes[at + 1] === 0xed &&
      ascii(bytes, at + 4, PHOTOSHOP.length) === PHOTOSHOP
    ) {
      own.push([at, to]);
    }
    if (bytes[at + 1] >= 0xe0 && bytes[at + 1] <= 0xef) end = to;
    at = to;
  }
  return { own, end };
}

const jpegResources = (
  bytes: Uint8Array,
  segments: readonly [number, number][],
) =>
  joined(
    segments.map(([from, to]) =>
      bytes.subarray(from + 4 + PHOTOSHOP.length, to),
    ),
  );

/** A TIFF's image resources: what its first directory says they are. */
export async function tiffResources(file: Blob): Promise<Uint8Array | null> {
  const read = async (from: number, to: number) =>
    new DataView(await file.slice(from, to).arrayBuffer());
  const head = await read(0, 16);
  if (head.byteLength < 16) return null;
  const little = head.getUint8(0) === 0x49;
  const big = head.getUint16(2, little) === 43;
  const long = (view: DataView, at: number) =>
    big ? Number(view.getBigUint64(at, little)) : view.getUint32(at, little);
  const at = long(head, big ? 8 : 4);
  const counted = await read(at, at + 8);
  if (counted.byteLength < 8) return null;
  const count = big ? long(counted, 0) : counted.getUint16(0, little);
  const first = at + (big ? 8 : 2);
  const row = big ? 20 : 12;
  const rows = await read(first, first + count * row);
  for (let i = 0; i < count && (i + 1) * row <= rows.byteLength; i++) {
    if (rows.getUint16(i * row, little) !== TIFF_RESOURCES) continue;
    const length = long(rows, i * row + 4);
    const from = long(rows, i * row + (big ? 12 : 8));
    return new Uint8Array((await read(from, from + length)).buffer);
  }
  return null;
}

/** The path that cuts a JPEG, a TIFF or a Photoshop file out; null when it has none. Only what says it is read, not the picture. */
export async function clippingPathOf(file: Blob): Promise<ClippingPath | null> {
  const start = new Uint8Array(await file.slice(0, 34).arrayBuffer());
  try {
    if (start[0] === 0xff && start[1] === 0xd8) {
      const head = new Uint8Array(await file.slice(0, JPEG_HEAD).arrayBuffer());
      return readClippingPath(jpegResources(head, jpegSegments(head).own));
    }
    const sign = ascii(start, 0, 4);
    if (
      sign === 'II*\0' ||
      sign === 'MM\0*' ||
      sign === 'II+\0' ||
      sign === 'MM\0+'
    ) {
      const resources = await tiffResources(file);
      return resources && readClippingPath(resources);
    }
    if (sign === SIGN) {
      const view = new DataView(start.buffer);
      const resources = 26 + 4 + view.getUint32(26);
      const sized = new DataView(
        await file.slice(resources, resources + 4).arrayBuffer(),
      );
      const from = resources + 4;
      const bytes = new Uint8Array(
        await file.slice(from, from + sized.getUint32(0)).arrayBuffer(),
      );
      return readClippingPath(bytes);
    }
  } catch {
    // Cut short or damaged: it has none that reads.
  }
  return null;
}

/** A Photoshop file with more image resources after its own. */
async function intoPsd(file: Blob, more: Uint8Array): Promise<Blob> {
  const head = new DataView(await file.slice(0, 30).arrayBuffer());
  const at = 30 + head.getUint32(26);
  const sized = new DataView(await file.slice(at, at + 4).arrayBuffer());
  const length = sized.getUint32(0);
  const size = new DataView(new ArrayBuffer(4));
  size.setUint32(0, length + more.length);
  const end = at + 4 + length;
  return new Blob(
    [
      file.slice(0, at),
      size,
      file.slice(at + 4, end),
      more as BlobPart,
      file.slice(end),
    ],
    { type: file.type },
  );
}

/** A JPEG with other image resources, in segments where its own were. */
async function intoJpeg(
  file: Blob,
  clipping: ClippingPath | null,
): Promise<Blob> {
  const bytes = new Uint8Array(await file.slice(0, JPEG_HEAD).arrayBuffer());
  const { own, end } = jpegSegments(bytes);
  const resources = clippedResources(jpegResources(bytes, own), clipping);
  const room = 65_533 - PHOTOSHOP.length;
  const segments: Uint8Array[] = [];
  for (let from = 0; from < resources.length; from += room) {
    const part = resources.subarray(from, from + room);
    const length = 2 + PHOTOSHOP.length + part.length;
    segments.push(
      Uint8Array.from([0xff, 0xed, length >> 8, length & 255]),
      Uint8Array.from(PHOTOSHOP, (c) => c.charCodeAt(0)),
      part,
    );
  }
  const kept: Uint8Array[] = [];
  let at = 0;
  for (const [from, to] of own.filter(([from]) => from < end)) {
    kept.push(bytes.subarray(at, from));
    at = to;
  }
  return new Blob(
    [
      ...(kept as BlobPart[]),
      file.slice(at, end),
      ...(segments as BlobPart[]),
      file.slice(end),
    ],
    { type: file.type },
  );
}

/**
 * A JPEG or a Photoshop file with the path that cuts it out, in place of
 * one it has; null: with none. Itself for another file, or when it is so.
 */
export async function withClippingPath(
  file: Blob,
  clipping: ClippingPath | null,
): Promise<Blob> {
  const start = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (start[0] === 0xff && start[1] === 0xd8) {
    return clipping || (await clippingPathOf(file))
      ? intoJpeg(file, clipping)
      : file;
  }
  return ascii(start, 0, 4) === SIGN && clipping
    ? intoPsd(file, clippedResources(new Uint8Array(), clipping))
    : file;
}
