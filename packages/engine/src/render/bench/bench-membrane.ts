import { healPatch } from '../../retouch/membrane';
import { gpuDevice } from '../gpu/device';
import { healedPicture, healOnGpu } from '../gpu/membrane';
import { bitsTexture } from '../gpu/paint/retouch';
import { closePicture, floatsOf, pictureOfFloats } from '../gpu/picture';
import { watchSubmits } from './bench-submits';

/*
 * Worker only. The membrane on the GPU (`gpu/membrane.ts`), the function
 * itself before a small box or a small GPU is left to the CPU, held to
 * `healPatch` on the same floats: what gpu-retouch.spec.ts runs by name
 * (`bench-gates.ts`).
 */

/** Where a copy goes in a box, by name: 1 in the hole. */
const HOLES: Record<
  string,
  (x: number, y: number, width: number, height: number) => boolean
> = {
  ellipse: (x, y, w, h) =>
    ((x + 0.5 - w / 2) / (w / 2 - 2)) ** 2 +
      ((y + 0.5 - h / 2) / (h / 2 - 2)) ** 2 <
    1,
  rect: (x, y, w, h) => x > 1 && y > 1 && x < w - 2 && y < h - 2,
  // A brush drawn across, bent.
  stroke: (x, y, w, h) =>
    x > w * 0.08 &&
    x < w * 0.92 &&
    Math.abs(y - h * (0.5 + 0.3 * Math.sin((x / w) * 5))) < h * 0.08,
  // Cut by the picture's corner: nothing round it left and above.
  corner: (x, y, w, h) => x < w * 0.7 && y < h * 0.6,
  // The picture on one side alone.
  side: (x) => x > 1,
  most: (x, y) => x + y > 0,
  all: () => true,
  pixel: (x, y, w, h) => x === w >> 1 && y === h >> 1,
  line: (x, y, w, h) => x === w >> 1 && y > 2 && y < h - 3,
};

type MembraneCase = {
  width: number;
  height: number;
  hole: keyof typeof HOLES;
  /** How bright it all is, 1 a photo's (below 0 a negative). */
  light?: number;
  /** What is copied: a picture as bright, one past white onto a dark one, or the half of it past the picture's edge, clear. */
  copied?: 'alike' | 'bright' | 'off';
  /** Both see-through, each pixel its own. */
  clear?: boolean;
  /** The pixels a submit works out at most. */
  most?: number;
  /** By `healedPicture`, a buffer holding no more than this. */
  bytes?: number;
};

/** The two pictures and the hole of a case. */
function drawn({
  width,
  height,
  hole,
  light = 1,
  copied = 'alike',
  clear = false,
}: MembraneCase) {
  const dest = new Float32Array(width * height * 4);
  const source = new Float32Array(width * height * 4);
  const bits = new Uint8Array(width * height);
  let seed = 11;
  const noise = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return (seed >> 8) / 2 ** 23;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      bits[p] = HOLES[hole](x, y, width, height) ? 1 : 0;
      for (let c = 0; c < 3; c++) {
        dest[p * 4 + c] =
          copied === 'bright'
            ? 0.02 * noise()
            : light * (0.2 + (0.5 * x) / width + 0.1 * c + 0.2 * noise());
        source[p * 4 + c] = light * (0.1 + (0.6 * y) / height + 0.1 * noise());
      }
      dest[p * 4 + 3] = clear ? noise() : 1;
      source[p * 4 + 3] = clear ? noise() : 1;
      if (copied === 'off' && x > width / 2) source.fill(0, p * 4, p * 4 + 4);
    }
  }
  return { dest, source, bits };
}

/** How far a case's GPU picture is from the CPU's, of what is allowed (1/4096, as much of a value past 1), and in how many submits. */
async function membraneCheck(given: MembraneCase) {
  const { width, height, most, bytes } = given;
  const device = await gpuDevice();
  const { dest, source, bits } = drawn(given);
  const want = healPatch(
    { width, height, data: dest },
    { width, height, data: source },
    bits,
  ).data;
  const below = pictureOfFloats(device, width, height, dest);
  const above = pictureOfFloats(device, width, height, source);
  const hole = bitsTexture(device, bits, width, height);
  try {
    const watch = watchSubmits(device);
    const healed =
      bytes === undefined
        ? healOnGpu(device, below, above, hole, most)
        : await healedPicture(device, below, above, bits, { most, bytes });
    const { submits, readBytes } = await watch.stop();
    const made = await floatsOf(device, healed);
    closePicture(device, healed);
    let worst = 0;
    for (let i = 0; i < made.length; i++) {
      const apart =
        (Math.abs(made[i] - want[i]) / Math.max(1, Math.abs(want[i]))) * 4096;
      // A NaN is the worst there is.
      if (!(apart <= worst)) worst = Number.isNaN(apart) ? 1e9 : apart;
    }
    return { worst, submits, readBytes };
  } finally {
    hole.destroy();
    closePicture(device, below);
    closePicture(device, above);
  }
}

/** The membrane's hooks, by name, for `bench-gates.ts`. */
export const MEMBRANE_GATES = { 'membrane-check': membraneCheck };
