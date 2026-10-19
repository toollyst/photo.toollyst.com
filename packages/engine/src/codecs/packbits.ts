/*
 * PackBits, the run-length coding TIFF and Photoshop files keep rows in:
 * a count byte, then that many bytes as they are (0–127: n + 1) or one
 * byte repeated (−1…−127: 1 − n times). Pure.
 */

/** `expected` bytes out of PackBits `input`. */
export function packBitsDecode(
  input: Uint8Array,
  expected: number,
): Uint8Array {
  const out = new Uint8Array(expected);
  let o = 0;
  let i = 0;
  while (i < input.length && o < expected) {
    const n = (input[i++] << 24) >> 24;
    if (n >= 0) {
      for (let k = 0; k <= n && o < expected; k++) out[o++] = input[i++];
    } else if (n !== -128) {
      const byte = input[i++];
      for (let k = 0; k < 1 - n && o < expected; k++) out[o++] = byte;
    }
  }
  return out;
}

/** `row` as PackBits: runs of 3 or more as repeats, the rest as they are. */
export function packBitsEncode(row: Uint8Array): Uint8Array {
  const out: number[] = [];
  let i = 0;
  while (i < row.length) {
    let run = 1;
    while (i + run < row.length && run < 128 && row[i + run] === row[i]) run++;
    if (run >= 3) {
      out.push(257 - run, row[i]);
      i += run;
      continue;
    }
    // As they are, up to the next run of three.
    const start = i;
    while (
      i < row.length &&
      i - start < 128 &&
      !(i + 2 < row.length && row[i] === row[i + 1] && row[i] === row[i + 2])
    ) {
      i++;
    }
    out.push(i - start - 1);
    for (let k = start; k < i; k++) out.push(row[k]);
  }
  return Uint8Array.from(out);
}
