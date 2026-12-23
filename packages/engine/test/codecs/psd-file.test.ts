import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { linearOf, linearSrgbIcc } from '../../src/codecs/float-picture';
import { packBitsDecode } from '../../src/codecs/packbits';
import { readPsdPlanes } from '../../src/codecs/psd-channels';
import { encodePsd as psdFile } from '../../src/codecs/psd-file';

/** `encodePsd`'s file as bytes (it is a Blob of its parts). */
const encodePsd = async (...args: Parameters<typeof psdFile>) =>
  new Uint8Array(await (await psdFile(...args)).arrayBuffer());

/*
 * The Photoshop writer read back by the file format's spec: header, image
 * resources, the layer info (in "Lr16"/"Lr32" when deeper than 8 bits,
 * 8-byte lengths in a PSB), each channel raw, RLE or ZIP with prediction,
 * and the file's own image. ag-psd and macOS ImageIO also read these files
 * (checked by hand); the codec's own PSD reader only reads 8 and 16 bits'
 * own image, so it checks that.
 */

type Layer = {
  bounds: number[];
  name: string;
  unicode: string;
  blend: string;
  opacity: number;
  clipping: number;
  flags: number;
  /** By channel id: −1 transparency, 0–2 colors; samples 0–1 (floats as they are). */
  channels: Map<number, { compression: number; values: Float64Array }>;
};

const LARGE = ['LMsk', 'Lr16', 'Lr32', 'Layr', 'Mt16', 'Mt32', 'Mtrn', 'Alph'];

