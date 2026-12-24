import { layerSpecs } from '../layers';
import { layerSchema } from '../layers/define';
import { fillEdgesOf, warpedEdges } from '../layers/panorama/edges-gpu';
import { panoramaTiles } from '../layers/panorama/gpu';
import {
  inpaintParallel,
  matchParallel,
} from '../retouch/patch-match-parallel';
import { normalizeProps } from '../schema';
import { boundaryWarp } from '../stack/boundary-warp';
import { panoramaBytes } from '../stack/budget';
import {
  type FillCut,
  filledInPieces,
  filledParallel,
} from '../stack/fill-edges';
import { type CompositeLayers, pictureOfBytes } from './bench-composite';
import { duskSky } from './bench-fill';
import { meterDevice } from './bench-memory';
import {
  bitsApart,
  contextOf,
  emptyOf,
  type Floats,
  isClear,
  type Props,
  pastBudget,
  turnedShot,
} from './bench-merge';
import { OTHER_PHOTO, shownApart } from './bench-pictures';
import { timeRuns } from './bench-timing';
import { gpuDevice } from './gpu/device';
import { BUFFER } from './gpu/flags';
import {
  closePicture,
  copyOfPicture,
  emptyPool,
  floatsOf,
  type Picture,
  pictureOfFloats,
} from './gpu/picture';
import { closeTiled, floatsOfTiled } from './gpu/tiles';
import { keepMemoryBudget, memoryBudget } from './memory-budget';

/*
 * Worker only. A panorama's edge on the GPU (`layers/panorama/edges-gpu.ts`)
 * past what every merge is checked for (`bench-merge.ts`: against the
 * CPU's, in tiles and past the budget): a long line's places, the fill
 * against its reference bit for bit, whole and in pieces, and what the
 * edge reads off the GPU and holds there.
 */

/**
 * A long picture's edge warped on the GPU against the CPU
 * (`panorama stripes <how far>`): stripes a pixel wide, black and white,
 * across 8,000 px, its edges bowed, so a place 1/4096 of a pixel off at
 * the far end shows.
 */
export async function exactStripes(): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const [width, height] = [8000, 96];
  const data = new Float32Array(width * height * 4);
  /** How far in the edge is, `depth` at the ends of a line and none in its middle. */
  const bow = (at: number, length: number, depth: number) =>
    depth * ((2 * at) / (length - 1) - 1) ** 2;
  for (let y = 0; y < height; y++) {
    const side = bow(y, height, 0.12 * width);
    for (let x = 0; x < width; x++) {
      const top = bow(x, width, 0.2 * height);
      if (x < side || x > width - 1 - side * 0.7) continue;
      if (y < top || y > height - 1 - top) continue;
      const v = (x + y) % 2;
      data.set([v, 1 - v, v, 1], (y * width + x) * 4);
    }
  }
  const out: Record<string, number> = {};
  for (const amount of [60, 100]) {
    const warped = await warpedEdges(
      device,
      pictureOfFloats(device, width, height, data),
      amount / 100,
    );
    const gpu = await floatsOf(device, warped);
    closePicture(device, warped);
    const levels = { data: data.map((v) => v * 255), width, height };
    const exact = boundaryWarp(levels, amount / 100).data.map((v) => v / 255);
    out[`panorama stripes ${amount}`] = shownApart(gpu, exact);
  }
  return out;
}

/** `picture` filled in two pieces where `FILL_CUT` fills it whole: each three quarters of it, as 48 MP are of two 45 MP shots' 64. */
const inTwo = ({
  width,
  height,
}: Pick<Floats, 'width' | 'height'>): FillCut => ({
  whole: Math.floor((width * height * 3) / 4),
  round: Math.floor(width / 11),
});

/** `picture` filled in pieces by the reference but each taking patches from all of its area, an earlier piece's rim (`stack/fill-edges.ts`) too. */
const withRims = (picture: Floats, cut: FillCut) =>
  filledInPieces(
    picture,
    ({ data, width, height }, hole) =>
      inpaintParallel(data, width, height, hole),
    cut,
    matchParallel,
  );

/**
 * Fill Edges and what a panorama's edge holds, on a turned camera's shots.
 * For each case that fills (`n`), in floats whose bits differ: the fill
 * against its reference on the CPU, given the very floats
 * (`filledParallel`), whole (`filled n`) and in pieces
 * (`filled in pieces n`), and in pieces past the budget against in memory
 * (`spilled in pieces n`); the floats changed as each piece leaves out the
 * rim of what is filled beside it (`rims left out n`); the colors changed
 * where there was picture (`kept n`), and the pixels left see-through
 * (`see-through n`), as in a picture with nothing clear but some of it
 * see-through (`see-through alone`, `kept alone`); and on a dusk sky, whole
 * and in pieces, the fill against its reference (`filled dusk sky …`), the
 * floats bringing it to the sky round it changed (`matched dusk sky …`)
 * and those the rims did (`rims left out dusk sky`). Warped and cropped
 * past one texture a side, in levels from one that fits (`past one
 * texture`, and past the budget). And on shots twice the size (`pixels
 * stitched`): what is read off the GPU once it is stitched, a share of the
 * picture (`read back: …`), and the most the GPU held, a share of what the
 * budget is told it holds (`held: …`, `panoramaBytes`), when that is all
 * the budget there is.
 */
