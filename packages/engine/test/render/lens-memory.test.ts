import { afterEach, describe, expect, it } from 'vitest';
import { BOKEH_STYLES } from '../../src/filters/aperture';
import {
  type Lens,
  lensByDepthPicture,
  lensPicture,
  takePixels,
} from '../../src/render/gpu/aperture';
import {
  forgetKeptDrawings,
  keptDrawingBytes,
} from '../../src/render/gpu/paint/kept-drawings';
import { flowsWorked, pathBlurPicture } from '../../src/render/gpu/path-blur';
import {
  closePicture,
  emptyPool,
  type Picture,
  pooledPictureBytes,
} from '../../src/render/gpu/picture';
import { workingBytes } from '../../src/render/memory-budget';

/*
 * What the lens and path blurs hold (`gpu/aperture.ts`, `gpu/path-blur.ts`)
 * at 24 MP besides their input and result, on a stand-in device that counts
 * what is made: a picture's worth, two by depth; counted in the memory
 * budget while they are made, and let go when they are done or fail. What
 * they work out is held on a real device (gpu-lens.spec.ts).
 */

const SIZE = { width: 6000, height: 4000 };
const PICTURE = SIZE.width * SIZE.height * 16;

type Fake = { size: number; destroyed: boolean };

/** A device that counts; `fails` makes its nth pass throw. */
function standIn(fails = Number.POSITIVE_INFINITY) {
  const buffers: Fake[] = [];
  const seen = { textures: 0, untold: 0, passes: 0 };
  /** Bytes held that no part of the budget counts: more than the result's is too many. */
  const untold = () =>
    seen.textures +
    buffers.reduce(
      (sum, { size, destroyed }) => sum + (destroyed ? 0 : size),
      0,
    ) -
    workingBytes() -
    pooledPictureBytes() -
    keptDrawingBytes();
  const device = {
    limits: {
      maxTextureDimension2D: 16384,
      maxBufferSize: 2 ** 31,
      maxStorageBufferBindingSize: 2 ** 31 - 4,
    },
    queue: {
      writeBuffer() {},
      writeTexture() {},
      submit() {},
    },
    createBuffer: ({ size }: { size: number }) => {
      const made: Fake = { size, destroyed: false };
      buffers.push(made);
      return Object.assign(made, {
        destroy() {
          made.destroyed = true;
        },
        mapAsync: async () => {},
        getMappedRange: () => new ArrayBuffer(size),
        unmap() {},
      });
    },
    createTexture: ({ size: [width, height] }: { size: number[] }) => {
      seen.textures += width * height * 16;
      return {
        width,
        height,
        format: 'rgba32float',
        createView: () => ({}),
        destroy() {},
      };
    },
    createShaderModule: () => ({}),
    createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }),
    createBindGroup: () => {
      seen.untold = Math.max(seen.untold, untold());
      seen.passes++;
      if (seen.passes === fails) throw new Error('refused');
      return {};
    },
    createCommandEncoder: () => ({
      beginRenderPass: () => ({ end() {} }),
      beginComputePass: () => ({
        setPipeline() {},
        setBindGroup() {},
        dispatchWorkgroups() {},
        end() {},
      }),
      copyTextureToTexture() {},
      copyBufferToBuffer() {},
      clearBuffer() {},
      finish: () => ({}),
    }),
  } as unknown as GPUDevice;
  /** Buffers made and not let go. */
  const left = () => buffers.filter(({ destroyed }) => !destroyed).length;
  const input = {
    ...SIZE,
    texture: { ...SIZE, format: 'rgba32float', createView: () => ({}) },
  } as unknown as Picture;
  return { device, seen, left, input };
}

const lens = (radius: number, more: Partial<Lens> = {}): Lens => ({
  radius,
  scale: 1,
  highlights: 30,
  highlightLevel: 230,
  iris: { blades: 6, curvature: 0, rotation: 0, bokeh: 'plain' },
  ...more,
});
const DEPTH = { width: 777, height: 518, data: new Float32Array(777 * 518) };
const FOCAL = { focus: 0, range: 10, fade: 40 };
const PATH = [
  {
    closed: false,
    points: [
      { x: 0.1, y: 0.2 },
      { x: 0.9, y: 0.7 },
    ],
  },
];
/** Radii each way: gathered from the picture, from copies half as large, from ever smaller ones; 200% of the shorter side. */
const RADII = [0.7, 3, 8, 8.01, 24, 32, 33, 145, 8000];

