import type { Stroke } from '../../core/types';
import {
  brushesOn,
  type HealLimits,
  healedStrokes,
} from '../../layers/heal/gpu';
import { brushPages } from '../../layers/heal/plan';
import { EDGE } from '../../layers/heal/reach';
import { heal } from '../../layers/heal/spec';
import { clipBox, type PixelBox } from '../../retouch/pixels';
import { strokeBounds } from '../../retouch/strokes';
import { defaultsOf } from '../../schema';
import { createCanvas } from '../canvas';
import { gpuDevice } from '../gpu/device';
import {
  closePicture,
  floatsOf,
  type Picture,
  pictureOfBitmap,
  pictureOfFloats,
} from '../gpu/picture';
import { strokeCoverage } from '../strokes/retouch';
import { forgetStrokeDrawings } from '../strokes/stroke-cache';
import { backgroundOf, pictureOfBytes, subjectOf } from './bench-composite';
import { pictureOf } from './bench-pictures';
import { watchSubmits } from './bench-submits';

/*
 * Worker only. The healing brush's strokes asked of the GPU many at once
 * (`layers/heal/gpu.ts`), held to each asked alone with everything round
 * it read, float for float: what gpu-retouch.spec.ts runs by name
 * (`bench-gates.ts`).
 */

/** A picture strokes heal, by name. */
type Drawn = 'photo' | 'subject' | 'one color' | 'alike past reach';

type HealsCase = {
  width: number;
  height: number;
  picture: Drawn;
  /** `heal`'s settings, its strokes at least. */
  given: { strokes: Stroke[] } & Record<string, unknown>;
  limits: HealLimits[];
};

/** Grain the same `across` px to the right, and nowhere else: past where a spot looks. */
function repeated(width: number, height: number, across: number) {
  const floats = new Float32Array(width * height * 4);
  let seed = 7;
  for (let y = 0; y < height; y++) {
    const row: number[] = [];
    for (let x = 0; x < width; x++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      row.push(
        x < across ? 0.3 + 0.4 * ((seed >> 8) / 2 ** 23) : row[x - across],
      );
      floats.fill(row[x], (y * width + x) * 4, (y * width + x) * 4 + 3);
      floats[(y * width + x) * 4 + 3] = 1;
    }
  }
  return floats;
}

function drawnPicture(
  device: GPUDevice,
  { width, height, picture, given }: HealsCase,
): Picture {
  if (picture === 'photo') {
    return pictureOfBytes(device, pictureOf(width, height));
  }
  if (picture === 'subject') {
    const bitmap = subjectOf(width, height);
    const made = pictureOfBytes(device, bitmap);
    bitmap.close();
    return made;
  }
  if (picture === 'one color') {
    const floats = new Float32Array(width * height * 4).fill(0.4);
    return pictureOfFloats(device, width, height, floats);
  }
  // The farthest place looked at is 3.2 brushes and their rings away.
  const brush = (given.strokes[0].size / 100) * Math.min(width, height);
  const reach = brush + Math.max(3, Math.round(brush * 0.35));
  const across = Math.round(3.2 * reach);
  return pictureOfFloats(
    device,
    width,
    height,
    repeated(width, height, across),
  );
}

/** How many floats of `a` have other bits than `b`'s. */
function bitsApart(a: Float32Array, b: Float32Array) {
  const [one, other] = [a, b].map((floats) => new Uint32Array(floats.buffer));
  let count = 0;
  for (let i = 0; i < one.length; i++) if (one[i] !== other[i]) count++;
  return count;
}

