import {
  type ExtrudeSettings,
  extrudeMap,
  extrudeTiles,
} from '../../filters/extrude';
import { hash } from '../../filters/hash';
import {
  extrudeMapOnGpu,
  extrudeTileBuffer,
  packTiles,
} from '../../layers/stylize/extrude-map';
import { extrudeTilesOnGpu } from '../../layers/stylize/extrude-tiles';
import { gpuDevice } from '../gpu/device';
import { BUFFER, MAP_READ } from '../gpu/flags';
import { closePicture, floatsOf, pictureOfFloats } from '../gpu/picture';

/*
 * Worker only. Extrude's map on the GPU (`layers/stylize/extrude-map.ts`)
 * against the painter's on the CPU (`extrudeMap`): the same code at every
 * pixel, for the settings given, on tiles colored by a hash (the map
 * reads only how high each rises). How long the GPU took is given too.
 */

export type ExtrudeMapCase = {
  width: number;
  height: number;
  settings: ExtrudeSettings;
  /** Leave the painter out (a size it takes seconds on): time the GPU only. */
  timeOnly?: boolean;
};

export type ExtrudeMapResult = {
  /** Pixels whose code differs from the painter's (null: not compared). */
  apart: number | null;
  /** The first that differs: where, the painter's code and the GPU's. */
  first?: [number, number, number, number];
  gpuMs: number;
};

const colorOf = (x: number, y: number): [number, number, number] => [
  hash(x, y, 1) * 255,
  hash(x, y, 2) * 255,
  // A few levels only: tiles of one height, painted in their order.
  Math.floor(hash(x, y, 3) * 4) * 60,
];

async function gpuMap(
  device: GPUDevice,
  { width, height, settings }: ExtrudeMapCase,
) {
  const tiles = extrudeTileBuffer(
    device,
    extrudeTiles(width, height, settings, colorOf),
  );
  const started = performance.now();
  const shows = extrudeMapOnGpu(device, width, height, settings, tiles);
  const read = device.createBuffer({
    size: shows.size,
    usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
  });
  const encoder = device.createCommandEncoder({ label: 'extrude map read' });
  encoder.copyBufferToBuffer(shows, 0, read, 0, shows.size);
  device.queue.submit([encoder.finish()]);
  await device.queue.onSubmittedWorkDone();
  const gpuMs = performance.now() - started;
  await read.mapAsync(MAP_READ);
  const map = new Uint32Array(read.getMappedRange().slice(0));
  read.destroy();
  shows.destroy();
  tiles.buffer.destroy();
  return { map, gpuMs };
}

export async function extrudeMapGate(
  cases: ExtrudeMapCase[],
): Promise<ExtrudeMapResult[]> {
  const device = await gpuDevice();
  const results: ExtrudeMapResult[] = [];
  for (const each of cases) {
    const { map, gpuMs } = await gpuMap(device, each);
    if (each.timeOnly) {
      results.push({ apart: null, gpuMs });
      continue;
    }
    const want = extrudeMap(
      each.width,
      each.height,
      each.settings,
      colorOf,
    ).map;
    let apart = 0;
    let first: ExtrudeMapResult['first'];
    for (let at = 0; at < want.length; at++) {
      if (want[at] === map[at]) continue;
      apart++;
      first ??= [
        at % each.width,
        Math.floor(at / each.width),
        want[at],
        map[at],
      ];
    }
    results.push({ apart, ...(first ? { first } : {}), gpuMs });
  }
  return results;
}

/*
 * Extrude's tiles on the GPU (`layers/stylize/extrude-tiles.ts`) against
 * the CPU's (`extrudeTiles` with `extrudeTileSums`): every tile's height
 * to the bit and its mean as a float, on pictures of 8-bit levels or of
 * any floats (above 1, below 0, fractions of a level).
 */

export type ExtrudeTilesCase = {
  width: number;
  height: number;
  settings: ExtrudeSettings;
  /** The picture's values: 8-bit levels, or any floats. */
  values: 'levels' | 'floats';
};

