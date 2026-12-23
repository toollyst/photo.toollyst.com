import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { halfOf } from '../../src/codecs/exr';
import { linearOf } from '../../src/codecs/float-picture';
import { encodeExr } from '../../testing/deep-files';

/** A half float's 16 bits as a number. */
function floatOfHalf(bits: number) {
  const sign = bits & 0x8000 ? -1 : 1;
  const exponent = (bits >> 10) & 31;
  const mantissa = bits & 1023;
  if (exponent === 0) return sign * mantissa * 2 ** -24;
  if (exponent === 31) return mantissa ? Number.NaN : sign * Infinity;
  return sign * (1 + mantissa / 1024) * 2 ** (exponent - 15);
}

/** An OpenEXR file read by the spec: header attributes, offsets, blocks (ZIP undone), samples by channel. */
function readExr(file: Uint8Array) {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  expect(view.getUint32(0, true)).toBe(20000630);
  expect(view.getUint32(4, true)).toBe(2);
  let at = 8;
  const text = () => {
    let s = '';
    while (file[at]) s += String.fromCharCode(file[at++]);
    at++;
    return s;
  };
  const attributes = new Map<string, { type: string; value: Uint8Array }>();
  const order: string[] = [];
  for (;;) {
    if (!file[at]) {
      at++;
      break;
    }
    const name = text();
    const type = text();
    const size = view.getInt32(at, true);
    attributes.set(name, {
      type,
      value: file.subarray(at + 4, at + 4 + size),
    });
    order.push(name);
    at += 4 + size;
  }
  const value = (name: string) => {
    const found = attributes.get(name);
    if (!found) throw new Error(`No ${name}`);
    return new DataView(
      found.value.buffer,
      found.value.byteOffset,
      found.value.byteLength,
    );
  };
  const channels: { name: string; type: number }[] = [];
  const list = attributes.get('channels')?.value ?? new Uint8Array(0);
  for (let i = 0; list[i]; ) {
    let name = '';
    while (list[i]) name += String.fromCharCode(list[i++]);
    i++;
    const v = new DataView(list.buffer, list.byteOffset + i);
    channels.push({ name, type: v.getInt32(0, true) });
    expect([v.getInt32(8, true), v.getInt32(12, true)]).toEqual([1, 1]);
    i += 16;
  }
  const window = value('dataWindow');
  const width = window.getInt32(8, true) + 1;
  const height = window.getInt32(12, true) + 1;
  const compression = attributes.get('compression')?.value[0];
  const lines = compression === 3 ? 16 : 1;
  const blocks = Math.ceil(height / lines);
  const size = channels[0].type === 1 ? 2 : 4;
  const samples = new Map(
    channels.map((c) => [c.name, new Float64Array(width * height)]),
  );
  for (let k = 0; k < blocks; k++) {
    const offset = Number(view.getBigUint64(at + k * 8, true));
    const y0 = view.getInt32(offset, true);
    expect(y0).toBe(k * lines);
    const length = view.getInt32(offset + 4, true);
    const count = Math.min(lines, height - y0);
    const expected = count * width * channels.length * size;
    let raw = file.subarray(offset + 8, offset + 8 + length);
    if (compression === 3 && length < expected) {
      const t = new Uint8Array(inflateSync(raw));
      for (let i = 1; i < t.length; i++) t[i] = (t[i - 1] + t[i] - 128) & 255;
      const out = new Uint8Array(t.length);
      const half = (t.length + 1) >> 1;
      for (let i = 0; i < t.length; i++) {
        out[i] = t[(i & 1 ? half : 0) + (i >> 1)];
      }
      raw = out;
    }
    expect(raw.length).toBe(expected);
    const data = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    let p = 0;
    for (let y = 0; y < count; y++) {
      for (const channel of channels) {
        const plane = samples.get(channel.name) as Float64Array;
        for (let x = 0; x < width; x++, p += size) {
          plane[(y0 + y) * width + x] =
            size === 2
              ? floatOfHalf(data.getUint16(p, true))
              : data.getFloat32(p, true);
        }
      }
    }
  }
  return { attributes, order, value, channels, width, height, samples };
}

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

