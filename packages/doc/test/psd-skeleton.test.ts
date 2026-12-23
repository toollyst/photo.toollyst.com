import {
  type DeepPsdLayer,
  deepenPsd,
  type FloatPicture,
  rowsOf,
  solidInBytes,
  withPsdChannels,
} from '@photo/engine';
import { initializeCanvas, writePsdUint8Array } from 'ag-psd';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  type PsdLayer,
  type PsdShape,
  SKELETON_SIZE,
  skeletonChannels,
  skeletonPicture,
  skeletonShape,
} from '../src';

/*
 * A deep Photoshop file made from ag-psd's skeleton of it (a document of
 * 1 × 1 pixels, no pixels in its layers, E-06) is the very file made from
 * the 8-bit one with every pixel, byte for byte; and ag-psd takes no
 * memory for the document's size.
 */

initializeCanvas(
  () => {
    throw new Error('No canvas here');
  },
  (width, height) =>
    ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }) as ImageData,
);

afterEach(() => vi.unstubAllGlobals());

const W = 40;
const H = 30;

/** Uneven floats, some past 0–1, their alpha as `kind`. */
function floats(
  width: number,
  height: number,
  kind: 'opaque' | 'clear' | 'nearly',
  seed: number,
): FloatPicture {
  const data = new Float32Array(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    const n = Math.sin(p * 12.9 + seed) * 43758.5453;
    const noise = n - Math.floor(n);
    data.set(
      [
        noise * 1.4 - 0.2,
        p / (width * height),
        0.3 + noise * 1e-5,
        kind === 'opaque' ? 1 : kind === 'nearly' ? 0.999 : noise,
      ],
      p * 4,
    );
  }
  return { width, height, data };
}

const bytesOf = ({ width, height, data }: FloatPicture) => ({
  width,
  height,
  data: Uint8ClampedArray.from(data, (v) => v * 255),
});

const SHAPE: PsdShape = {
  vectorMask: {
    paths: [
      {
        open: false,
        operation: 'combine',
        fillRule: 'even-odd',
        knots: [
          { linked: true, points: [3.3, 4.1, 5.7, 6.2, 7.9, 8.3] },
          { linked: false, points: [30.1, 4, 31.77, 5.5, 33, 7] },
          { linked: false, points: [11, 25.3, 12.5, 27.123, 13, 29] },
        ],
      },
    ],
  },
  vectorFill: { type: 'color', color: { r: 200, g: 20, b: 30 } },
  vectorStroke: {
    strokeEnabled: true,
    fillEnabled: true,
    lineWidth: { units: 'Pixels', value: 3 },
    miterLimit: 4,
    lineCapType: 'round',
    lineJoinType: 'round',
    lineAlignment: 'center',
    lineDashSet: [{ units: 'None', value: 3 }],
    opacity: 1,
    content: { type: 'color', color: { r: 0, g: 0, b: 0 } },
  },
} as PsdShape;

const SMART = '20953ddb-9391-11ec-b4f1-c15674f50bc4';

type Drawn = { picture: FloatPicture; left: number; top: number };

/** The document's layers over `pixels`: how a drawn layer goes in, by its id. */
function layers(
  background: boolean,
  pixels: (id: number, first: boolean) => Partial<PsdLayer>,
  shape: PsdShape,
): PsdLayer[] {
  const group: PsdLayer = {
    name: 'Group',
    opacity: 0.8,
    blendMode: 'multiply',
    hidden: true,
    children: [
      {
        name: 'Off the canvas ☀',
        hidden: true,
        blendMode: 'screen',
        effects: {
          dropShadow: [
            {
              enabled: true,
              size: { units: 'Pixels', value: 4 },
              distance: { units: 'Pixels', value: 3 },
            },
          ],
        } as PsdLayer['effects'],
        ...pixels(2, false),
      },
    ],
  };
  const back = { name: 'Back', ...pixels(1, background) };
  return [
    ...(background ? [back, group] : [group, back]),
    {
      name: 'Levels',
      adjustment: {
        type: 'levels',
        rgb: {
          shadowInput: 10,
          highlightInput: 245,
          shadowOutput: 0,
          highlightOutput: 255,
          midtoneInput: 1.5,
        },
      },
    },
    { name: 'Shape', ...shape, ...pixels(3, false) },
    {
      name: 'Smart',
      placedLayer: {
        id: SMART,
        type: 'raster',
        transform: [2, 3, 22, 5, 20, 21, 1, 18],
        width: 10,
        height: 10,
        filter: {
          enabled: true,
          validAtPosition: true,
          maskEnabled: true,
          maskLinked: true,
          maskExtendWithWhite: true,
          list: [
            {
              id: 1,
              name: 'Gaussian Blur...',
              opacity: 1,
              blendMode: 'normal',
              enabled: true,
              hasOptions: true,
              foregroundColor: { r: 0, g: 0, b: 0 },
              backgroundColor: { r: 255, g: 255, b: 255 },
              type: 'gaussian blur',
              filter: { radius: { units: 'Pixels', value: 2.5 } },
            },
          ],
        },
      } as unknown as PsdLayer['placedLayer'],
      ...pixels(4, false),
    },
  ];
}

