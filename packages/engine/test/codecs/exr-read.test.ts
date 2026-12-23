import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { halfOf } from '../../src/codecs/exr';
import { decodeExr } from '../../src/codecs/exr-read';
import { linearOf } from '../../src/codecs/float-picture';
import { decodePngFloat } from '../../src/codecs/png-float';
import { toWorkingSpace } from '../../src/color/working-space';
import { encodeExr, encodePng16 } from '../../testing/deep-files';

/*
 * OpenEXR read back at its own precision (docs/high-bit-pipeline.md, P2):
 * what our writer makes (half and float, ZIP, ZIPS, none), files made here
 * by the spec for what it doesn't (RLE, gray, named layers, primaries,
 * lines bottom first, a data window off the origin, other channels in the
 * way), and macOS's own writer when this machine has it. The other
 * compressions, tiles and parts: exr-compressions.test.ts.
 */

/** HDR: colors from below 0 to 4, and alpha (or none). */
function picture(width: number, height: number, alpha: boolean) {
  const data = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data.set(
        [
          (x / (width - 1)) * 4.1 - 0.1,
          y / (height - 1),
          0.5,
          alpha ? (x + y) / (width + height - 2) : 1,
        ],
        (y * width + x) * 4,
      );
    }
  }
  return { data, width, height };
}

/** The bytes of an OpenEXR file, little-endian, put together by the spec. */
class Bytes {
  parts: number[] = [];
  u8(...values: number[]) {
    this.parts.push(...values);
  }
  i32(value: number) {
    this.u8(value & 255, (value >> 8) & 255, (value >> 16) & 255, value >>> 24);
  }
  f32(value: number) {
    const view = new DataView(new ArrayBuffer(4));
    view.setFloat32(0, value, true);
    this.u8(...new Uint8Array(view.buffer));
  }
  text(value: string) {
    for (const c of value) this.u8(c.charCodeAt(0));
    this.u8(0);
  }
  attribute(name: string, type: string, write: (value: Bytes) => void) {
    const value = new Bytes();
    write(value);
    this.text(name);
    this.text(type);
    this.i32(value.parts.length);
    this.u8(...value.parts);
  }
}

/** OpenEXR's predictor and byte split, as its RLE and ZIP do before packing. */
function split(raw: Uint8Array): Uint8Array {
  const out = new Uint8Array(raw.length);
  const half = (raw.length + 1) >> 1;
  for (let i = 0; i < raw.length; i++)
    out[(i & 1 ? half : 0) + (i >> 1)] = raw[i];
  for (let i = out.length - 1; i > 0; i--)
    out[i] = (out[i] - out[i - 1] + 128) & 255;
  return out;
}

/** OpenEXR's RLE: runs of 3 or more as count − 1 and the byte, the rest as −length and the bytes. */
function rle(bytes: Uint8Array): Uint8Array {
  const out: number[] = [];
  let at = 0;
  while (at < bytes.length) {
    let run = 1;
    while (
      at + run < bytes.length &&
      bytes[at + run] === bytes[at] &&
      run < 128
    )
      run++;
    if (run >= 3) {
      out.push(run - 1, bytes[at]);
      at += run;
      continue;
    }
    const from = at;
    while (
      at < bytes.length &&
      at - from < 127 &&
      !(bytes[at] === bytes[at + 1] && bytes[at] === bytes[at + 2])
    ) {
      at++;
    }
    if (at === from) at++;
    out.push(-(at - from) & 255, ...bytes.subarray(from, at));
  }
  return Uint8Array.from(out);
}

type Plane = {
  name: string;
  type: 1 | 2;
  value: (x: number, y: number) => number;
};

