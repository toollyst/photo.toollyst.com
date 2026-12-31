import { describe, expect, it } from 'vitest';

import { encodeGif, type GifFrame, medianCut } from '../../src/codecs/gif';

/** Reads a GIF as this test needs: its size, palette, loop and each frame's indices and delay. */
function decodeGif(bytes: Uint8Array) {
  let at = 0;
  const byte = () => bytes[at++];
  const word = () => byte() | (byte() << 8);
  const text = (n: number) => {
    at += n;
    return String.fromCharCode(...bytes.subarray(at - n, at));
  };
  expect(text(6)).toBe('GIF89a');
  const width = word();
  const height = word();
  const flags = byte();
  at += 2;
  const size = 1 << ((flags & 7) + 1);
  const palette: number[][] = [];
  for (let i = 0; i < size; i++) palette.push([byte(), byte(), byte()]);
  const frames: {
    indices: number[];
    delay: number;
    clear: number | null;
    box: number[];
  }[] = [];
  let loop: number | null = null;
  let delay = 0;
  let clear: number | null = null;
  const blocks = () => {
    const out: number[] = [];
    for (let n = byte(); n; n = byte()) {
      out.push(...bytes.subarray(at, at + n));
      at += n;
    }
    return out;
  };
  for (;;) {
    const kind = byte();
    if (kind === 0x3b) break;
    if (kind === 0x21) {
      const label = byte();
      if (label === 0xf9) {
        byte();
        const packed = byte();
        delay = word() * 10;
        const index = byte();
        clear = packed & 1 ? index : null;
        byte();
      } else if (label === 0xff) {
        byte();
        const name = text(11);
        const data = blocks();
        if (name === 'NETSCAPE2.0') loop = data[1] | (data[2] << 8);
      } else blocks();
      continue;
    }
    expect(kind).toBe(0x2c);
    const box = [word(), word(), word(), word()];
    byte();
    const minimum = byte();
    const data = blocks();
    frames.push({ indices: unLzw(data, minimum), delay, clear, box });
  }
  return { width, height, palette, loop, frames };
}

function unLzw(data: number[], minimum: number): number[] {
  const clearCode = 1 << minimum;
  const end = clearCode + 1;
  let size = minimum + 1;
  let table: number[][] = [];
  const reset = () => {
    table = [];
    for (let i = 0; i < clearCode; i++) table.push([i]);
    table.push([], []);
    size = minimum + 1;
  };
  reset();
  const out: number[] = [];
  let bit = 0;
  const read = () => {
    let code = 0;
    for (let i = 0; i < size; i++, bit++) {
      code |= ((data[bit >> 3] >> (bit & 7)) & 1) << i;
    }
    return code;
  };
  let previous: number[] | null = null;
  for (;;) {
    const code = read();
    if (code === clearCode) {
      reset();
      previous = null;
      continue;
    }
    if (code === end) break;
    let entry: number[];
    if (code < table.length) entry = table[code];
    else if (previous) entry = [...previous, previous[0]];
    else throw new Error('bad code');
    out.push(...entry);
    if (previous) {
      table.push([...previous, entry[0]]);
      if (table.length === 1 << size && size < 12) size++;
    }
    previous = entry;
  }
  return out;
}

function frame(
  width: number,
  height: number,
  color: (x: number, y: number) => number[],
  delay = 100,
): GifFrame {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set(color(x, y), (y * width + x) * 4);
  }
  return { data, width, height, delay };
}

