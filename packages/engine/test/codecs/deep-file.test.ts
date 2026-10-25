import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  type DeepFile,
  deepFileOf,
  encodeDeepFile,
} from '../../src/codecs/deep-file';
import { deflate } from '../../src/codecs/deflate';
import { floatsOfBytes, linearIccOf } from '../../src/codecs/float-picture';
import { decodePngFloat } from '../../src/codecs/png-float';
import { decodeTiffFloat } from '../../src/codecs/tiff';
import { writeIcc } from '../../src/color/icc-file';
import { RGB_SPACES } from '../../src/color/profiles';
import { extendedCurve, toWorkingSpace } from '../../src/color/working-space';
import {
  mostBitsOf,
  outputBitsOf,
  outputTypeOf,
} from '../../src/layers/encode/spec';

/*
 * The output layer's bit depth (docs/high-bit-pipeline.md, P6): which
 * file a type and depth make, and the 16- and 32-bit files of what the
 * 8-bit engine draws (its bytes / 255) read back by our own decoders as
 * those levels, deflated where the caller says.
 */

/** Every byte level across, some see-through when `clear`: the 8-bit engine's RGBA. */
function levels(clear: boolean) {
  const width = 256;
  const height = 3;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    const x = p % width;
    data.set([x, 255 - x, (x * 7) % 256, clear ? (x * 3) % 256 : 255], p * 4);
  }
  return { width, height, data };
}

/** Linear light back to sRGB's curve, in float64. */
const encodedOf = (l: number) =>
  l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055;

describe('the bits a file is written at', () => {
  it('knows what each type holds', () => {
    expect(mostBitsOf('image/tiff')).toBe(32);
    expect(mostBitsOf('image/png')).toBe(16);
    expect(mostBitsOf('image/png', true)).toBe(8);
    for (const type of [
      'image/jpeg',
      'image/webp',
      'image/avif',
      'image/gif',
    ]) {
      expect(mostBitsOf(type)).toBe(8);
    }
  });

  it('takes Auto as the source’s (8 until the 32-bit engine), and cuts to what the type holds', () => {
    expect(outputBitsOf('image/tiff')).toEqual({ bits: 8, cut: false });
    expect(outputBitsOf('image/tiff', 'auto')).toEqual({ bits: 8, cut: false });
    expect(outputBitsOf('image/tiff', 16)).toEqual({ bits: 16, cut: false });
    expect(outputBitsOf('image/tiff', 32)).toEqual({ bits: 32, cut: false });
    expect(outputBitsOf('image/png', 16)).toEqual({ bits: 16, cut: false });
    expect(outputBitsOf('image/png', 32)).toEqual({ bits: 16, cut: true });
    expect(outputBitsOf('image/png', 16, true)).toEqual({ bits: 8, cut: true });
    expect(outputBitsOf('image/jpeg', 16)).toEqual({ bits: 8, cut: true });
    expect(outputBitsOf('image/png', 8)).toEqual({ bits: 8, cut: false });
  });

  it('resolves Same as original from the source, else PNG', () => {
    expect(outputTypeOf('keep', 'image/tiff')).toBe('image/tiff');
    expect(outputTypeOf('keep', 'image/gif')).toBe('image/png');
    expect(outputTypeOf('keep', 'image/x-raw')).toBe('image/png');
    expect(outputTypeOf('image/webp', 'image/tiff')).toBe('image/webp');
  });

  it('names a deep file only past 8 bits, in a type that holds it', () => {
    expect(deepFileOf('image/png', 16)).toEqual({
      type: 'image/png',
      bits: 16,
    });
    expect(deepFileOf('image/tiff', 32)).toEqual({
      type: 'image/tiff',
      bits: 32,
    });
    expect(deepFileOf('image/png', 8)).toBeNull();
    expect(deepFileOf('image/tiff', 8)).toBeNull();
    expect(deepFileOf('image/png', 32)).toBeNull();
    expect(deepFileOf('image/jpeg', 16)).toBeNull();
  });
});

const FILES: DeepFile[] = [
  { type: 'image/png', bits: 16 },
  { type: 'image/tiff', bits: 16 },
  { type: 'image/tiff', bits: 32 },
];

/** macOS's own image tool, when this machine has it. */
const sips = (() => {
  try {
    execFileSync('sips', ['--help'], { stdio: 'ignore' });
    return 'sips';
  } catch {
    return null;
  }
})();

const read = (file: DeepFile, bytes: Uint8Array) =>
  file.type === 'image/png' ? decodePngFloat(bytes) : decodeTiffFloat(bytes);

