import { gpuRedEye, pupilsOn } from '../../layers/red-eye/gpu';
import { redEye } from '../../layers/red-eye/spec';
import {
  findPupils,
  fixRedEyeIn,
  markOf,
  middleLight,
  type Pupil,
  redEyeBounds,
  spotMarks,
} from '../../retouch/red-eye';
import { normalizeProps } from '../../schema';
import { gpuDevice } from '../gpu/device';
import { closePicture, floatsOf, pictureOfFloats } from '../gpu/picture';
import { gpuContext } from './bench';
import { watchSubmits } from './bench-submits';

/*
 * Worker only. Red Eye on the GPU (`layers/red-eye/gpu.ts`) held to its
 * pure function over the whole area (`fixRedEyeIn`) on the same floats:
 * the same pupils, their patches' very pixels, and the same picture. What
 * gpu-retouch.spec.ts runs by name (`bench-gates.ts`).
 */

type Color = readonly [number, number, number];
type Kind = 'red' | 'pet';

/** What each kind's eyes are on, what shines in them, and what in the picture is as bright (or red) but is none. */
const COLORS: Record<Kind, { ground: Color; eye: Color; large: Color }> = {
  red: { ground: [150, 118, 96], eye: [214, 40, 44], large: [196, 34, 46] },
  pet: { ground: [70, 58, 44], eye: [214, 252, 178], large: [226, 236, 248] },
};

type RedEyeCase = {
  width: number;
  height: number;
  kind: Kind;
  /** The layer's area, 0–1; the whole picture unless given. */
  area?: { x: number; y: number; width: number; height: number };
  /** Eyes: x, y, radius in pixels. */
  eyes?: [number, number, number][];
  /** This many small dots besides, scattered. */
  dots?: number;
  /** The share of the picture, from its top, that is large and as bright, or red. */
  large?: number;
  /** The share, from its left, of a color of its own, levels: with no grain. */
  flat?: { share: number; color: Color };
  /** The ground's own color, with no grain. */
  ground?: Color;
  /** How many times as bright the eyes are. */
  light?: number;
  /** Colors of whole levels, as a photo of 8 bits has them. */
  whole?: boolean;
};

/** The case's picture, RGBA floats. */
function drawn(given: RedEyeCase) {
  const { width, height, kind, dots = 0, large = 0, flat, light = 1 } = given;
  const colors = COLORS[kind];
  const data = new Float32Array(width * height * 4);
  let seed = 5;
  const random = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return (seed >> 7) / 2 ** 24;
  };
  const put = (x: number, y: number, color: Color, times = 1, grain = 6) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const p = (y * width + x) * 4;
    const n = (random() - 0.5) * grain;
    for (let c = 0; c < 3; c++) {
      const level = (color[c] + n) * times;
      data[p + c] = (given.whole ? Math.round(level) : level) / 255;
    }
    data[p + 3] = 1;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (y < height * large) put(x, y, colors.large, 1, 10);
      else if (flat && x < width * flat.share) put(x, y, flat.color, 1, 0);
      else if (given.ground) put(x, y, given.ground, 1, 0);
      else put(x, y, colors.ground, 1, 24);
    }
  }
  const spots = [...(given.eyes ?? [])];
  for (let i = 0; i < dots; i++) {
    spots.push([random() * width, random() * height, 1 + random() * 2]);
  }
  for (const [cx, cy, r] of spots) {
    for (let y = Math.floor(cy - r); y <= cy + r; y++) {
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        if (Math.hypot(x - cx, y - cy) <= r) put(x, y, colors.eye, light);
      }
    }
  }
  return data;
}

/** The GPU's pupils and picture for a case, against the CPU's over the whole area. */
async function redEyeCheck(given: RedEyeCase) {
  const { width, height, kind } = given;
  const props = normalizeProps(redEye.props, {
    type: kind,
    ...(given.area ? { area: given.area } : {}),
    pupil: 60,
    darken: 70,
  });
  const { area } = props;
  const bounds = redEyeBounds(width, height, {
    x: area.x * width,
    y: area.y * height,
    width: area.width * width,
    height: area.height * height,
  });
  const settings = {
    kind,
    pupil: props.pupil,
    darken: props.darken,
    catchlight: props.catchlight,
  };
  const floats = drawn(given);
  const levels = floats.map((v) => v * 255);
  const short = Math.min(width, height);
  const middle = kind === 'pet' ? middleLight(levels, width, bounds) : 0;
  const marks = spotMarks(levels, width, bounds, markOf(kind, middle));
  const want = findPupils(marks, short, settings);
  const found = fixRedEyeIn(levels, width, bounds, short, settings);

  const device = await gpuDevice();
  const input = pictureOfFloats(device, width, height, floats);
  try {
    const got = await pupilsOn(device, input, bounds, settings);
    const watch = watchSubmits(device);
    const made = await gpuRedEye(input, props, gpuContext(device));
    const { readBytes } = await watch.stop();
    const picture = await floatsOf(device, made);
    if (made !== input) closePicture(device, made);
    let worst = 0;
    let changed = 0;
    for (let i = 0; i < picture.length; i++) {
      const to = levels[i] / 255;
      const apart =
        (Math.abs(picture[i] - to) / Math.max(1, Math.abs(to))) * 4096;
      if (!(apart <= worst)) worst = Number.isNaN(apart) ? 1e9 : apart;
      if (Math.abs(to - floats[i]) > 1e-3) changed++;
    }
    const said = (pupils: Pupil[]) => JSON.stringify(pupils);
    return {
      found,
      same: said(got.pupils) === said(want),
      middle: Math.abs(got.middle - middle),
      worst,
      changed,
      /** What was read of the picture, a share of it. */
      read: readBytes / (width * height * 16),
    };
  } finally {
    closePicture(device, input);
  }
}

/** Red Eye's hooks, by name, for `bench-gates.ts`. */
export const RED_EYE_GATES = { 'red-eye-check': redEyeCheck };
