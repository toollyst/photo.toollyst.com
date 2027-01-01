/*
 * What a camera writes in a photo's file, made in code: an EXIF block with
 * its maker's own notes in it, each as that maker's cameras write them.
 */

type Value =
  | { short: number[] }
  | { signed: number[] }
  | { long: number[] }
  | { rational: [number, number][] }
  | { signedRational: [number, number][] }
  | { text: string }
  | { bytes: Uint8Array | ((at: number) => Uint8Array) };
export type Entries = [tag: number, value: Value][];

export const ascii = (text: string) =>
  Uint8Array.from(text, (letter) => letter.charCodeAt(0));

/** A directory and what it points at, to stand at `at`; places are counted from `from`. */
export function directory(
  entries: Entries,
  at: number,
  little = true,
  from = 0,
): Uint8Array {
  const parts: number[] = [];
  const head = new DataView(new ArrayBuffer(2 + entries.length * 12 + 4));
  head.setUint16(0, entries.length, little);
  const data = at + head.byteLength;
  const written = (value: Value, there: number) => {
    if ('text' in value) return { type: 2, bytes: ascii(`${value.text}\0`) };
    if ('bytes' in value) {
      const { bytes } = value;
      return {
        type: 7,
        bytes: typeof bytes === 'function' ? bytes(there) : bytes,
      };
    }
    const list =
      'short' in value
        ? value.short
        : 'signed' in value
          ? value.signed
          : 'long' in value
            ? value.long
            : 'rational' in value
              ? value.rational.flat()
              : value.signedRational.flat();
    const size = 'short' in value || 'signed' in value ? 2 : 4;
    const view = new DataView(new ArrayBuffer(list.length * size));
    list.forEach((n, i) => {
      if (size === 2) view.setUint16(i * 2, n & 0xffff, little);
      else view.setUint32(i * 4, n, little);
    });
    const type =
      'short' in value
        ? 3
        : 'signed' in value
          ? 8
          : 'long' in value
            ? 4
            : 'rational' in value
              ? 5
              : 10;
    return { type, bytes: new Uint8Array(view.buffer) };
  };
  const SIZE: Record<number, number> = {
    2: 1,
    3: 2,
    4: 4,
    5: 8,
    7: 1,
    8: 2,
    10: 8,
  };
  entries.forEach(([tag, value], i) => {
    const entry = 2 + i * 12;
    const there = data + parts.length;
    const { type, bytes } = written(value, there);
    head.setUint16(entry, tag, little);
    head.setUint16(entry + 2, type, little);
    head.setUint32(entry + 4, bytes.length / SIZE[type], little);
    if (bytes.length <= 4) {
      bytes.forEach((byte, n) => {
        head.setUint8(entry + 8 + n, byte);
      });
      return;
    }
    head.setUint32(entry + 8, there - from, little);
    parts.push(...bytes, ...(bytes.length % 2 ? [0] : []));
  });
  return Uint8Array.from([...new Uint8Array(head.buffer), ...parts]);
}

export const tiffHead = (little: boolean, first = 8) =>
  little
    ? [0x49, 0x49, 42, 0, first, 0, 0, 0]
    : [0x4d, 0x4d, 0, 42, 0, 0, 0, first];

export type Shot = {
  make: string;
  model?: string;
  orientation?: number;
  size?: [number, number];
  notes?: (at: number) => Uint8Array;
  exif?: Entries;
  main?: Entries;
  little?: boolean;
};

/** A photo's EXIF block as its camera writes it. */
export function shot({
  make,
  model = '',
  orientation = 1,
  size = [6000, 4000],
  notes,
  exif = [],
  main = [],
  little = true,
}: Shot): Uint8Array {
  const inside = (at: number) =>
    directory(
      [
        ...(notes ? [[0x927c, { bytes: notes }] as Entries[number]] : []),
        [0xa002, { long: [size[0]] }],
        [0xa003, { long: [size[1]] }],
        ...exif,
      ],
      at,
      little,
    );
  const first = (pointer: number) =>
    directory(
      [
        [0x010f, { text: make }],
        [0x0110, { text: model }],
        [0x0112, { short: [orientation] }],
        [0x8769, { long: [pointer] }],
        ...main,
      ],
      8,
      little,
    );
  const at = 8 + first(0).length;
  return Uint8Array.from([...tiffHead(little), ...first(at), ...inside(at)]);
}

/** As a JPEG has it. */
export function jpeg(block: Uint8Array): Uint8Array {
  const length = block.length + 8;
  return Uint8Array.from([
    0xff,
    0xd8,
    0xff,
    0xe1,
    length >> 8,
    length & 0xff,
    ...ascii('Exif\0\0'),
    ...block,
    0xff,
    0xd9,
  ]);
}

/** Notes that are counted from their own start: a name, then the directory. */
export const own =
  (name: string, entries: Entries, skip = name.length) =>
  () =>
    Uint8Array.from([
      ...ascii(name),
      ...Array(skip - name.length).fill(0),
      ...directory(entries, skip),
    ]);