/** How many floats each of `limits` paints otherwise than each stroke asked alone, everything round it read; how many that paints; and how often each reads the GPU. */
async function healsAlike(given: HealsCase) {
  const { width, height, limits } = given;
  const device = await gpuDevice();
  const input = drawnPicture(device, given);
  const bitmap = backgroundOf(width, height, 'clean');
  const under = pictureOfBytes(device, bitmap);
  bitmap.close();
  const props = { ...defaultsOf(heal.props), ...given.given };
  const painted = async (within: HealLimits) => {
    forgetStrokeDrawings();
    const watch = watchSubmits(device);
    const made = await healedStrokes(input, props, { device, under }, within);
    const { reads, readBytes } = await watch.stop();
    const floats = await floatsOf(device, made);
    closePicture(device, made);
    return { floats, reads, readBytes };
  };
  try {
    const alone = await painted({ bytes: 1, samples: false });
    const each = [];
    for (const within of limits) {
      const { floats, reads, readBytes } = await painted(within);
      each.push({ apart: bitsApart(floats, alone.floats), reads, readBytes });
    }
    return {
      painted: alone.floats.reduce(
        (sum, v, i) => sum + (i % 4 === 3 && v ? 1 : 0),
        0,
      ),
      alone: { reads: alone.reads, readBytes: alone.readBytes },
      each,
    };
  } finally {
    forgetStrokeDrawings();
    closePicture(device, input);
    closePicture(device, under);
  }
}

/** Every alpha there is, on a canvas of its own. */
function everyAlpha(): OffscreenCanvas {
  const [canvas, context] = createCanvas(256, 4);
  const image = context.createImageData(256, 4);
  for (let i = 0; i < 1024; i++) image.data[i * 4 + 3] = i % 256;
  context.putImageData(image, 0, 0);
  return canvas;
}

const alphaBytes = (canvas: OffscreenCanvas, box: PixelBox) => {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available.');
  const { data } = context.getImageData(box.x, box.y, box.width, box.height);
  return data.filter((_, i) => i % 4 === 3);
};

/** Pixels of brushes side by side on a page whose alpha, read off its canvas and off the GPU, isn't what the brush alone gives. */
async function brushPageCheck() {
  const device = await gpuDevice();
  const [width, height] = [2000, 1500];
  const strokes = Array.from({ length: 60 }, (_, k) => ({
    erase: false,
    size: 0.2 + ((k * 37) % 80) / 10,
    soft: (k * 13) % 101,
    points: [0.3 + (k % 7) / 17, 0.4 + (k % 5) / 13],
  }));
  const boxes = strokes.map(
    (stroke) =>
      clipBox(
        strokeBounds(stroke, width, height, EDGE),
        width,
        height,
      ) as PixelBox,
  );
  const drawn = (i: number) =>
    i
      ? strokeCoverage(strokes[i - 1], boxes[i - 1], width, height)
      : everyAlpha();
  const sizes = [{ width: 256, height: 4 }, ...boxes];
  const [page, ...more] = brushPages(sizes, Number.POSITIVE_INFINITY);
  if (more.length) throw new Error('More than a page.');
  const canvas = brushesOn(page, drawn);
  const onGpu = pictureOfBitmap(device, canvas);
  const bytes = alphaBytes(canvas, { x: 0, y: 0, ...page });
  const floats = await floatsOf(device, onGpu);
  closePicture(device, onGpu);
  const apart = { pixels: 0, bytes: 0, floats: 0 };
  for (const [i, { width: w, height: h }] of sizes.entries()) {
    const own = drawn(i);
    const ownOnGpu = pictureOfBitmap(device, own);
    const ownBytes = alphaBytes(own, { x: 0, y: 0, width: w, height: h });
    const ownFloats = await floatsOf(device, ownOnGpu);
    closePicture(device, ownOnGpu);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const at = (y + page.at[i].y) * page.width + x + page.at[i].x;
        const alone = y * w + x;
        apart.pixels++;
        if (bytes[at] !== ownBytes[alone]) apart.bytes++;
        if (floats[at * 4 + 3] !== ownFloats[alone * 4 + 3]) apart.floats++;
      }
    }
  }
  return apart;
}

/** The healing brush's hooks, by name, for `bench-gates.ts`. */
export const SPOT_GATES = {
  'heals-alike': healsAlike,
  'brush-page-check': brushPageCheck,
};