/** A one-part scan-line file of `planes` (listed by name, as the spec asks). */
function exrFile(
  planes: Plane[],
  options: {
    width: number;
    height: number;
    compression: 0 | 1 | 2 | 3;
    origin?: [number, number];
    bottomFirst?: boolean;
    chromaticities?: number[];
  },
): Uint8Array {
  const { width, height, compression } = options;
  const [x0, y0] = options.origin ?? [0, 0];
  const sorted = [...planes].sort((a, b) => (a.name < b.name ? -1 : 1));
  const header = new Bytes();
  header.u8(0x76, 0x2f, 0x31, 0x01, 2, 0, 0, 0);
  header.attribute('channels', 'chlist', (v) => {
    for (const plane of sorted) {
      v.text(plane.name);
      v.i32(plane.type);
      v.u8(0, 0, 0, 0);
      v.i32(1);
      v.i32(1);
    }
    v.u8(0);
  });
  if (options.chromaticities) {
    header.attribute('chromaticities', 'chromaticities', (v) => {
      for (const value of options.chromaticities ?? []) v.f32(value);
    });
  }
  header.attribute('compression', 'compression', (v) => v.u8(compression));
  for (const name of ['dataWindow', 'displayWindow']) {
    header.attribute(name, 'box2i', (v) => {
      v.i32(x0);
      v.i32(y0);
      v.i32(x0 + width - 1);
      v.i32(y0 + height - 1);
    });
  }
  header.attribute('lineOrder', 'lineOrder', (v) =>
    v.u8(options.bottomFirst ? 1 : 0),
  );
  header.u8(0);
  const lines = compression === 3 ? 16 : 1;
  const blocks: { y: number; data: Uint8Array }[] = [];
  for (let top = 0; top < height; top += lines) {
    const count = Math.min(lines, height - top);
    const raw = new Bytes();
    for (let y = top; y < top + count; y++) {
      for (const plane of sorted) {
        for (let x = 0; x < width; x++) {
          const value = plane.value(x, y);
          if (plane.type === 1) {
            const half = halfOf(value);
            raw.u8(half & 255, half >> 8);
          } else raw.f32(value);
        }
      }
    }
    const bytes = Uint8Array.from(raw.parts);
    const packed =
      compression === 0
        ? bytes
        : compression === 1
          ? rle(split(bytes))
          : deflateSync(split(bytes));
    blocks.push({
      y: y0 + top,
      data: packed.length < bytes.length ? packed : bytes,
    });
  }
  if (options.bottomFirst) blocks.reverse();
  const head = Uint8Array.from(header.parts);
  let at = head.length + blocks.length * 8;
  const out = new Uint8Array(
    at + blocks.reduce((n, b) => n + 8 + b.data.length, 0),
  );
  const view = new DataView(out.buffer);
  out.set(head);
  // The table lists blocks top first whatever order they are stored in.
  const offsets = new Map<number, number>();
  for (const block of blocks) {
    offsets.set(block.y, at);
    view.setInt32(at, block.y, true);
    view.setInt32(at + 4, block.data.length, true);
    out.set(block.data, at + 8);
    at += 8 + block.data.length;
  }
  [...offsets.keys()]
    .sort((a, b) => a - b)
    .forEach((y, k) => {
      view.setBigUint64(head.length + k * 8, BigInt(offsets.get(y) ?? 0), true);
    });
  return out;
}

/** A value of the made files: anything but smooth, so RLE has both kinds of run. */
const wave = (x: number, y: number, c: number) =>
  x < 5 ? 0.25 : Math.sin(x * 0.7 + y * 1.3 + c) * 2 + 0.5;