type Blur = (device: GPUDevice, input: Picture) => Promise<Picture>;

afterEach(() => {
  takePixels(null);
  forgetKeptDrawings();
  emptyPool();
});

/** Runs `blur`; what it held besides its result, and what is left of it. */
async function held(blur: Blur) {
  const { device, seen, left, input } = standIn();
  const out = await blur(device, input);
  expect(out).not.toBe(input);
  expect(out).toMatchObject(SIZE);
  expect(workingBytes()).toBe(0);
  const bytes = seen.textures - PICTURE;
  closePicture(device, out);
  return { bytes, untold: seen.untold, left: left() };
}

describe('what a lens blur holds at 24 MP', () => {
  for (const taking of ['shared', 'direct'] as const) {
    it(`is a picture at the most, counted and let go: ${taking}`, async () => {
      for (const radius of RADII) {
        for (const bokeh of BOKEH_STYLES) {
          takePixels(taking);
          const { iris } = lens(radius);
          const of = lens(radius, { iris: { ...iris, bokeh } });
          const { bytes, untold, left } = await held((device, input) =>
            lensPicture(device, input, of),
          );
          emptyPool();
          const name = `${bokeh}, ${radius} px`;
          expect(bytes, name).toBeLessThanOrEqual(PICTURE);
          expect(untold, name).toBeLessThanOrEqual(PICTURE);
          expect(left, name).toBe(0);
        }
      }
    });

    it(`is two pictures at the most by depth: ${taking}`, async () => {
      for (const radius of RADII) {
        takePixels(taking);
        const { bytes, untold, left } = await held((device, input) =>
          lensByDepthPicture(device, input, lens(radius), DEPTH, FOCAL),
        );
        emptyPool();
        expect(bytes, `${radius} px`).toBeLessThanOrEqual(2 * PICTURE);
        expect(untold, `${radius} px`).toBeLessThanOrEqual(PICTURE);
        expect(left, `${radius} px`).toBe(0);
      }
    });
  }

  it('is nothing where it leaves the picture as it is', async () => {
    const { device, seen, input } = standIn();
    expect(await lensPicture(device, input, lens(0.4))).toBe(input);
    // On a preview the highlights bloom all the same.
    const preview = lens(0.4, { scale: 0.34 });
    expect(await lensPicture(device, input, preview)).not.toBe(input);
    expect(seen.passes).toBeGreaterThan(0);
  });
});

describe('what a path blur holds at 24 MP', () => {
  it('is its flow, kept for the next', async () => {
    const { device, seen, left, input } = standIn();
    const before = flowsWorked();
    for (const distance of [120, 300]) {
      closePicture(
        device,
        await pathBlurPicture(device, input, PATH, distance, true),
      );
    }
    expect(flowsWorked() - before).toBe(1);
    // The flow, its copy kept, and a copy handed out: 6 MB each.
    expect(seen.textures - PICTURE).toBeLessThan(20e6);
    expect(seen.untold).toBeLessThanOrEqual(PICTURE);
    expect(workingBytes()).toBe(0);
    // The kept flow's box is still being measured.
    await new Promise((done) => setTimeout(done, 0));
    expect(left()).toBe(0);
  });
});

describe('a blur that fails', () => {
  it('leaves nothing held', async () => {
    const blurs: Record<string, Blur> = {
      lens: (device, input) => lensPicture(device, input, lens(145)),
      depth: (device, input) =>
        lensByDepthPicture(device, input, lens(33), DEPTH, FOCAL),
      path: (device, input) => pathBlurPicture(device, input, PATH, 50, false),
    };
    for (const [name, blur] of Object.entries(blurs)) {
      for (let nth = 1; ; nth++) {
        const { device, seen, left, input } = standIn(nth);
        const made = await blur(device, input).catch((error) => {
          expect(String(error)).toContain('refused');
          return null;
        });
        await new Promise((done) => setTimeout(done, 0));
        expect(workingBytes(), `${name}, pass ${nth}`).toBe(0);
        forgetKeptDrawings();
        emptyPool();
        if (seen.passes < nth) {
          expect(made).not.toBeNull();
          break;
        }
        // What measures a kept flow's box may fail unheard: the blur is made.
        if (!made) expect(left(), `${name}, pass ${nth}`).toBe(0);
      }
    }
  });
});