export async function parityPanoramaEdges(
  width: number,
  height: number,
  layers: CompositeLayers,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  const shotsAt = (w: number, h: number) => {
    const [input, other] = [false, true].map((last) => {
      const bitmap = turnedShot(w, h, last);
      const picture = pictureOfBytes(device, bitmap);
      bitmap.close();
      return picture;
    });
    return {
      input,
      other,
      close: () => {
        for (const picture of [input, other]) closePicture(device, picture);
      },
    };
  };
  const propsOf = (given: Props) =>
    layers.props('panorama', {
      photos: [OTHER_PHOTO],
      layout: 'cylindrical',
      ...given,
    });
  /** The panorama's floats, made whole or in pieces. */
  const madeOf = async (
    shots: { input: Picture; other: Picture },
    props: Props,
    cut?: FillCut,
  ): Promise<Floats> => {
    const tiled = await panoramaTiles(
      shots.input,
      props as never,
      contextOf(device, shots.other, 1),
      { cut },
    );
    const { width, height } = tiled;
    const data = await floatsOfTiled(device, tiled);
    closeTiled(device, tiled);
    return { data, width, height };
  };
  /** Colors changed where `before` had picture, and pixels not opaque. */
  const lookedAt = (filled: Float32Array, before: Float32Array) => {
    const colors = (data: Float32Array) =>
      data.map((v, i) => (i % 4 === 3 || isClear(before, i >> 2) ? 0 : v));
    let through = 0;
    for (let i = 3; i < filled.length; i += 4) if (filled[i] !== 1) through++;
    return { kept: bitsApart(colors(filled), colors(before)), through };
  };
  const small = shotsAt(width, height);
  try {
    for (const [n, given] of [{}, { boundaryWarp: 50 }].entries()) {
      const props = propsOf({ ...given, fillEdges: true });
      const before = await madeOf(small, { ...props, fillEdges: false });
      out[`empty ${n}`] = emptyOf(before);
      const whole = await madeOf(small, props);
      out[`filled ${n}`] = bitsApart(whole.data, filledParallel(before));
      const looked = lookedAt(whole.data, before.data);
      out[`kept ${n}`] = looked.kept;
      out[`see-through ${n}`] = looked.through;
      const cut = inTwo(before);
      const pieces = await madeOf(small, props, cut);
      const want = filledParallel(before, cut);
      out[`filled in pieces ${n}`] = bitsApart(pieces.data, want);
      out[`rims left out ${n}`] = bitsApart(want, withRims(before, cut));
      const spilled = await pastBudget(() => madeOf(small, props, cut));
      out[`spilled in pieces ${n}`] = bitsApart(spilled.data, pieces.data);
    }
    // Past one texture a side its edge is warped and cropped on the CPU.
    const props = propsOf({ boundaryWarp: 60, crop: true });
    const one = await madeOf(small, props);
    const past = () =>
      withSide(device, one.width - 1, () => madeOf(small, props));
    for (const [name, made] of [
      ['past one texture', await past()],
      ['past one texture, spilled', await pastBudget(past)],
    ] as const) {
      out[name] =
        made.width === one.width && made.height === one.height
          ? shownApart(made.data, one.data)
          : Number.NaN;
    }
  } finally {
    small.close();
  }
  // Half there round its edge, none of it clear.
  const [w, h] = [64, 48];
  const edged = new Float32Array(w * h * 4);
  for (let p = 0; p < w * h; p++) {
    const [x, y] = [p % w, Math.floor(p / w)];
    const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
    edged.set([x / w, 1.5, y / h, edge < 2 ? 0.55 + edge * 0.2 : 1], p * 4);
  }
  const alone = pictureOfFloats(device, w, h, edged);
  await fillEdgesOf(device, alone);
  const looked = lookedAt(await floatsOf(device, alone), edged);
  closePicture(device, alone);
  out['kept alone'] = looked.kept;
  out['see-through alone'] = looked.through;

  // A dusk sky, which the fill is brought to: its reference's floats, and
  // those bringing it there changed.
  const sky = { data: duskSky(w * 5, h * 4), width: w * 5, height: h * 4 };
  for (const [name, cut] of [['whole'], ['in pieces', inTwo(sky)]] as [
    string,
    FillCut?,
  ][]) {
    const picture = pictureOfFloats(device, sky.width, sky.height, sky.data);
    await fillEdgesOf(device, picture, cut);
    const want = filledParallel(sky, cut);
    out[`filled dusk sky ${name}`] = bitsApart(
      await floatsOf(device, picture),
      want,
    );
    closePicture(device, picture);
    const before = filledInPieces(
      sky,
      ({ data, width, height }, hole, avoid) =>
        inpaintParallel(data, width, height, hole, { avoid, match: false }),
      cut,
    );
    out[`matched dusk sky ${name}`] = bitsApart(want, before);
    if (cut) {
      out['rims left out dusk sky'] = bitsApart(want, withRims(sky, cut));
    }
  }

  const large = shotsAt(width * 2, height * 2);
  const budget = memoryBudget();
  try {
    const size = await madeOf(large, propsOf({}));
    const pixels = size.width * size.height;
    out['pixels stitched'] = pixels;
    for (const [name, given, cut] of [
      ['warp', { boundaryWarp: 60 }],
      ['warp and crop', { boundaryWarp: 60, crop: true }],
      ['fill', { fillEdges: true }],
      ['fill in pieces', { fillEdges: true }, inTwo(size)],
      ['warp and fill', { boundaryWarp: 50, fillEdges: true }],
    ] as [string, Props, FillCut?][]) {
      const told = panoramaBytes([large.input, large.other], size, {
        warp: Boolean(given.boundaryWarp),
        fill: Boolean(given.fillEdges),
        cut,
      });
      emptyPool();
      await device.queue.onSubmittedWorkDone();
      const meter = meterDevice(device);
      const read = readAfter(device);
      keepMemoryBudget(told);
      try {
        const tiled = await panoramaTiles(
          large.input,
          propsOf(given) as never,
          {
            ...contextOf(device, large.other, 1),
            // Told once it is stitched, before its edge is touched.
            status: (words) => {
              if (words.includes('edges')) read.start();
            },
          },
          { cut },
        );
        closeTiled(device, tiled);
      } finally {
        keepMemoryBudget(budget);
        read.stop();
        meter.stop();
      }
      out[`read back: ${name}`] = read.bytes() / (pixels * 16);
      out[`held: ${name}`] = meter.read().peakBytes / told;
    }
  } finally {
    large.close();
  }
  return out;
}