describe('OpenEXR', () => {
  it('turns numbers into half floats, rounding to nearest even', () => {
    expect(halfOf(0)).toBe(0);
    expect(halfOf(-0)).toBe(0x8000);
    expect(halfOf(1)).toBe(0x3c00);
    expect(halfOf(0.5)).toBe(0x3800);
    expect(halfOf(-2)).toBe(0xc000);
    expect(halfOf(65504)).toBe(0x7bff);
    expect(halfOf(1e6)).toBe(0x7c00);
    expect(halfOf(Number.NaN) & 0x7c00).toBe(0x7c00);
    expect(halfOf(2 ** -24)).toBe(1);
    expect(halfOf(1e-7)).toBe(2);
    // 1 + 2^-11 is halfway between 1 and the next half: to even, 1.
    expect(halfOf(1 + 2 ** -11)).toBe(0x3c00);
    expect(halfOf(1 + 3 * 2 ** -11)).toBe(0x3c02);
    for (let v = -3; v < 3; v += 0.01) {
      const back = floatOfHalf(halfOf(v));
      expect(Math.abs(back - v)).toBeLessThanOrEqual(
        Math.abs(v) * 2 ** -11 + 2 ** -25,
      );
    }
  });

  it('writes the header every reader needs, in name order', async () => {
    const file = readExr(await encodeExr(picture(7, 5, true)));
    expect(file.order).toEqual([
      'channels',
      'compression',
      'dataWindow',
      'displayWindow',
      'lineOrder',
      'pixelAspectRatio',
      'screenWindowCenter',
      'screenWindowWidth',
    ]);
    expect(file.channels.map((c) => c.name)).toEqual(['A', 'B', 'G', 'R']);
    expect(file.attributes.get('compression')?.value[0]).toBe(3);
    const display = file.value('displayWindow');
    expect([0, 4, 8, 12].map((at) => display.getInt32(at, true))).toEqual([
      0, 0, 6, 4,
    ]);
    expect(file.attributes.get('lineOrder')?.value[0]).toBe(0);
    expect(file.value('pixelAspectRatio').getFloat32(0, true)).toBe(1);
    expect(file.value('screenWindowWidth').getFloat32(0, true)).toBe(1);
    const center = file.value('screenWindowCenter');
    expect([center.getFloat32(0, true), center.getFloat32(4, true)]).toEqual([
      0, 0,
    ]);
  });

  for (const pixelType of ['half', 'float'] as const) {
    for (const compression of ['zip', 'none'] as const) {
      it(`holds linear, premultiplied light past 1 (${pixelType}, ${compression})`, async () => {
        const source = picture(45, 37, true);
        const file = readExr(
          await encodeExr(source, { pixelType, compression }),
        );
        expect(
          file.channels.every((c) => c.type === (pixelType === 'half' ? 1 : 2)),
        ).toBe(true);
        const tolerance = pixelType === 'half' ? 2 ** -11 : 2 ** -23;
        let brightest = 0;
        for (let p = 0; p < 45 * 37; p++) {
          const a = source.data[p * 4 + 3];
          ['R', 'G', 'B', 'A'].forEach((name, c) => {
            const want = c === 3 ? a : linearOf(source.data[p * 4 + c]) * a;
            const got = (file.samples.get(name) as Float64Array)[p];
            expect(Math.abs(got - want)).toBeLessThanOrEqual(
              Math.abs(want) * tolerance + 2 ** -24,
            );
            if (c === 0) brightest = Math.max(brightest, got);
          });
        }
        expect(brightest).toBeGreaterThan(10);
      });
    }
  }

  it('leaves alpha out when opaque, and writes samples as given when asked', async () => {
    const source = picture(9, 20, false);
    const file = readExr(
      await encodeExr(source, { pixelType: 'float', transfer: 'as-given' }),
    );
    expect(file.channels.map((c) => c.name)).toEqual(['B', 'G', 'R']);
    for (let p = 0; p < 9 * 20; p++) {
      expect(file.samples.get('R')?.[p]).toBe(source.data[p * 4]);
    }
  });
});