export type ExtrudeTilesResult = {
  /** Tiles whose height (or flatness) differs from the CPU's. */
  heights: number;
  /** Tiles whose mean differs from the CPU's. */
  means: number;
  /** The first tile apart: its index, the CPU's words and the GPU's. */
  first?: [number, number[], number[]];
};

/**
 * A tile's mean in levels as the GPU adds them: a level is the float
 * times 255 rounded to a float, a row adds its levels left to right, the
 * tile its rows top to bottom.
 */
export function extrudeTileSums(floats: Float32Array, width: number) {
  return (x: number, y: number, w: number, h: number) => {
    let r = 0;
    let g = 0;
    let b = 0;
    for (let j = y; j < y + h; j++) {
      let rowR = 0;
      let rowG = 0;
      let rowB = 0;
      for (let q = (j * width + x) * 4; q < (j * width + x + w) * 4; q += 4) {
        rowR += Math.fround(floats[q] * 255);
        rowG += Math.fround(floats[q + 1] * 255);
        rowB += Math.fround(floats[q + 2] * 255);
      }
      r += rowR;
      g += rowG;
      b += rowB;
    }
    const n = w * h;
    return [r / n, g / n, b / n] as [number, number, number];
  };
}

function pictureValues({ width, height, values }: ExtrudeTilesCase) {
  const floats = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const h = hash(x, y, 10 + c);
        floats[at + c] =
          values === 'levels'
            ? Math.floor(h * 256) / 255
            : (h * 2 - 0.25) * (hash(x, y, 20) < 0.1 ? 1e-6 : 1);
      }
      floats[at + 3] = 1;
    }
  }
  return floats;
}

async function readBuffer(device: GPUDevice, buffer: GPUBuffer) {
  const read = device.createBuffer({
    size: buffer.size,
    usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
  });
  const encoder = device.createCommandEncoder({ label: 'extrude tiles read' });
  encoder.copyBufferToBuffer(buffer, 0, read, 0, buffer.size);
  device.queue.submit([encoder.finish()]);
  await read.mapAsync(MAP_READ);
  const words = new Uint32Array(read.getMappedRange().slice(0));
  read.destroy();
  return words;
}

export async function extrudeTilesGate(
  cases: ExtrudeTilesCase[],
): Promise<ExtrudeTilesResult[]> {
  const device = await gpuDevice();
  const results: ExtrudeTilesResult[] = [];
  for (const each of cases) {
    const { width, height, settings } = each;
    const floats = pictureValues(each);
    const picture = pictureOfFloats(device, width, height, floats);
    const { tiles, means } = extrudeTilesOnGpu(device, picture, settings);
    const words = await readBuffer(device, tiles.buffer);
    const gotMeans = await floatsOf(device, means);
    tiles.buffer.destroy();
    closePicture(device, means);
    closePicture(device, picture);

    const cpu = extrudeTiles(
      width,
      height,
      settings,
      extrudeTileSums(floats, width),
    );
    const want = packTiles(cpu);
    const wantMeans = new Float32Array(gotMeans.length);
    cpu.colors.forEach((color, index) => {
      if (!color) return;
      for (let c = 0; c < 3; c++) wantMeans[index * 4 + c] = color[c] / 255;
    });
    const result: ExtrudeTilesResult = { heights: 0, means: 0 };
    const meanBits = new Uint32Array(wantMeans.buffer);
    const gotMeanBits = new Uint32Array(gotMeans.buffer);
    for (let k = 0; k < want.length / 4; k++) {
      const wanted = [...want.subarray(k * 4, k * 4 + 4)];
      const got = [...words.subarray(k * 4, k * 4 + 4)];
      const sameHeight = wanted.every((word, i) => word === got[i]);
      const sameMean = [0, 1, 2].every(
        (c) => meanBits[k * 4 + c] === gotMeanBits[k * 4 + c],
      );
      if (!sameHeight) result.heights++;
      if (!sameMean) result.means++;
      if (!(sameHeight && sameMean) && !result.first) {
        result.first = [
          k,
          [...wanted, ...meanBits.subarray(k * 4, k * 4 + 3)],
          [...got, ...gotMeanBits.subarray(k * 4, k * 4 + 3)],
        ];
      }
    }
    results.push(result);
  }
  return results;
}
