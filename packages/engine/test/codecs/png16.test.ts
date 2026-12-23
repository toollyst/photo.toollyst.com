import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { pngChunks } from '../../src/codecs/apng';
import { encodePng16 } from '../../testing/deep-files';

/** A 16-bit PNG read back by the book: any of the five filters, RGB or RGBA. */
function readPng16(bytes: Uint8Array) {
  const chunks = pngChunks(bytes);
  const header = chunks[0];
  expect(header.type).toBe('IHDR');
  const view = new DataView(header.data.buffer, header.data.byteOffset);
  const width = view.getUint32(0);
  const height = view.getUint32(4);
  const [depth, type] = [header.data[8], header.data[9]];
  const channels = type === 6 ? 4 : type === 2 ? 3 : 0;
  const idat = chunks.filter((chunk) => chunk.type === 'IDAT');
  const joined = new Uint8Array(idat.reduce((n, c) => n + c.data.length, 0));
  let at = 0;
  for (const chunk of idat) {
    joined.set(chunk.data, at);
    at += chunk.data.length;
  }
  const raw = inflateSync(joined);
  const step = channels * 2;
  const rowBytes = width * step;
  const rows = new Uint8Array(rowBytes * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (rowBytes + 1)];
    for (let i = 0; i < rowBytes; i++) {
      const x = raw[y * (rowBytes + 1) + 1 + i];
      const a = i >= step ? rows[y * rowBytes + i - step] : 0;
      const b = y ? rows[(y - 1) * rowBytes + i] : 0;
      const c = y && i >= step ? rows[(y - 1) * rowBytes + i - step] : 0;
      const p = a + b - c;
      const paeth =
        Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c)
          ? a
          : Math.abs(p - b) <= Math.abs(p - c)
            ? b
            : c;
      const predicted = [0, a, b, (a + b) >> 1, paeth][filter];
      rows[y * rowBytes + i] = (x + predicted) & 255;
    }
  }
  const samples = new Uint16Array(width * height * channels);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = (rows[i * 2] << 8) | rows[i * 2 + 1];
  }
  const iccp = chunks.find((chunk) => chunk.type === 'iCCP');
  let icc: Uint8Array | null = null;
  if (iccp) {
    const end = iccp.data.indexOf(0);
    icc = new Uint8Array(inflateSync(iccp.data.subarray(end + 2)));
  }
  return { width, height, depth, channels, samples, icc, idat: idat.length };
}

/** A smooth float picture with values past both ends, and `alpha` at each pixel. */
function picture(
  width: number,
  height: number,
  alpha: (x: number, y: number) => number,
) {
  const data = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data.set(
        [
          x / (width - 1),
          (y / (height - 1)) * 1.2 - 0.1,
          ((x * 7919 + y * 104729) % 65536) / 65535,
          alpha(x, y),
        ],
        (y * width + x) * 4,
      );
    }
  }
  return { data, width, height };
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

describe('PNG 16-bit', () => {
  it('writes RGB when opaque, every sample within 1/65535 of the float cut to 0–1', async () => {
    const source = picture(37, 23, () => 1);
    const file = readPng16(await encodePng16(source));
    expect([file.width, file.height, file.depth, file.channels]).toEqual([
      37, 23, 16, 3,
    ]);
    expect(file.icc).toBeNull();
    let worst = 0;
    for (let p = 0; p < 37 * 23; p++) {
      for (let c = 0; c < 3; c++) {
        const want = clamp(source.data[p * 4 + c]);
        worst = Math.max(
          worst,
          Math.abs(file.samples[p * 3 + c] / 65535 - want),
        );
      }
    }
    expect(worst).toBeLessThanOrEqual(0.5 / 65535 + 1e-9);
  });

  it('keeps straight alpha when any pixel is see-through, and the profile as iCCP', async () => {
    const source = picture(16, 9, (x, y) => (x + y) / 23);
    const icc = Uint8Array.from({ length: 300 }, (_, i) => (i * 31) & 255);
    const file = readPng16(await encodePng16(source, { icc, iccName: 'Test' }));
    expect(file.channels).toBe(4);
    expect(file.icc).toEqual(icc);
    for (let p = 0; p < 16 * 9; p++) {
      for (let c = 0; c < 4; c++) {
        const want = Math.round(clamp(source.data[p * 4 + c]) * 65535);
        expect(file.samples[p * 4 + c]).toBe(want);
      }
    }
  });

  it('tells apart values 1/65535 apart, which 8 bits would merge', async () => {
    const data = new Float32Array(4 * 4);
    [1000, 1001, 1002, 1003].forEach((v, i) => {
      data.set([v / 65535, v / 65535, v / 65535, 1], i * 4);
    });
    const file = readPng16(await encodePng16({ data, width: 4, height: 1 }));
    expect([...file.samples].filter((_, i) => i % 3 === 0)).toEqual([
      1000, 1001, 1002, 1003,
    ]);
  });

  it('splits a big picture over IDAT chunks of at most 1 MB', async () => {
    const width = 700;
    const height = 400;
    const data = new Float32Array(width * height * 4);
    // Noise: deflate can't shrink it, so it passes 1 MB.
    let seed = 7;
    for (let i = 0; i < data.length; i++) {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      data[i] = i % 4 === 3 ? 1 : seed / 2 ** 32;
    }
    const file = readPng16(await encodePng16({ data, width, height }));
    expect(file.idat).toBeGreaterThan(1);
    expect(file.samples[0]).toBe(Math.round(data[0] * 65535));
    const last = width * height - 1;
    expect(file.samples[last * 3 + 2]).toBe(
      Math.round(data[last * 4 + 2] * 65535),
    );
  });
});