function readPsd(file: Uint8Array) {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const text = (at: number, n: number) =>
    String.fromCharCode(...file.subarray(at, at + n));
  expect(text(0, 4)).toBe('8BPS');
  const version = view.getUint16(4);
  const big = version === 2;
  const header = {
    version,
    channels: view.getUint16(12),
    height: view.getUint32(14),
    width: view.getUint32(18),
    depth: view.getUint16(22),
    mode: view.getUint16(24),
  };
  const { depth } = header;
  const step = depth / 8;
  let at = 26;
  at += 4 + view.getUint32(at);
  const resources = new Map<number, Uint8Array>();
  const resourcesEnd = at + 4 + view.getUint32(at);
  at += 4;
  while (at < resourcesEnd) {
    expect(text(at, 4)).toBe('8BIM');
    const id = view.getUint16(at + 4);
    const nameLength = file[at + 6];
    at += 6 + ((nameLength + 2) & ~1);
    const size = view.getUint32(at);
    resources.set(id, file.slice(at + 4, at + 4 + size));
    at += 4 + size + (size & 1);
  }
  const length = (big8: boolean) => {
    const n = big8 ? Number(view.getBigUint64(at)) : view.getUint32(at);
    at += big8 ? 8 : 4;
    return n;
  };
  const sample = (bytes: Uint8Array, i: number) =>
    depth === 8
      ? bytes[i] / 255
      : depth === 16
        ? ((bytes[i * 2] << 8) | bytes[i * 2 + 1]) / 65535
        : new DataView(bytes.buffer, bytes.byteOffset).getFloat32(i * 4);

  /** A channel's data at `from`, `length` bytes, `w` × `h`. */
  const channel = (from: number, size: number, w: number, h: number) => {
    const compression = view.getUint16(from);
    const rowBytes = w * step;
    let bytes: Uint8Array;
    if (compression === 0) {
      bytes = file.subarray(from + 2, from + size);
    } else if (compression === 1) {
      bytes = new Uint8Array(rowBytes * h);
      const counts = from + 2;
      let p = counts + h * (big ? 4 : 2);
      for (let y = 0; y < h; y++) {
        const n = big
          ? view.getUint32(counts + y * 4)
          : view.getUint16(counts + y * 2);
        bytes.set(
          packBitsDecode(file.subarray(p, p + n), rowBytes),
          y * rowBytes,
        );
        p += n;
      }
      expect(p).toBe(from + size);
    } else {
      expect(compression).toBe(3);
      const t = new Uint8Array(
        inflateSync(file.subarray(from + 2, from + size)),
      );
      bytes = new Uint8Array(t.length);
      for (let y = 0; y < h; y++) {
        const row = t.subarray(y * rowBytes, (y + 1) * rowBytes);
        if (depth === 16) {
          let v = 0;
          for (let x = 0; x < w; x++) {
            v = (v + ((row[x * 2] << 8) | row[x * 2 + 1])) & 65535;
            bytes[y * rowBytes + x * 2] = v >> 8;
            bytes[y * rowBytes + x * 2 + 1] = v & 255;
          }
        } else {
          for (let i = 1; i < row.length; i++)
            row[i] = (row[i] + row[i - 1]) & 255;
          for (let x = 0; x < w; x++) {
            for (let b = 0; b < 4; b++)
              bytes[y * rowBytes + x * 4 + b] = row[b * w + x];
          }
        }
      }
    }
    expect(bytes.length).toBe(rowBytes * h);
    const values = new Float64Array(w * h);
    for (let i = 0; i < w * h; i++) values[i] = sample(bytes, i);
    return { compression, values };
  };

  const layerInfo = () => {
    let count = view.getInt16(at);
    at += 2;
    const transparency = count < 0;
    count = Math.abs(count);
    const records: (Layer & { lengths: [number, number][] })[] = [];
    for (let k = 0; k < count; k++) {
      const bounds = [0, 4, 8, 12].map((d) => view.getInt32(at + d));
      at += 16;
      const n = view.getUint16(at);
      at += 2;
      const lengths: [number, number][] = [];
      for (let c = 0; c < n; c++) {
        const id = view.getInt16(at);
        at += 2;
        lengths.push([id, length(big)]);
      }
      expect(text(at, 4)).toBe('8BIM');
      const blend = text(at + 4, 4);
      const [opacity, clipping, flags] = [
        file[at + 8],
        file[at + 9],
        file[at + 10],
      ];
      at += 12;
      const extraEnd = at + 4 + view.getUint32(at);
      at += 4;
      at += 4 + view.getUint32(at); // mask
      at += 4 + view.getUint32(at); // blending ranges
      const nameLength = file[at];
      const name = text(at + 1, nameLength);
      at += Math.ceil((nameLength + 1) / 4) * 4;
      let unicode = '';
      while (at < extraEnd) {
        expect(text(at, 4)).toBe('8BIM');
        const key = text(at + 4, 4);
        const size = view.getUint32(at + 8);
        if (key === 'luni') {
          const chars = view.getUint32(at + 12);
          for (let i = 0; i < chars; i++) {
            unicode += String.fromCharCode(view.getUint16(at + 16 + i * 2));
          }
        }
        at += 12 + size;
      }
      expect(at).toBe(extraEnd);
      records.push({
        bounds,
        name,
        unicode,
        blend,
        opacity,
        clipping,
        flags,
        lengths,
        channels: new Map(),
      });
    }
    for (const record of records) {
      const [top, left, bottom, right] = record.bounds;
      for (const [id, size] of record.lengths) {
        record.channels.set(id, channel(at, size, right - left, bottom - top));
        at += size;
      }
    }
    return { transparency, layers: records as Layer[] };
  };

  let layers: Layer[] = [];
  let transparency = false;
  let block = '';
  const sectionEnd = (() => {
    const n = length(big);
    return at + n;
  })();
  if (sectionEnd > at) {
    const infoLength = length(big);
    const infoEnd = at + infoLength;
    if (infoLength) ({ layers, transparency } = layerInfo());
    at = infoEnd;
    at += 4 + view.getUint32(at); // global layer mask
    while (at < sectionEnd) {
      const signature = text(at, 4);
      const key = text(at + 4, 4);
      at += 8;
      expect(signature).toBe(big && LARGE.includes(key) ? '8B64' : '8BIM');
      const size = length(big && LARGE.includes(key));
      const end = at + size;
      if (key === 'Lr16' || key === 'Lr32') {
        block = key;
        ({ layers, transparency } = layerInfo());
      }
      at = end;
    }
    expect(at).toBe(sectionEnd);
  }
  at = sectionEnd;
  // The file's own image.
  const compression = view.getUint16(at);
  const { width, height, channels } = header;
  const rowBytes = width * step;
  const own: Float64Array[] = [];
  if (compression === 0) {
    for (let c = 0; c < channels; c++) {
      const from = at + 2 + c * rowBytes * height;
      const bytes = file.subarray(from, from + rowBytes * height);
      own.push(
        Float64Array.from({ length: width * height }, (_, i) =>
          sample(bytes, i),
        ),
      );
    }
    expect(at + 2 + channels * rowBytes * height).toBe(file.length);
  } else {
    expect(compression).toBe(1);
    let p = at + 2 + channels * height * (big ? 4 : 2);
    for (let c = 0; c < channels; c++) {
      const bytes = new Uint8Array(rowBytes * height);
      for (let y = 0; y < height; y++) {
        const k = at + 2 + (c * height + y) * (big ? 4 : 2);
        const n = big ? view.getUint32(k) : view.getUint16(k);
        bytes.set(
          packBitsDecode(file.subarray(p, p + n), rowBytes),
          y * rowBytes,
        );
        p += n;
      }
      own.push(
        Float64Array.from({ length: width * height }, (_, i) =>
          sample(bytes, i),
        ),
      );
    }
    expect(p).toBe(file.length);
  }
  return { header, resources, layers, transparency, block, compression, own };
}

