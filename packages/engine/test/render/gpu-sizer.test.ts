import { describe, expect, it, vi } from 'vitest';

/*
 * A picture sized a band of rows at a time (`render/gpu/resample-filter.ts`'s
 * `sizer`): the bands put together are `filteredPicture`'s bicubic picture
 * to the bit, each band's across pass working out only the source rows
 * its rows read. The passes stand in here as their WGSL works them, in
 * 32-bit floats.
 */

type Fake = { width: number; height: number; data: Float32Array };

const f = Math.fround;
const made: Fake[] = [];

vi.mock('../../src/render/gpu/pass', () => ({
  runPixelPass: (
    _device: unknown,
    pass: { name: string },
    input: Fake,
    values: Record<string, number>,
    options?: { table?: Float32Array; width?: number; height?: number },
  ): Fake => {
    const width = options?.width ?? input.width;
    const height = options?.height ?? input.height;
    const table = options?.table ?? new Float32Array();
    const data = new Float32Array(width * height * 4);
    const at = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= input.width || y >= input.height) {
        throw new Error(`${pass.name} read (${x}, ${y}) past the input`);
      }
      return (y * input.width + x) * 4;
    };
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const o = (y * width + x) * 4;
        if (pass.name === 'halve') {
          const sum = [0, 0, 0, 0];
          for (let k = 0; k < 4; k++) {
            const p = at(
              Math.min(x * 2 + (k & 1), input.width - 1),
              Math.min(y * 2 + (k >> 1), input.height - 1),
            );
            const a = input.data[p + 3];
            for (let c = 0; c < 3; c++) {
              sum[c] = f(sum[c] + f(input.data[p + c] * a));
            }
            sum[3] = f(sum[3] + a);
          }
          if (sum[3] > 0) {
            for (let c = 0; c < 3; c++) data[o + c] = f(sum[c] / sum[3]);
            data[o + 3] = f(sum[3] / 4);
          }
          continue;
        }
        const across = pass.name === 'filter across';
        const count = values.count;
        const i = across ? x : y;
        const start = table[i];
        const sum = [0, 0, 0, 0];
        for (let k = 0; k < count; k++) {
          const w = table[values.to + i * count + k];
          if (w === 0) continue;
          if (across) {
            const sx = Math.min(Math.max(start + k, 0), input.width - 1);
            const p = at(sx, y + values.top);
            const a = input.data[p + 3];
            const premultiplied = [
              input.data[p],
              input.data[p + 1],
              input.data[p + 2],
              1,
            ];
            for (let c = 0; c < 4; c++) {
              sum[c] = f(sum[c] + f(f(premultiplied[c] * a) * w));
            }
          } else {
            const sy = Math.min(Math.max(start + k, 0), input.height - 1);
            const p = at(x, sy);
            for (let c = 0; c < 4; c++) {
              sum[c] = f(sum[c] + f(input.data[p + c] * w));
            }
          }
        }
        if (across) {
          data.set(sum, o);
          continue;
        }
        const a = Math.min(Math.max(sum[3], 0), 1);
        if (a <= 0) continue;
        for (let c = 0; c < 3; c++) data[o + c] = f(sum[c] / a);
        data[o + 3] = a;
      }
    }
    const out = { width, height, data };
    made.push(out);
    return out;
  },
}));
vi.mock('../../src/render/gpu/picture', () => ({
  closePicture: (_device: unknown, picture: Fake) => {
    const at = made.indexOf(picture);
    if (at >= 0) made.splice(at, 1);
  },
}));

const { filteredPicture, sizer } = await import(
  '../../src/render/gpu/resample-filter'
);

/** A picture with edges and a soft alpha. */
function pictureOf(width: number, height: number): Fake {
  const data = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      data[p] = f(((x * 7 + y * 3) % 13) / 12);
      data[p + 1] = f(x > width / 2 ? 1.4 : 0.2);
      data[p + 2] = f(((x * y) % 5) / 4);
      data[p + 3] = f(0.5 + 0.5 * Math.sin(x / 3 + y / 5) ** 2);
    }
  }
  return { width, height, data };
}

describe('Sizing a band of rows at a time', () => {
  for (const [name, from, to, bands] of [
    ['enlarged', [23, 17], [61, 44], [1, 7, 13, 44]],
    ['shrunk far (halved first)', [97, 83], [20, 15], [2, 5, 15]],
    ['shrunk a little', [41, 37], [33, 29], [3, 11, 29]],
  ] as const) {
    it(`${name}: the bands put together are the whole picture, to the bit`, () => {
      const picture = pictureOf(from[0], from[1]);
      const device = {} as GPUDevice;
      const whole = filteredPicture(
        device,
        picture as never,
        to[0],
        to[1],
        'bicubic',
      ) as unknown as Fake;
      for (const rows of bands) {
        const size = sizer(device, picture as never, to[0], to[1]);
        const out = new Float32Array(to[0] * to[1] * 4);
        for (let top = 0; top < to[1]; top += rows) {
          const bottom = Math.min(to[1], top + rows);
          const band = size.rows(top, bottom) as unknown as Fake;
          expect(band.height).toBe(bottom - top);
          out.set(band.data, top * to[0] * 4);
        }
        size.close();
        expect(
          Array.from(out).every((v, i) => Object.is(v, whole.data[i])),
          `${rows} rows a band`,
        ).toBe(true);
      }
    });
  }

  it('lets go of what it made', () => {
    made.length = 0;
    const picture = pictureOf(97, 83);
    const size = sizer({} as GPUDevice, picture as never, 20, 15);
    const band = size.rows(0, 5);
    size.close();
    expect(made).toEqual([band]);
  });
});