describe('reading OpenEXR', () => {
  for (const pixelType of ['half', 'float'] as const) {
    for (const compression of ['zip', 'zips', 'none'] as const) {
      for (const alpha of [true, false]) {
        it(`reads what it writes: linear light past 1, alpha straight (${pixelType}, ${compression}${alpha ? ', alpha' : ''})`, async () => {
          const source = picture(45, 37, alpha);
          const read = await decodeExr(
            await encodeExr(source, { pixelType, compression }),
          );
          expect([read.width, read.height]).toEqual([45, 37]);
          expect(read.bits).toBe(pixelType === 'half' ? 16 : 32);
          expect(read.linear).toBe(true);
          expect(read.space).toBeUndefined();
          const tolerance = pixelType === 'half' ? 2 ** -10 : 2 ** -22;
          let brightest = 0;
          for (let p = 0; p < 45 * 37; p++) {
            const a = source.data[p * 4 + 3];
            expect(Math.abs(read.data[p * 4 + 3] - a)).toBeLessThanOrEqual(
              a * tolerance,
            );
            // Under a tiny alpha, half's rounding of color × alpha grows.
            if (a < 0.05) continue;
            for (let c = 0; c < 3; c++) {
              const want = linearOf(source.data[p * 4 + c]);
              const got = read.data[p * 4 + c];
              expect(Math.abs(got - want)).toBeLessThanOrEqual(
                (Math.abs(want) * tolerance) / a + 2 ** -20,
              );
              brightest = Math.max(brightest, got);
            }
          }
          // Light past white came through, nothing cut.
          expect(brightest).toBeGreaterThan(10);
        });
      }
    }
  }

  for (const compression of [0, 1, 2, 3] as const) {
    it(`reads half and float channels side by side, past the ones it doesn't use (compression ${compression})`, async () => {
      const [width, height] = [37, 21];
      const file = exrFile(
        [
          { name: 'R', type: 1, value: (x, y) => wave(x, y, 0) },
          { name: 'G', type: 2, value: (x, y) => wave(x, y, 1) },
          { name: 'B', type: 1, value: (x, y) => wave(x, y, 2) },
          // Depth, between B and G in the file: skipped.
          { name: 'Z', type: 2, value: (x, y) => x * 100 + y },
          { name: 'Aux', type: 1, value: () => 7 },
        ],
        { width, height, compression },
      );
      const read = await decodeExr(file);
      expect(read.bits).toBe(32);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const p = (y * width + x) * 4;
          for (let c = 0; c < 3; c++) {
            const want = wave(x, y, c);
            const tolerance = c === 1 ? 1e-6 : Math.abs(want) * 2 ** -10;
            expect(Math.abs(read.data[p + c] - want)).toBeLessThanOrEqual(
              tolerance + 1e-7,
            );
          }
          expect(read.data[p + 3]).toBe(1);
        }
      }
    });
  }

  it('reads gray (Y), named layers, primaries, lines bottom first and a window off the origin', async () => {
    const [width, height] = [9, 40];
    const gray = await decodeExr(
      exrFile([{ name: 'Y', type: 1, value: (x) => x / 8 }], {
        width,
        height,
        compression: 3,
        origin: [-4, 100],
        bottomFirst: true,
      }),
    );
    expect([gray.width, gray.height]).toEqual([width, height]);
    expect(gray.bits).toBe(16);
    for (let x = 0; x < width; x++) {
      const p = (17 * width + x) * 4;
      expect([gray.data[p], gray.data[p + 1], gray.data[p + 2]]).toEqual([
        x / 8,
        x / 8,
        x / 8,
      ]);
    }
    // A file of layers: the first that has R, G and B, its own alpha.
    const layered = await decodeExr(
      exrFile(
        [
          { name: 'beauty.R', type: 1, value: () => 0.5 },
          { name: 'beauty.G', type: 1, value: () => 0.25 },
          { name: 'beauty.B', type: 1, value: () => 2 },
          { name: 'beauty.A', type: 1, value: () => 0.5 },
          { name: 'normals.R', type: 1, value: () => 9 },
          { name: 'normals.G', type: 1, value: () => 9 },
          { name: 'normals.B', type: 1, value: () => 9 },
        ],
        // RLE that shrinks: every sample the same.
        { width: 40, height: 2, compression: 1 },
      ),
    );
    expect([...layered.data.subarray(0, 4)]).toEqual([1, 0.5, 4, 0.5]);
    // Display P3's primaries: named, so the working space can take them in.
    const p3 = await decodeExr(
      exrFile(
        [
          { name: 'R', type: 2, value: () => 1 },
          { name: 'G', type: 2, value: () => 0 },
          { name: 'B', type: 2, value: () => 0 },
        ],
        {
          width: 1,
          height: 1,
          compression: 0,
          chromaticities: [0.68, 0.32, 0.265, 0.69, 0.15, 0.06, 0.3127, 0.329],
        },
      ),
    );
    expect(p3.space).toBeDefined();
    const [r, g, b] = toWorkingSpace(p3).data;
    // P3's red is past sRGB's: above 1 and below 0, not cut.
    expect(r).toBeGreaterThan(1);
    expect(Math.min(g, b)).toBeLessThan(0);
  });

  it('says what it can’t read, and never inflates a block past its lines', async () => {
    const plain = await encodeExr(picture(4, 4, false), {
      compression: 'none',
    });
    await expect(
      decodeExr(Uint8Array.of(1, 2, 3, 4, 5, 6, 7, 8)),
    ).rejects.toThrow('Not an OpenEXR');
    // Marked tiled with no tiles described.
    const tiled = plain.slice();
    tiled[5] |= 0x02;
    await expect(decodeExr(tiled)).rejects.toThrow('tiles');
    const zstd = exrFile([{ name: 'Y', type: 1, value: () => 1 }], {
      width: 2,
      height: 2,
      compression: 0,
    });
    // The compression attribute's one byte, after its name, type and size.
    const at =
      new TextDecoder('latin1')
        .decode(zstd)
        .indexOf('compression\0compression\0') + 28;
    zstd[at] = 13;
    await expect(decodeExr(zstd)).rejects.toThrow('ZSTD');
    const zipped = await encodeExr(picture(64, 16, false), {
      compression: 'zip',
    });
    const asked: (number | undefined)[] = [];
    await decodeExr(zipped, async (_bytes, most) => {
      asked.push(most);
      return new Uint8Array(most ?? 0);
    });
    expect(asked).toEqual([64 * 3 * 2 * 16]);
  });
});

/** macOS's own image tool, when this machine has it. */
const sips = (() => {
  try {
    execFileSync('sips', ['--help'], { stdio: 'ignore' });
    return 'sips';
  } catch {
    return null;
  }
})();

describe.skipIf(!sips)('OpenEXR macOS writes', () => {
  it('reads as the 16-bit PNG it was made from', async () => {
    const [width, height] = [64, 8];
    const data = new Float32Array(width * height * 4);
    for (let p = 0; p < width * height; p++) {
      const x = p % width;
      data.set([x / 63, ((p * 37) % 101) / 100, 1 - x / 63, 1], p * 4);
    }
    const png = await encodePng16({ width, height, data });
    const folder = mkdtempSync(join(tmpdir(), 'exr-read-'));
    try {
      const from = join(folder, 'in.png');
      const to = join(folder, 'out.exr');
      writeFileSync(from, png);
      execFileSync(sips as string, ['-s', 'format', 'exr', from, '--out', to], {
        stdio: 'ignore',
      });
      const read = toWorkingSpace(await decodeExr(readFileSync(to)));
      const meant = await decodePngFloat(png);
      let worst = 0;
      for (let i = 0; i < meant.data.length; i++) {
        worst = Math.max(worst, Math.abs(read.data[i] - meant.data[i]));
      }
      // Half floats of linear light, back through sRGB's curve.
      expect(worst).toBeLessThan(2 / 1000);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
