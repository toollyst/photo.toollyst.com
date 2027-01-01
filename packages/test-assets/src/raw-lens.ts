import { ascii, directory, type Entries, tiffHead } from './camera-notes';

/*
 * RAW files that tell of the lens that took them, made in code: no more
 * than their directories, with no sensor's numbers in them.
 */

const big = (bytes: number, set: (view: DataView) => void) => {
  const view = new DataView(new ArrayBuffer(bytes));
  set(view);
  return new Uint8Array(view.buffer);
};

/** A TIFF-built RAW whose full picture's directory is `inside` its first, there from `at`. */
function rawTiff(main: Entries, inside: Entries, at?: number): Uint8Array {
  const first = (pointer: number) =>
    directory([...main, [0x014a, { long: [pointer] }]], 8);
  const there = at ?? 8 + first(0).length;
  const second = directory(inside, there);
  const file = new Uint8Array(there + second.length);
  file.set(tiffHead(true));
  file.set(first(there), 8);
  file.set(second, there);
  return file;
}

/** A Sony's tables of a lens: how many knots, then the numbers. */
export type SonyTables = {
  bend?: number[];
  /** The red's knots, then the blue's. */
  color?: number[];
  /** Whether its vignetting correction was on. */
  evened?: boolean;
  size?: [number, number];
};

export const arwWithLens = ({
  bend = [],
  color = [],
  evened = false,
  size = [6000, 4000],
}: SonyTables) =>
  rawTiff(
    [
      [0x010f, { text: 'SONY' }],
      [0x0110, { text: 'ILCE-7M3' }],
    ],
    [
      [0x7031, { signed: [evened ? 257 : 256] }],
      [0x7035, { signed: [color.length, ...color] }],
      [0x7037, { signed: [bend.length, ...bend] }],
      [0xc620, { long: size }],
    ],
  );

/** One thing a DNG asks for: which, how many planes its numbers are of (none when it has no planes), and they. */
export type Opcode = { id: number; planes?: number; values: number[] };

const opcodes = (list: readonly Opcode[]) => {
  const sizes = list.map(
    ({ planes, values }) => (planes ? 4 : 0) + values.length * 8,
  );
  return big(4 + sizes.reduce((sum, size) => sum + 16 + size, 0), (view) => {
    view.setUint32(0, list.length);
    let at = 4;
    list.forEach(({ id, planes, values }, i) => {
      view.setUint32(at, id);
      view.setUint32(at + 4, 0x01030000);
      view.setUint32(at + 12, sizes[i]);
      at += 16;
      if (planes) {
        view.setUint32(at, planes);
        at += 4;
      }
      for (const value of values) {
        view.setFloat64(at, value);
        at += 8;
      }
    });
  });
};

/** A DNG that asks for `after` of its picture (its OpcodeList3), its sensor's directory from `at`. */
export const dngWithLens = (
  after: readonly Opcode[],
  { size = [6000, 4000], at }: { size?: [number, number]; at?: number } = {},
) =>
  rawTiff(
    [
      [0x010f, { text: 'Maker' }],
      [0x0110, { text: 'Pocket' }],
      [0xc612, { bytes: Uint8Array.of(1, 4, 0, 0) }],
    ],
    [
      [0x00fe, { long: [0] }],
      [0x0100, { long: [size[0]] }],
      [0x0101, { long: [size[1]] }],
      [0xc74e, { bytes: opcodes(after) }],
    ],
    at,
  );

/** A Fujifilm's tables of a lens: radii 0–1, then hundredths. */
export type FujifilmTables = {
  radii: number[];
  bend: number[];
  light: number[];
  size?: [number, number];
};

export function rafWithLens({
  radii,
  bend,
  light,
  size = [4896, 3264],
}: FujifilmTables): Uint8Array {
  const table = (values: number[]) => ({
    rational: [0, ...radii, ...values].map(
      (n) => [Math.round(n * 1000), 1000] as [number, number],
    ),
  });
  const inner = (at: number) =>
    directory(
      [
        [0xf00b, { signedRational: table(bend).rational }],
        [0xf010, { signedRational: table(light).rational }],
      ],
      at,
    );
  const outer = (at: number) => directory([[0xf000, { long: [at] }]], 8);
  const inside = 8 + outer(0).length;
  const sensor = Uint8Array.from([
    ...tiffHead(true),
    ...outer(inside),
    ...inner(inside),
  ]);
  const own = big(12, (view) => {
    view.setUint32(0, 1);
    view.setUint16(4, 0x0111);
    view.setUint16(6, 4);
    view.setUint16(8, size[1]);
    view.setUint16(10, size[0]);
  });
  const head = big(160, (view) => {
    ascii('FUJIFILMCCD-RAW ').forEach((byte, i) => {
      view.setUint8(i, byte);
    });
    view.setUint32(92, 160);
    view.setUint32(100, 160 + own.length);
  });
  return Uint8Array.from([...head, ...own, ...sensor]);
}
