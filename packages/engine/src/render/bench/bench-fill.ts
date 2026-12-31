import {
  holeIn,
  inpaintParallel,
  sampledBox,
} from '../../retouch/patch-match-parallel';
import { boundsOf } from '../../retouch/pixels';
import { gpuDevice } from '../gpu/device';
import { gpuFill } from '../gpu/patch-match';
import {
  closePicture,
  floatsOf,
  pictureOfBitmap,
  pictureOfFloats,
} from '../gpu/picture';
import { bitsApart } from './bench-merge';
import { pictureOf } from './bench-pictures';

/*
 * Worker only. The content-aware fill on the GPU (`gpu/patch-match.ts`)
 * against its reference on the CPU (`inpaintParallel`), on the same floats
 * and the same hole: how many of the hole's floats differ by a bit.
 */

/**
 * A dusk sky, its light climbing a third of a level a pixel, the clear a
 * panorama leaves along its top (alpha 0): a fill steps from it, and is
 * brought to it (`retouch/fill-match.ts`).
 */
export function duskSky(width: number, height: number): Float32Array {
  const data = new Float32Array(width * height * 4);
  let state = 12345;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      state = (Math.imul(state, 1103515245) + 12345) >>> 0;
      if (y < height * 0.2 * Math.min(1, (1 - x / width) * 3)) continue;
      const n = (state / 2 ** 32 - 0.5) * 3 + y / 3;
      data.set(
        [(40 + n) / 255, (60 + n * 0.8) / 255, (150 + n * 0.5) / 255, 1],
        (y * width + x) * 4,
      );
    }
  }
  return data;
}

/** Whether a pixel is filled, by its place (0–1). */
type Hole = (x: number, y: number) => boolean;

/** The corners a picture straightened by `degrees` leaves empty, on a `width` × `height` canvas grown to hold it. */
function cornersOf(degrees: number, width: number, height: number): Hole {
  const turn = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  // The picture inside: 3:2, as large as fits turned.
  const across = Math.min(
    width / (3 * cos + 2 * sin),
    height / (3 * sin + 2 * cos),
  );
  return (x, y) => {
    const [dx, dy] = [(x - 0.5) * width, (y - 0.5) * height];
    return (
      Math.abs(dx * cos + dy * sin) > across * 1.5 ||
      Math.abs(-dx * sin + dy * cos) > across
    );
  };
}

const ellipse =
  (w: number, h: number): Hole =>
  (x, y) =>
    ((x - 0.5) / w) ** 2 + ((y - 0.5) / h) ** 2 < 0.25;

/**
 * `fill name`: the floats of each hole that differ, 0 when the GPU's fill
 * is the reference's; `matched name`: those the reference changed bringing
 * the fill to what is round it.
 */
export async function parityFill(
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const photo = pictureOfBitmap(device, pictureOf(width, height));
  // Past white and below black too, and see-through at one side.
  const scene = (await floatsOf(device, photo)).map((v, i) =>
    i % 4 === 3 ? (i % (width * 4) < width / 4 ? 0.5 : 1) : v * 1.3 - 0.1,
  );
  closePicture(device, photo);
  const dusk = duskSky(width, height);
  const inClear: Hole = (x, y) =>
    dusk[(Math.floor(y * height) * width + Math.floor(x * width)) * 4 + 3] ===
    0;
  const cases: Record<
    string,
    { hole: Hole; from?: Hole; floats?: Float32Array }
  > = {
    'large hole': { hole: ellipse(0.4, 0.5) },
    'corners at 11.25°': { hole: cornersOf(11.25, width, height) },
    'corners at 45°': { hole: cornersOf(45, width, height) },
    'from one side': { hole: ellipse(0.4, 0.5), from: (x) => x < 0.25 },
    'nothing to sample': { hole: ellipse(0.79, 0.79), from: () => false },
    'dusk sky': { hole: inClear, floats: dusk },
  };
  const out: Record<string, number> = {};
  for (const [name, each] of Object.entries(cases)) {
    const { hole: inHole, from, floats = scene } = each;
    const marked = (test: Hole) =>
      Uint8Array.from({ length: width * height }, (_, i) =>
        test(
          ((i % width) + 0.5) / width,
          (Math.floor(i / width) + 0.5) / height,
        )
          ? 1
          : 0,
      );
    const hole = marked(inHole);
    const avoid = from && marked((x, y) => !from(x, y));
    const box = boundsOf(hole, width, height);
    if (!box) throw new Error(`"${name}" has no hole.`);
    const area = pictureOfFloats(device, width, height, floats);
    const part = gpuFill(
      device,
      area,
      box,
      holeIn(hole, width, box),
      avoid,
      sampledBox(avoid, width, height),
      3,
    );
    const got = new Uint32Array((await floatsOf(device, part)).buffer);
    closePicture(device, part);
    closePicture(device, area);
    const want = new Uint32Array(
      inpaintParallel(floats, width, height, hole, { seed: 3, avoid }).buffer,
    );
    let apart = 0;
    let filled = 0;
    for (let y = 0; y < box.height; y++) {
      for (let x = 0; x < box.width; x++) {
        const at = (y + box.y) * width + x + box.x;
        if (!hole[at]) continue;
        filled++;
        for (let c = 0; c < 4; c++) {
          if (got[(y * box.width + x) * 4 + c] !== want[at * 4 + c]) apart++;
        }
      }
    }
    out[`fill ${name}`] = apart;
    out[`filled ${name}`] = filled / (width * height);
    if (floats === scene) continue;
    const before = inpaintParallel(floats, width, height, hole, {
      seed: 3,
      avoid,
      match: false,
    });
    out[`matched ${name}`] = bitsApart(new Float32Array(want.buffer), before);
  }
  return out;
}
