/*
 * HEIF files (HEIC, AVIF) put together here by the spec (ISO/IEC
 * 14496-12 and 23008-12) for tests: the boxes that say what the main
 * picture is (its codec's configuration with its bits, `pixi`, an nclx or
 * ICC `colr`, `irot`, `imir`), and no coded picture, which tests' stand-in
 * decoders give. Bytes in code, never files kept.
 */

export type HeifTestFile = {
  codec: 'hevc' | 'av1';
  /** Bits a sample, in the codec's configuration. */
  bits: number;
  /** Also a `pixi` box saying these bits (it wins). */
  pixi?: number;
  width?: number;
  height?: number;
  /** An nclx `colr`: H.273's code points. */
  cicp?: [primaries: number, transfer: number, matrix: number];
  /** An ICC `colr` (`prof`). */
  icc?: Uint8Array;
  /** `irot` (quarters) and `imir` (axis) boxes, in this order. */
  transforms?: ({ turn: number } | { mirror: 0 | 1 })[];
  /** The main picture is a grid; the codec's configuration is its tile's. */
  grid?: boolean;
  /** What stands for the coded picture; four zeros when not given. */
  coded?: Uint8Array;
};

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

const u16 = (v: number) => [(v >> 8) & 255, v & 255];
const u32 = (v: number) => [
  (v >>> 24) & 255,
  (v >> 16) & 255,
  (v >> 8) & 255,
  v & 255,
];

const box = (type: string, ...parts: ArrayLike<number>[]): number[] => {
  const body = parts.flatMap((part) => Array.from(part));
  return [...u32(body.length + 8), ...ascii(type), ...body];
};

/** A full box: version and flags first. */
const fullBox = (
  type: string,
  version: number,
  flags: number,
  ...parts: ArrayLike<number>[]
) =>
  box(
    type,
    [version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255],
    ...parts,
  );

/** HEVCDecoderConfigurationRecord up to its bit depths, no parameter sets. */
function hvcC(bits: number): number[] {
  const record = new Array(23).fill(0);
  record[0] = 1;
  record[1] = bits > 8 ? 2 : 1; // Main 10, else Main.
  record[16] = 0xfc | 1; // 4:2:0
  record[17] = 0xf8 | (bits - 8);
  record[18] = 0xf8 | (bits - 8);
  return box('hvcC', record);
}

/** AV1CodecConfigurationRecord: marker, version, profile, depth flags. */
function av1C(bits: number): number[] {
  const high = bits > 8 ? 0x40 : 0;
  const twelve = bits === 12 ? 0x20 : 0;
  return box('av1C', [0x81, bits === 12 ? 0x40 : 0, high | twelve | 0x0c, 0]);
}

/** The file's bytes. */
export function heifTestFile(spec: HeifTestFile): Uint8Array {
  const { codec, bits, width = 4, height = 2 } = spec;
  const brand = codec === 'hevc' ? 'heic' : 'avif';
  const ftyp = box('ftyp', ascii(brand), u32(0), ascii('mif1'), ascii(brand));
  const config = codec === 'hevc' ? hvcC(bits) : av1C(bits);
  const ispe = fullBox('ispe', 0, 0, u32(width), u32(height));

  // Properties, 1-based: what the main picture (item 1) has, then the tile's.
  const properties: number[][] = [ispe];
  const own: number[] = [1];
  const add = (property: number[], to: number[]) => {
    properties.push(property);
    to.push(properties.length);
  };
  const tile: number[] = [];
  if (spec.grid) {
    add(config, tile);
  } else {
    add(config, own);
  }
  if (spec.pixi)
    add(fullBox('pixi', 0, 0, [3, spec.pixi, spec.pixi, spec.pixi]), own);
  if (spec.cicp) {
    const [primaries, transfer, matrix] = spec.cicp;
    add(
      box(
        'colr',
        ascii('nclx'),
        u16(primaries),
        u16(transfer),
        u16(matrix),
        [0x80],
      ),
      own,
    );
  }
  if (spec.icc) add(box('colr', ascii('prof'), spec.icc), own);
  for (const transform of spec.transforms ?? []) {
    add(
      'turn' in transform
        ? box('irot', [transform.turn & 3])
        : box('imir', [transform.mirror]),
      own,
    );
  }
  const entries = [
    [1, own],
    ...(spec.grid ? [[2, tile] as const] : []),
  ] as const;
  const ipma = fullBox(
    'ipma',
    0,
    0,
    u32(entries.length),
    entries.flatMap(([item, list]) => [
      ...u16(item),
      list.length,
      ...list.map((index) => index & 0x7f),
    ]),
  );
  const item = codec === 'hevc' ? 'hvc1' : 'av01';
  const infe = (id: number, type: string) =>
    fullBox('infe', 2, 0, u16(id), u16(0), ascii(type), [0]);
  const items = spec.grid ? [infe(1, 'grid'), infe(2, item)] : [infe(1, item)];
  // An empty coded picture: the stand-in decoders give the samples.
  const coded = spec.coded ?? [0, 0, 0, 0];
  const metaWith = (at: number) =>
    fullBox(
      'meta',
      0,
      0,
      fullBox('hdlr', 0, 0, u32(0), ascii('pict'), u32(0), u32(0), u32(0), [0]),
      fullBox('pitm', 0, 0, u16(1)),
      // Where the main picture is: one stretch of the file.
      fullBox(
        'iloc',
        0,
        0,
        [0x44, 0],
        u16(1),
        [...u16(1), ...u16(0), ...u16(1)],
        [...u32(at), ...u32(coded.length)],
      ),
      fullBox('iinf', 0, 0, u16(items.length), ...items),
      box('iprp', box('ipco', ...properties), ipma),
    );
  const meta = metaWith(ftyp.length + metaWith(0).length + 8);
  const mdat = box('mdat', coded);
  return Uint8Array.from([...ftyp, ...meta, ...mdat]);
}
