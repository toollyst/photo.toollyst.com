/*
 * Lossless JPEG (ITU T.81, process 14): each sample is what its neighbours
 * foretell and a difference, Huffman packed. Scanners of medicine write
 * it, at up to 16 bits. Pure.
 */

export type LosslessJpeg = {
  width: number;
  height: number;
  /** Samples a pixel, side by side. */
  channels: number;
  /** Bits a sample. */
  bits: number;
  data: Uint16Array;
};

type Table = { lookup: Int32Array; most: number };

/** A Huffman table as its codes' lengths and values: read bit by bit up to `most`. */
function tableOf(counts: Uint8Array, values: Uint8Array): Table {
  // By length and code: the value, or -1.
  const lookup = new Int32Array(17 << 16).fill(-1);
  let code = 0;
  let k = 0;
  let most = 0;
  for (let length = 1; length <= 16; length++) {
    for (let i = 0; i < counts[length - 1]; i++) {
      lookup[(length << 16) | code] = values[k++];
      code++;
      most = length;
    }
    code <<= 1;
  }
  return { lookup, most };
}

/** Whether a JPEG is a lossless one: its frame says so. */
export function isLosslessJpeg(bytes: Uint8Array): boolean {
  for (let at = 2; at + 4 < bytes.length; ) {
    if (bytes[at] !== 0xff) return false;
    const marker = bytes[at + 1];
    if (marker === 0xff) {
      at++;
      continue;
    }
    if (marker === 0xc3) return true;
    if (marker === 0xda || (marker >= 0xc0 && marker <= 0xc2)) return false;
    at += 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
  }
  return false;
}

const BROKEN = 'This lossless JPEG is broken.';

export function decodeLosslessJpeg(bytes: Uint8Array): LosslessJpeg {
  const word = (at: number) => (bytes[at] << 8) | bytes[at + 1];
  const tables: Table[] = [];
  let [width, height, bits, every] = [0, 0, 0, 0];
  let ids: number[] = [];
  let at = 2;
  for (;;) {
    while (bytes[at] === 0xff && bytes[at + 1] === 0xff) at++;
    if (at + 4 > bytes.length || bytes[at] !== 0xff) throw new Error(BROKEN);
    const marker = bytes[at + 1];
    const length = word(at + 2);
    const body = at + 4;
    at += 2 + length;
    if (marker === 0xc4) {
      for (let i = body; i < at; ) {
        const counts = bytes.subarray(i + 1, i + 17);
        const total = counts.reduce((sum, each) => sum + each, 0);
        tables[bytes[i] & 15] = tableOf(
          counts,
          bytes.subarray(i + 17, i + 17 + total),
        );
        i += 17 + total;
      }
    } else if (marker === 0xc3) {
      bits = bytes[body];
      height = word(body + 1);
      width = word(body + 3);
      ids = Array.from(
        { length: bytes[body + 5] },
        (_, i) => bytes[body + 6 + i * 3],
      );
      if (ids.some((_, i) => bytes[body + 7 + i * 3] !== 0x11)) {
        throw new Error(
          'This lossless JPEG has smaller planes: not read here.',
        );
      }
    } else if (marker === 0xdd) {
      every = word(body);
    } else if (marker === 0xda) {
      if (!width || !height || bytes[body] !== ids.length) {
        throw new Error(BROKEN);
      }
      const scan = ids.map((_, i) => tables[bytes[body + 2 + i * 2] >> 4]);
      if (scan.some((table) => !table)) throw new Error(BROKEN);
      const after = body + 1 + ids.length * 2;
      return {
        width,
        height,
        channels: ids.length,
        bits,
        data: samples(bytes, at, {
          width,
          height,
          bits,
          every,
          scan,
          predictor: bytes[after],
          shift: bytes[after + 2] & 15,
        }),
      };
    }
  }
}

function samples(
  bytes: Uint8Array,
  start: number,
  {
    width,
    height,
    bits,
    every,
    scan,
    predictor,
    shift,
  }: {
    width: number;
    height: number;
    bits: number;
    every: number;
    scan: Table[];
    predictor: number;
    shift: number;
  },
): Uint16Array {
  const channels = scan.length;
  const data = new Uint16Array(width * height * channels);
  const line = width * channels;
  const start0 = 1 << (bits - shift - 1);
  let at = start;
  let held = 0;
  let left = 0;
  const bit = () => {
    if (!left) {
      let next = bytes[at];
      if (next === undefined) throw new Error(BROKEN);
      if (next === 0xff) {
        if (bytes[at + 1] === 0) at += 2;
        // A marker: what is after the last bits is as good as nought.
        else next = 0;
      } else at++;
      held = next;
      left = 8;
    }
    left--;
    return (held >> left) & 1;
  };
  const difference = ({ lookup, most }: Table) => {
    let code = 0;
    let size = -1;
    for (let length = 1; length <= most; length++) {
      code = (code << 1) | bit();
      size = lookup[(length << 16) | code];
      if (size >= 0) break;
    }
    if (size < 0) throw new Error(BROKEN);
    if (!size) return 0;
    if (size === 16) return 32768;
    let value = 0;
    for (let i = 0; i < size; i++) value = (value << 1) | bit();
    return value < 1 << (size - 1) ? value - (1 << size) + 1 : value;
  };
  let until = every || Number.POSITIVE_INFINITY;
  /** The row a restart began on: it is foretold as the first is. */
  let first = 0;
  let isFresh = true;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!until) {
        // To the restart marker, and past it.
        left = 0;
        while (
          at + 1 < bytes.length &&
          !(
            bytes[at] === 0xff &&
            bytes[at + 1] >= 0xd0 &&
            bytes[at + 1] <= 0xd7
          )
        ) {
          at++;
        }
        at += 2;
        until = every;
        first = y;
        isFresh = true;
      }
      until--;
      const here = y * line + x * channels;
      for (let c = 0; c < channels; c++) {
        const to = here + c;
        const a = x ? data[to - channels] : 0;
        const b = y > first ? data[to - line] : 0;
        const d = x && y > first ? data[to - line - channels] : 0;
        let guess: number;
        if (isFresh) guess = start0;
        else if (y === first) guess = a;
        else if (!x) guess = b;
        else if (predictor === 1) guess = a;
        else if (predictor === 2) guess = b;
        else if (predictor === 3) guess = d;
        else if (predictor === 4) guess = a + b - d;
        else if (predictor === 5) guess = a + ((b - d) >> 1);
        else if (predictor === 6) guess = b + ((a - d) >> 1);
        else guess = (a + b) >> 1;
        data[to] = (guess + difference(scan[c])) & 0xffff;
      }
      isFresh = false;
    }
  }
  if (shift) for (let i = 0; i < data.length; i++) data[i] <<= shift;
  return data;
}
