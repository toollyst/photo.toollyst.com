import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { encodeDeepFile } from '../../src/codecs/deep-file';
import type { FloatRows } from '../../src/codecs/float-bands';
import { linearOf, sample16 } from '../../src/codecs/float-picture';
import { deepenPsd } from '../../src/codecs/psd-deep';
import { encodePsd } from '../../src/codecs/psd-file';
import { encodeDeepTiff } from '../../src/codecs/tiff';

/*
 * Deep files opened by decoders that are not ours: tifffile and
 * imagecodecs, OpenEXR's own, psd-tools (foreign-readers.py), a BigTIFF
 * really past 4 GiB among them. Run by hand, with a Python that has them:
 *   DEEP_PYTHON=…/bin/python3 pnpm --filter @photo/engine exec vitest run foreign-readers
 * It takes a minute, 5 GB of memory and 5 GB of disk.
 */

const python = process.env.DEEP_PYTHON;

/** The sample `c` of pixel (x, y), alpha see-through in places. */
const at = (x: number, y: number, c: number) =>
  c === 3
    ? ((x >> 3) + y) % 5
      ? 1
      : 0.5
    : (((x * (c + 3) + y * 7) % 1021) + 0.25) / 1022;

const picture = (width: number, height: number): FloatRows => ({
  width,
  height,
  rows(top, rows) {
    const out = new Float32Array(width * rows * 4);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < width; x++) {
        for (let c = 0; c < 4; c++) {
          out[(y * width + x) * 4 + c] = at(x, top + y, c);
        }
      }
    }
    return out;
  },
});

/** A picture quick to make however large: every row the one before, a pixel on. */
const slanted = (width: number, height: number): FloatRows => {
  const one = new Float32Array((width + height) * 4);
  for (let i = 0; i < one.length; i++) one[i] = at(i >> 2, 0, i & 3);
  return {
    width,
    height,
    rows(top, rows) {
      const out = new Float32Array(width * rows * 4);
      for (let y = 0; y < rows; y++) {
        const from = (top + y) * 4;
        out.set(one.subarray(from, from + width * 4), y * width * 4);
      }
      return out;
    },
  };
};

/** The Blobs a writer puts together last: Node's own can't be read past 4 GiB. */
async function partsMade(write: () => Promise<unknown>): Promise<Blob[]> {
  const Real = Blob;
  let last: Blob[] = [];
  globalThis.Blob = class extends Real {
    constructor(parts: BlobPart[] = [], options?: BlobPropertyBag) {
      const joins = parts.some((part) => part instanceof Real);
      super(joins ? [] : parts, options);
      if (joins) last = parts.map((part) => new Real([part]));
    }
  };
  try {
    await write();
  } finally {
    globalThis.Blob = Real;
  }
  return last;
}

it.skipIf(!python)(
  'other decoders read every deep file, a TIFF past 4 GiB too',
  async () => {
    const folder = mkdtempSync(join(tmpdir(), 'photo-foreign-'));
    try {
      const made: Record<string, object> = {};
      const keep = async (
        name: string,
        blob: Blob | Blob[],
        [width, height]: [number, number],
        {
          kind,
          bits,
          big = false,
          within = 1e-6,
          multiplied = false,
          sample = at,
        }: {
          kind: string;
          bits: number;
          big?: boolean;
          within?: number;
          /** Colors by alpha, as OpenEXR has them. */
          multiplied?: boolean;
          /** The pixel's sample, `at` when not given. */
          sample?: typeof at;
        },
      ) => {
        const path = join(folder, name);
        writeFileSync(path, new Uint8Array());
        for (const part of Array.isArray(blob) ? blob : [blob]) {
          appendFileSync(path, new Uint8Array(await part.arrayBuffer()));
        }
        const points = [
          [0, 0],
          [width - 1, 0],
          [width >> 1, height >> 1],
          [3, height - 1],
          [width - 1, height - 1],
        ];
        made[name] = {
          kind,
          size: [width, height],
          points,
          big,
          within,
          // Integers are of 65535 but psd-tools', which gives 0–1.
          full: bits === 16 && kind !== 'exr' && kind !== 'psd' ? 65535 : 1,
          samples: points.map(([x, y]) =>
            [0, 1, 2, 3].map((c) => {
              const alpha = sample(x, y, 3);
              const v = Math.fround(sample(x, y, c));
              if (c === 3) return bits === 16 ? sample16(v) / 65535 : v;
              const color =
                bits === 16 && !multiplied ? sample16(v) / 65535 : linearOf(v);
              return color * (multiplied ? alpha : 1);
            }),
          ),
        };
      };
      const size: [number, number] = [701, 1003];
      const source = picture(...size);
      for (const [name, type, bits, kind] of [
        ['16.png', 'image/png', 16, 'png'],
        ['16.tif', 'image/tiff', 16, 'tiff'],
        ['32.tif', 'image/tiff', 32, 'tiff'],
        ['16.exr', 'image/x-exr', 16, 'exr'],
        ['32.exr', 'image/x-exr', 32, 'exr'],
      ] as const) {
        const { blob } = await encodeDeepFile(source, {
          type,
          bits,
        } as Parameters<typeof encodeDeepFile>[1]);
        const exr = kind === 'exr';
        await keep(name, blob, size, {
          kind,
          bits: exr ? 32 : bits,
          multiplied: exr,
          within: name === '16.exr' ? 1e-3 : 1e-6,
        });
      }
      for (const bits of [16, 32] as const) {
        const { blob } = await encodeDeepTiff(source, { bits, big: true });
        await keep(`big-${bits}.tif`, blob, size, {
          kind: 'tiff',
          bits,
          big: true,
        });
        // Layered: an 8-bit file of the layers, made deep from the floats.
        const eight = await encodePsd(source, {
          depth: 8,
          layers: [1, 2].map((id) => ({
            name: `Layer ${id}`,
            picture: source,
            left: 0,
            top: 0,
            id,
          })),
        });
        const layer = { picture: source, left: 0, top: 0 };
        const psd = await deepenPsd(new Uint8Array(await eight.arrayBuffer()), {
          depth: bits,
          composite: source,
          layers: new Map([
            [1, layer],
            [2, layer],
          ]),
        });
        await keep(`${bits}.psd`, psd, size, {
          kind: 'psd',
          bits,
          // psd-tools takes the white under see-through colors off again.
          within: 1e-4,
        });
      }
      // Not compressed, so it is past 4 GiB whatever is in it.
      const huge: [number, number] = [16_384, 16_640];
      const parts = await partsMade(async () => {
        const { bigTiff } = await encodeDeepTiff(slanted(...huge), {
          bits: 32,
          compression: 'none',
        });
        expect(bigTiff).toBe(true);
      });
      const bytes = parts.reduce((sum, part) => sum + part.size, 0);
      expect(bytes).toBeGreaterThan(2 ** 32);
      await keep('huge.tif', parts, huge, {
        kind: 'tiff',
        bits: 32,
        big: true,
        sample: (x, y, c) => at(x + y, 0, c),
      });
      writeFileSync(
        join(folder, 'made.json'),
        new TextEncoder().encode(JSON.stringify(made)),
      );
      const said = execFileSync(python as string, [
        join(import.meta.dirname, 'foreign-readers.py'),
        folder,
      ]);
      console.log(new TextDecoder().decode(said));
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  },
  600_000,
);