const REST = {
  imageResources: { globalAngle: 45, globalAltitude: 20 },
  linkedFiles: [
    { id: SMART, name: 'in.psd', type: '8BPS', data: Uint8Array.of(1, 2, 3) },
  ],
};

const boxOf = ({ picture, left, top }: Drawn) => ({
  left,
  top,
  right: left + picture.width,
  bottom: top + picture.height,
});

const file = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

describe('a deep Photoshop file from a skeleton', () => {
  for (const background of [true, false]) {
    for (const kind of ['opaque', 'clear', 'nearly'] as const) {
      for (const depth of [16, 32] as const) {
        for (const psb of [false, true]) {
          const lowest = background ? 'a layer' : 'a group';
          it(`is the full one, byte for byte: ${lowest} lowest, ${kind}, ${depth} bits${psb ? ', PSB' : ''}`, async () => {
            const drawn = new Map<number, Drawn>([
              [1, { picture: floats(W, H, kind, 1), left: 0, top: 0 }],
              [2, { picture: floats(9, 50, 'clear', 2), left: -4, top: -7 }],
              [3, { picture: floats(31, 25, 'clear', 3), left: 3, top: 4 }],
              [4, { picture: floats(21, 19, 'opaque', 4), left: 1, top: 3 }],
            ]);
            const of = (id: number) => drawn.get(id) as Drawn;
            const composite = floats(W, H, kind, 5);
            const alpha = floats(W, H, 'opaque', 6).data.filter(
              (_, i) => i % 4 === 1,
            );
            const full = withPsdChannels(
              writePsdUint8Array(
                {
                  width: W,
                  height: H,
                  ...REST,
                  children: layers(
                    background,
                    (id) => ({
                      id,
                      ...boxOf(of(id)),
                      imageData: bytesOf(of(id).picture),
                    }),
                    SHAPE,
                  ),
                  imageData: bytesOf(composite),
                } as never,
                { psb },
              ),
              [{ name: 'Saved ☀', data: Uint8Array.from(alpha, () => 9) }],
            );
            const opaque = await solidInBytes(rowsOf(of(1).picture));
            const skeleton = withPsdChannels(
              writePsdUint8Array(
                {
                  ...SKELETON_SIZE,
                  ...REST,
                  children: layers(
                    background,
                    (id, first) => ({
                      id,
                      ...boxOf(of(id)),
                      rawData: skeletonChannels(first && opaque),
                    }),
                    skeletonShape(SHAPE, { width: W, height: H }),
                  ),
                  imageData: skeletonPicture(
                    await solidInBytes(rowsOf(composite)),
                  ),
                } as never,
                { psb },
              ),
              [{ name: 'Saved ☀', data: new Uint8Array(1) }],
            );
            expect(skeleton.length).toBeLessThan(full.length);
            const pixels = {
              depth,
              layers: drawn as ReadonlyMap<number, DeepPsdLayer>,
              composite,
              alphas: [alpha],
            };
            const before = await file(await deepenPsd(full, pixels));
            const after = await file(
              await deepenPsd(
                skeleton,
                { ...pixels, size: { width: W, height: H } },
                undefined,
                undefined,
                // Bands far smaller than the pictures.
                { band: 1, part: 100 },
              ),
            );
            expect(after.length).toBe(before.length);
            expect(after.findIndex((byte, k) => byte !== before[k])).toBe(-1);
          });
        }
      }
    }
  }

  it('must be given every pixel', async () => {
    const skeleton = writePsdUint8Array({
      ...SKELETON_SIZE,
      children: [],
      imageData: skeletonPicture(true),
    } as never);
    await expect(
      deepenPsd(skeleton, { depth: 16, size: { width: 5, height: 5 } }),
    ).rejects.toThrow(/must be given/);
  });

  it('takes ag-psd no memory for the document’s size or its layers’', () => {
    let largest = 0;
    const Real = Uint8Array;
    vi.stubGlobal(
      'Uint8Array',
      new Proxy(Real, {
        construct(target, args) {
          const made = Reflect.construct(target, args);
          if (typeof args[0] === 'number') {
            largest = Math.max(largest, made.byteLength);
          }
          return made;
        },
      }),
    );
    const size = 16_384;
    writePsdUint8Array({
      ...SKELETON_SIZE,
      children: Array.from({ length: 8 }, (_, k) => ({
        id: k + 1,
        name: `Layer ${k}`,
        left: 0,
        top: 0,
        right: size,
        bottom: size,
        rawData: skeletonChannels(false),
      })),
      imageData: skeletonPicture(true),
    } as never);
    expect(largest).toBeLessThan(64 * 1024);
  });
});