/** `work` on `device` as one whose textures hold `side` px a side. */
async function withSide<T>(
  device: GPUDevice,
  side: number,
  work: () => Promise<T>,
): Promise<T> {
  const { limits } = device;
  Object.defineProperty(device, 'limits', {
    configurable: true,
    value: new Proxy(limits, {
      get: (_, name) =>
        name === 'maxTextureDimension2D'
          ? side
          : limits[name as keyof GPUSupportedLimits],
    }),
  });
  try {
    return await work();
  } finally {
    delete (device as { limits?: unknown }).limits;
  }
}

/** Counts the bytes read off `device` from `start` on, by the buffers made to read them through. */
function readAfter(device: GPUDevice) {
  const { createBuffer } = device;
  let counting = false;
  let bytes = 0;
  device.createBuffer = (descriptor) => {
    if (counting && descriptor.usage & BUFFER.MAP_READ) {
      bytes += descriptor.size;
    }
    return createBuffer.call(device, descriptor);
  };
  return {
    start: () => {
      counting = true;
    },
    stop: () => {
      device.createBuffer = createBuffer;
    },
    bytes: () => bytes,
  };
}

/**
 * Fill Edges in two pieces (`inTwo`) timed alone, on a turned camera's two
 * shots of `width` × `height`: stitched once, a copy of it filled each run.
 * What gpu-fill-times.spec.ts runs, by name (`bench-gates.ts`).
 */
export async function panoramaFillTimes({
  width,
  height,
  runs,
}: {
  width: number;
  height: number;
  runs: number;
}) {
  const device = await gpuDevice();
  const [input, other] = [false, true].map((last) => {
    const bitmap = turnedShot(width, height, last);
    const picture = pictureOfBytes(device, bitmap);
    bitmap.close();
    return picture;
  });
  const stitched = await panoramaTiles(
    input,
    normalizeProps(layerSchema(layerSpecs.panorama), {
      photos: [OTHER_PHOTO],
      layout: 'cylindrical',
    }) as never,
    contextOf(device, other, 1),
  );
  for (const picture of [input, other]) closePicture(device, picture);
  const [{ picture }] = stitched.tiles;
  const cut = inTwo(picture);
  // Copied before the clock starts: each run fills its own.
  const copies: Picture[] = [];
  const copied = async () => {
    copies.push(copyOfPicture(device, picture));
    await device.queue.onSubmittedWorkDone();
  };
  try {
    await copied();
    const timing = await timeRuns(
      async () => {
        const [copy] = copies;
        await fillEdgesOf(device, copy, cut);
        await device.queue.onSubmittedWorkDone();
        return copy;
      },
      {
        runs,
        after: async (copy) => {
          closePicture(device, copy);
          copies.length = 0;
          await copied();
        },
      },
    );
    return { width: picture.width, height: picture.height, cut, timing };
  } finally {
    for (const each of [picture, ...copies]) closePicture(device, each);
  }
}