describe('the 8-bit engine’s bytes in a deep file', () => {
  for (const file of FILES) {
    for (const clear of [false, true]) {
      it(`a ${file.bits}-bit ${file.type} reads back as every byte / 255${clear ? ', alpha too' : ''}`, async () => {
        const { width, height, data } = levels(clear);
        const bytes = await encodeDeepFile(
          { width, height, data: floatsOfBytes(data) },
          file,
        );
        const picture = await read(file, bytes);
        expect(picture.bits).toBe(file.bits);
        expect([picture.width, picture.height]).toEqual([width, height]);
        // 32-bit files hold linear light; 16 bits the levels as they are.
        expect(Boolean(picture.linear)).toBe(file.bits === 32);
        let worst = 0;
        for (let i = 0; i < data.length; i++) {
          const v = picture.data[i];
          if (file.bits === 16) {
            // b / 255 is b × 257 of 65535: every sample exactly.
            expect(Math.round(v * 65535)).toBe(data[i] * 257);
            continue;
          }
          const color = i % 4 !== 3;
          const read = picture.linear && color ? encodedOf(v) : v;
          worst = Math.max(worst, Math.abs(read - data[i] / 255));
        }
        // 32 bits: float32's rounding of the linear value, through the curve.
        expect(worst).toBeLessThanOrEqual(1e-6);
      });
    }
  }

  it('deflates where it is told, strips at once, the same bytes as here', async () => {
    const { width, height, data } = levels(true);
    const picture = { width, height, data: floatsOfBytes(data) };
    for (const file of FILES) {
      let asked = 0;
      const elsewhere = async (bytes: Uint8Array) => {
        asked += 1;
        return deflate(bytes);
      };
      const made = await encodeDeepFile(picture, file, elsewhere);
      expect(asked).toBeGreaterThan(0);
      expect(made).toEqual(await encodeDeepFile(picture, file));
    }
  });

  it('says the space its numbers are in: the profile at 16 bits, the linear one at 32', async () => {
    const { width, height, data } = levels(false);
    const picture = { width, height, data: floatsOfBytes(data) };
    const adobe = RGB_SPACES['adobe-rgb'];
    const curve = adobe.shaper?.curves[0];
    if (!curve) throw new Error('Adobe RGB has a tone curve.');
    const { decode } = extendedCurve(curve);
    const seen: Float32Array[] = [];
    for (const file of FILES) {
      const bytes = await encodeDeepFile(picture, file, deflate, 'adobe-rgb');
      const read = await (file.type === 'image/png'
        ? decodePngFloat(bytes)
        : decodeTiffFloat(bytes));
      expect(read.bits).toBe(file.bits);
      if (file.bits === 16) {
        expect(read.profile).toEqual(writeIcc(adobe));
        for (let i = 0; i < data.length; i++) {
          expect(Math.round(read.data[i] * 65535)).toBe(data[i] * 257);
        }
      } else {
        // Linear light out of Adobe RGB's own curve, in its primaries.
        expect(read.profile).toEqual(linearIccOf('adobe-rgb'));
        expect(read.linear).toBe(true);
        let worst = 0;
        for (let i = 0; i < data.length; i++) {
          const want = i % 4 === 3 ? data[i] / 255 : decode(data[i] / 255);
          worst = Math.max(worst, Math.abs(read.data[i] - want));
        }
        expect(worst).toBeLessThanOrEqual(1e-6);
      }
      // Every file shows the same colors through what it embeds.
      seen.push(toWorkingSpace(read).data);
    }
    for (const colors of seen.slice(1)) {
      let worst = 0;
      for (let i = 0; i < colors.length; i++) {
        worst = Math.max(worst, Math.abs(colors[i] - seen[0][i]));
      }
      expect(worst).toBeLessThanOrEqual(1e-4);
    }
  });

  it('embeds nothing at 16 bits for sRGB, and the linear sRGB profile at 32', async () => {
    const { width, height, data } = levels(false);
    const picture = { width, height, data: floatsOfBytes(data) };
    for (const file of FILES) {
      const bytes = await encodeDeepFile(picture, file, deflate, 'srgb');
      expect(bytes).toEqual(await encodeDeepFile(picture, file));
      const read = await (file.type === 'image/png'
        ? decodePngFloat(bytes)
        : decodeTiffFloat(bytes));
      expect(read.profile).toEqual(
        file.bits === 32 ? linearIccOf('srgb') : undefined,
      );
    }
  });

  it.skipIf(!sips)('opens in macOS at its bits', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'deep-file-'));
    try {
      const { width, height, data } = levels(true);
      const picture = { width, height, data: floatsOfBytes(data) };
      for (const file of FILES) {
        const name = join(folder, `${file.bits}.${file.type.slice(6)}`);
        writeFileSync(name, await encodeDeepFile(picture, file));
        const told = new TextDecoder().decode(
          execFileSync(sips as string, ['-g', 'bitsPerSample', name]),
        );
        expect(Number(/bitsPerSample:\s*(\d+)/.exec(told)?.[1])).toBe(
          file.bits,
        );
      }
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