/** Colors past both ends and a soft alpha (or opaque). */
function picture(width: number, height: number, alpha: boolean, shift = 0) {
  const data = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data.set(
        [
          (x / Math.max(1, width - 1)) * 1.4 - 0.2,
          y / Math.max(1, height - 1),
          (((x + shift) * 37 + y * 11) % 997) / 996,
          alpha ? 1 - x / Math.max(1, width - 1) : 1,
        ],
        (y * width + x) * 4,
      );
    }
  }
  return { data, width, height };
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** The largest difference between a channel read back and `want(pixel)`. */
function worst(values: Float64Array, want: (p: number) => number) {
  let most = 0;
  for (let p = 0; p < values.length; p++) {
    most = Math.max(most, Math.abs(values[p] - want(p)));
  }
  return most;
}

describe('Photoshop file at 8, 16 and 32 bits', () => {
  const document = picture(64, 40, false);
  const top = picture(30, 20, true, 5);
  const layers = [
    { name: 'Background', picture: document, left: 0, top: 0 },
    {
      name: 'Sky ☀ 하늘',
      picture: top,
      left: 20,
      top: -5,
      opacity: 0.5,
      blend: 'scrn',
      hidden: true,
      clipping: true,
    },
  ];

  it('16 bits: layers in Lr16, ZIP with prediction, every sample within 1/65535', async () => {
    const file = readPsd(
      await encodePsd(document, { depth: 16, layers, dpi: 300 }),
    );
    expect(file.header).toEqual({
      version: 1,
      channels: 3,
      height: 40,
      width: 64,
      depth: 16,
      mode: 3,
    });
    const resolution = file.resources.get(1005) as Uint8Array;
    expect(new DataView(resolution.buffer).getUint32(0) / 65536).toBe(300);
    expect(file.resources.has(1039)).toBe(false);
    expect(file.block).toBe('Lr16');
    expect(file.transparency).toBe(false);
    expect(file.layers.map((l) => l.bounds)).toEqual([
      [0, 0, 40, 64],
      [-5, 20, 15, 50],
    ]);
    const sky = file.layers[1];
    expect([sky.name, sky.unicode, sky.blend]).toEqual([
      'Sky ? ??',
      'Sky ☀ 하늘',
      'scrn',
    ]);
    expect([sky.opacity, sky.clipping, sky.flags & 2]).toEqual([128, 1, 2]);
    expect(file.layers[0].flags & 2).toBe(0);
    for (const [k, layer] of file.layers.entries()) {
      const source = layers[k].picture;
      expect([...layer.channels.keys()]).toEqual([-1, 0, 1, 2]);
      for (const [id, { compression, values }] of layer.channels) {
        expect(compression).toBe(3);
        const c = id < 0 ? 3 : id;
        expect(
          worst(values, (p) => clamp(source.data[p * 4 + c])),
        ).toBeLessThanOrEqual(0.5 / 65535 + 1e-9);
      }
    }
    expect(file.compression).toBe(0);
    for (let c = 0; c < 3; c++) {
      expect(
        worst(file.own[c], (p) => clamp(document.data[p * 4 + c])),
      ).toBeLessThanOrEqual(0.5 / 65535 + 1e-9);
    }
  });

  it('32 bits as a PSB: Lr32 in an 8B64 block, 8-byte lengths, floats of linear light', async () => {
    const file = readPsd(
      await encodePsd(document, { depth: 32, layers, big: true }),
    );
    expect([file.header.version, file.header.depth]).toEqual([2, 32]);
    expect(file.block).toBe('Lr32');
    expect(file.resources.get(1039)).toEqual(linearSrgbIcc());
    for (const [k, layer] of file.layers.entries()) {
      const source = layers[k].picture;
      for (const [id, { compression, values }] of layer.channels) {
        expect(compression).toBe(3);
        const c = id < 0 ? 3 : id;
        const want = (p: number) => {
          const v = source.data[p * 4 + c];
          return Math.fround(c === 3 ? v : linearOf(v));
        };
        expect(worst(values, want)).toBe(0);
      }
    }
    // Nothing cut: −0.2 stays below 0.
    const red = file.layers[0].channels.get(0)?.values ?? [];
    expect(Math.min(...red)).toBeLessThan(0);
    expect(file.compression).toBe(0);
    expect(
      worst(file.own[0], (p) => Math.fround(linearOf(document.data[p * 4]))),
    ).toBe(0);
  });

  it('8 bits, see-through, no layers given: one layer, transparency in the own image, matted against white', async () => {
    const see = picture(50, 30, true);
    const file = readPsd(await encodePsd(see, { depth: 8 }));
    expect(file.header.channels).toBe(4);
    expect(file.block).toBe('');
    expect(file.transparency).toBe(true);
    expect(file.layers.map((l) => [l.name, l.bounds])).toEqual([
      ['Layer 0', [0, 0, 30, 50]],
    ]);
    const layer = file.layers[0];
    for (const [id, { compression, values }] of layer.channels) {
      expect(compression).toBe(1);
      const c = id < 0 ? 3 : id;
      // Dithered: within a level of the value.
      expect(worst(values, (p) => clamp(see.data[p * 4 + c]))).toBeLessThan(
        1 / 255,
      );
    }
    expect(file.compression).toBe(1);
    for (let c = 0; c < 3; c++) {
      const matted = (p: number) => {
        const a = see.data[p * 4 + 3];
        return clamp(see.data[p * 4 + c] * a + 1 - a);
      };
      expect(worst(file.own[c], matted)).toBeLessThan(1 / 255);
    }
    expect(worst(file.own[3], (p) => see.data[p * 4 + 3])).toBeLessThan(
      1 / 255,
    );
  });

  it('writes channels raw when asked', async () => {
    const file = readPsd(
      await encodePsd(document, { depth: 8, layers, compression: 'none' }),
    );
    expect(file.block).toBe('');
    expect(file.compression).toBe(0);
    for (const layer of file.layers) {
      for (const { compression } of layer.channels.values()) {
        expect(compression).toBe(0);
      }
    }
  });

  it('opens in the codec’s own PSD reader, 8 and 16 bits, a flat picture', async () => {
    for (const depth of [8, 16] as const) {
      const planes = readPsdPlanes(await encodePsd(document, { depth }));
      expect(planes?.width).toBe(64);
      expect(planes?.color).toHaveLength(3);
      const red = planes?.color[0] as Uint8Array;
      for (let p = 0; p < 64 * 40; p++) {
        const v = clamp(document.data[p * 4]);
        // 16 bits read as their high byte; 8 bits dithered.
        const want = depth === 16 ? Math.round(v * 65535) >> 8 : v * 255;
        expect(Math.abs(red[p] - want)).toBeLessThan(1);
      }
    }
  });

  it('is a PSB on its own past 30,000 pixels a side, and refuses past 300,000', async () => {
    const wide = picture(30001, 1, false);
    const file = readPsd(await encodePsd(wide, { depth: 16 }));
    expect([file.header.version, file.header.width]).toEqual([2, 30001]);
    await expect(encodePsd(wide, { depth: 16, big: false })).rejects.toThrow(
      /PSB/,
    );
    const huge = { data: new Float32Array(0), width: 300001, height: 0 };
    await expect(encodePsd(huge, { depth: 8 })).rejects.toThrow(/300000/);
  });
});