describe('GIF', () => {
  it('picks colors that stand for the picture', () => {
    const colors = Uint8Array.from([
      ...Array(50).fill([250, 0, 0]).flat(),
      ...Array(50).fill([0, 0, 250]).flat(),
    ]);
    const palette = medianCut(colors, 2);
    expect(palette).toHaveLength(2);
    expect(palette).toContainEqual([250, 0, 0]);
    expect(palette).toContainEqual([0, 0, 250]);
    expect(medianCut(colors, 16)).toHaveLength(2);
  });

  it('writes frames that read back as the colors drawn, with delays and a loop', () => {
    const red = frame(5, 3, () => [255, 0, 0, 255], 250);
    const split = frame(5, 3, (x) =>
      x < 2 ? [0, 0, 255, 255] : [0, 255, 0, 255],
    );
    const gif = decodeGif(encodeGif([red, split], { loop: 0, dither: false }));
    expect([gif.width, gif.height, gif.loop]).toEqual([5, 3, 0]);
    expect(gif.frames.map((f) => f.delay)).toEqual([250, 100]);
    const colorAt = (f: number, p: number) =>
      gif.palette[gif.frames[f].indices[p]];
    expect(gif.frames[0].indices).toHaveLength(15);
    expect(colorAt(0, 7)).toEqual([255, 0, 0]);
    expect(colorAt(1, 0)).toEqual([0, 0, 255]);
    expect(colorAt(1, 4)).toEqual([0, 255, 0]);
    expect(gif.frames[0].clear).toBeNull();
  });

  it('writes of a frame only what is other than before, and shows the same one on', () => {
    const dot = (at: number) =>
      frame(40, 20, (x, y) =>
        x >= at && x < at + 3 && y > 4 && y < 8
          ? [255, 0, 0, 255]
          : [x * 6, 100, y * 9, 255],
      );
    const drawn = [dot(5), dot(8), dot(8), dot(20)];
    const gif = decodeGif(encodeGif(drawn, { loop: 0, dither: false }));
    expect(gif.frames.map(({ delay }) => delay)).toEqual([100, 200, 100]);
    expect(gif.frames.map(({ box }) => box)).toEqual([
      [0, 0, 40, 20],
      [5, 5, 6, 3],
      [8, 5, 15, 3],
    ]);
    // Laid over each other, as they are shown, they are what was drawn.
    const shown: number[][] = [];
    gif.frames.forEach(({ indices, clear, box: [x, y, wide] }, f) => {
      indices.forEach((index, i) => {
        if (index === clear) return;
        const row = y + Math.floor(i / wide);
        shown[row * 40 + x + (i % wide)] = gif.palette[index];
      });
      const { data } = drawn[[0, 1, 3][f]];
      const off = shown.reduce(
        (all, [r, g, b], p) =>
          all +
          Math.abs(r - data[p * 4]) +
          Math.abs(g - data[p * 4 + 1]) +
          Math.abs(b - data[p * 4 + 2]),
        0,
      );
      expect(off / (40 * 20 * 3)).toBeLessThan(6);
      // The dot is where it is now, and nowhere it was.
      const reds = shown.filter(([r, g]) => r > 200 && g < 60).length;
      expect(reds).toBe(9);
    });
  });

  it('writes frames whole where one is see-through', () => {
    const half = (from: number) =>
      frame(4, 2, (x) => (x < from ? [0, 0, 0, 0] : [255, 255, 255, 255]));
    const gif = decodeGif(
      encodeGif([half(1), half(3)], { loop: 0, dither: false }),
    );
    expect(gif.frames.map(({ box }) => box)).toEqual([
      [0, 0, 4, 2],
      [0, 0, 4, 2],
    ]);
    const [, { indices, clear }] = gif.frames;
    expect(indices.slice(0, 4).map((index) => index === clear)).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });

  it('keeps see-through pixels see-through', () => {
    const half = frame(4, 1, (x) =>
      x < 2 ? [0, 0, 0, 0] : [255, 255, 255, 255],
    );
    const gif = decodeGif(encodeGif([half], { loop: 0, dither: false }));
    const [only] = gif.frames;
    expect(only.clear).not.toBeNull();
    expect(only.indices.slice(0, 2)).toEqual([only.clear, only.clear]);
    expect(gif.palette[only.indices[3]]).toEqual([255, 255, 255]);
  });

  it('keeps to the colors asked for, see-through counted as one', () => {
    const ramp = frame(64, 2, (x, y) =>
      y ? [x * 4, 255 - x * 4, 128, 255] : [0, 0, 0, 0],
    );
    const gif = decodeGif(
      encodeGif([ramp], { loop: 0, dither: false, colors: 8 }),
    );
    const used = new Set(gif.frames[0].indices);
    expect(used.size).toBeLessThanOrEqual(8);
    expect(used.has(gif.frames[0].clear as number)).toBe(true);
  });

  it('compresses long pictures past the table’s 4096 codes and reads back', () => {
    const noisy = frame(200, 120, (x, y) => [
      (x * 37 + y * 11) & 255,
      (x * 5 + y * 91) & 255,
      (x ^ y) & 255,
      255,
    ]);
    const bytes = encodeGif([noisy], { loop: 0, dither: true });
    const gif = decodeGif(bytes);
    expect(gif.frames[0].indices).toHaveLength(200 * 120);
    // Dithered, every pixel still lands near its color.
    let off = 0;
    for (let p = 0; p < 200 * 120; p++) {
      const [r] = gif.palette[gif.frames[0].indices[p]];
      off += Math.abs(r - noisy.data[p * 4]);
    }
    expect(off / (200 * 120)).toBeLessThan(40);
  });
});
