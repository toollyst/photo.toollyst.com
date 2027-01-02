import { type InkReader, inkReader } from '../color/separation';
import { isSrgbProfile, toWorkingSpace } from '../color/working-space';
import {
  D50,
  LINEAR_SRGB_OF_D50,
  labCurveInverse,
  toSrgb,
  toSrgbSigned,
} from '../core/color/color-space';
import type { FloatPicture } from './float-picture';
import {
  alphasOf,
  COLORS,
  type Layout,
  lastOf,
  layoutOf,
  resourceBlocks,
  type Spot,
  spotsOf,
} from './psd-channels';

/*
 * A Photoshop file's color modes: how many colors a pixel has in each, and
 * their samples as a picture. Gray, RGB and duotone (which the format's
 * document says to read as gray) keep the file's profile, for the working
 * space to read; bitmap, indexed, CMYK, multichannel and Lab are brought
 * there here, since a picture in floats is RGB. Pure.
 */

const MODE = { indexed: 2, cmyk: 4, multichannel: 7, duotone: 8, lab: 9 };

/** Colors a pixel the file's mode has: a multichannel file's are its channels. */
export const colorsOf = (layout: Layout): number =>
  layout.mode === MODE.multichannel
    ? layout.channels
    : (COLORS[layout.mode] ?? 0);

/** Whether the file's samples are RGB or gray already, for its profile to say which. */
const isPlain = ({ mode }: Layout) => mode === 1 || mode === 3 || mode === 8;

/** What of a file its colors need besides their samples. */
export type ModeColors = {
  profile?: Uint8Array;
  /** How a CMYK file's ink shows: its tables are made once, at the first picture. */
  ink: () => InkReader;
  /** An indexed file's 256 colors, all reds first, and the one that is clear (−1 for none). */
  palette?: Uint8Array;
  clear?: number;
  /** The inks of the channels that are inks of their own: a multichannel file's, else those past the colors. */
  spots: readonly (Spot | undefined)[];
};

const ICC_PROFILE = 1039;
const CLEAR_INDEX = 1047;
const VERSION_INFO = 1057;

export function modeColorsOf(bytes: Uint8Array, layout: Layout): ModeColors {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const blocks = resourceBlocks(bytes, layout.resources);
  const at = (id: number) => blocks.find((block) => block.id === id)?.data;
  const profile = at(ICC_PROFILE);
  const clear = at(CLEAR_INDEX);
  const icc = profile && bytes.slice(...profile);
  let ink: InkReader | undefined;
  return {
    ...(icc ? { profile: icc } : {}),
    ink: () => {
      ink ??= inkReader(icc);
      return ink;
    },
    ...(layout.mode === MODE.indexed
      ? {
          palette: bytes.subarray(30, 30 + view.getUint32(26)),
          clear: clear ? view.getInt16(clear[0]) : -1,
        }
      : {}),
    // Listed with the transparency first when the file keeps one.
    spots: lastOf(
      spotsOf(bytes, layout),
      layout.mode === MODE.multichannel
        ? layout.channels
        : alphasOf(layout, colorsOf(layout)),
    ),
  };
}

/** Lays inks at pixel `p` over `rgb`, in place: each darkens what is there by as much of it as there is (1 none). */
function layInks(
  inks: readonly { plane: Float32Array; solid: readonly number[] }[],
  p: number,
  rgb: number[],
) {
  for (const { plane, solid } of inks) {
    const part = 1 - plane[p];
    if (part <= 0) continue;
    for (let k = 0; k < 3; k++) rgb[k] *= 1 - part * (1 - solid[k]);
  }
}

const ENCODED_STEPS = 4096;
/** The most light the table below holds: the brightest Lab is under it. */
const ENCODED_TOP = 4;
/** sRGB's curve at each square root of light: even steps there are nearly even to the eye. */
const ENCODED = Float32Array.from(
  { length: ENCODED_STEPS * Math.sqrt(ENCODED_TOP) + 2 },
  (_, i) => toSrgb((i / ENCODED_STEPS) ** 2),
);

/** Linear light as sRGB, its sign kept, read from a table: a large picture has millions of colors. */
function encoded(light: number): number {
  const size = Math.abs(light);
  if (!(size < ENCODED_TOP)) return toSrgbSigned(light);
  const at = Math.sqrt(size) * ENCODED_STEPS;
  const i = Math.floor(at);
  const value = ENCODED[i] + (ENCODED[i + 1] - ENCODED[i]) * (at - i);
  return light < 0 ? -value : value;
}

/** How a mode's samples (0–1, a plane a color) show at pixel `p`, into `rgb` (sRGB, 0–1 and past it). */
function colorReader(
  planes: readonly Float32Array[],
  { mode, depth }: Layout,
  of: ModeColors,
): (p: number, rgb: number[]) => void {
  const [first, second = first, third = first, fourth = first] = planes;
  if (mode === MODE.cmyk) {
    // Kept as the ink left out: 1 is paper.
    const read = of.ink();
    return (p, rgb) =>
      read(1 - first[p], 1 - second[p], 1 - third[p], 1 - fourth[p], rgb);
  }
  if (mode === MODE.lab) {
    // 8 bits keep a and b from 128, 16 bits 256 times that.
    const top = depth === 8 ? 255 : 65535 / 256;
    const m = LINEAR_SRGB_OF_D50;
    return (p, rgb) => {
      const fy = (first[p] * 100 + 16) / 116;
      const x = D50[0] * labCurveInverse(fy + (second[p] * top - 128) / 500);
      const y = labCurveInverse(fy);
      const z = D50[2] * labCurveInverse(fy - (third[p] * top - 128) / 200);
      rgb[0] = encoded(m[0] * x + m[1] * y + m[2] * z);
      rgb[1] = encoded(m[3] * x + m[4] * y + m[5] * z);
      rgb[2] = encoded(m[6] * x + m[7] * y + m[8] * z);
    };
  }
  if (mode === MODE.indexed && of.palette) {
    const { palette } = of;
    return (p, rgb) => {
      const at = Math.round(first[p] * 255);
      for (let k = 0; k < 3; k++) rgb[k] = palette[k * 256 + at] / 255;
    };
  }
  if (mode === MODE.multichannel && of.spots.some(Boolean)) {
    const inks = spotPlanes(planes, of.spots);
    return (p, rgb) => {
      rgb.fill(1);
      layInks(inks, p, rgb);
    };
  }
  // A multichannel file without inks: its first channel, as gray.
  const [green, blue] =
    mode === MODE.multichannel ? [first, first] : [second, third];
  return (p, rgb) => {
    rgb[0] = first[p];
    rgb[1] = green[p];
    rgb[2] = blue[p];
  };
}

const spotPlanes = (
  planes: readonly Float32Array[],
  spots: ModeColors['spots'],
) =>
  planes.flatMap((plane, k) => {
    const spot = spots[k];
    return spot ? [{ plane, solid: spot.solid }] : [];
  });

/**
 * A file's samples (0–1, a plane a color; 32 bits: linear light) as a
 * picture: gray and RGB as they are, its profile with them, the other modes
 * in the working space. `alpha` 0–1; `extra` the planes past the colors and
 * the transparency, of which the spot inks are laid over.
 */
export function psdPicture(
  planes: readonly Float32Array[],
  alpha: Float32Array | null,
  size: { width: number; height: number },
  layout: Layout,
  of: ModeColors,
  extra: readonly Float32Array[] = [],
): FloatPicture {
  const count = size.width * size.height;
  const data = new Float32Array(count * 4);
  const read = colorReader(planes, layout, of);
  const inks =
    layout.mode === MODE.multichannel || !extra.length
      ? []
      : spotPlanes(extra, of.spots);
  const clear = layout.mode === MODE.indexed ? (of.clear ?? -1) : -1;
  const rgb = [0, 0, 0];
  for (let p = 0, i = 0; p < count; p++, i += 4) {
    read(p, rgb);
    if (inks.length) layInks(inks, p, rgb);
    data[i] = rgb[0];
    data[i + 1] = rgb[1];
    data[i + 2] = rgb[2];
    data[i + 3] =
      clear >= 0 && Math.round(planes[0][p] * 255) === clear
        ? 0
        : alpha
          ? alpha[p]
          : 1;
  }
  return {
    ...size,
    data,
    bits: layout.depth,
    ...(of.profile && isPlain(layout) ? { profile: of.profile } : {}),
    ...(layout.depth === 32 ? { linear: true } : {}),
  };
}

/** What of a Photoshop file says how to open it. */
export type PsdFacts = {
  /** Bits a channel: 1, 8, 16 or 32. */
  depth: number;
  /** Whether it has layers; a flattened file has only its own picture. */
  layered: boolean;
  /** Whether its own picture is its layers drawn together: saved without Maximize Compatibility it is a blank. */
  pictured: boolean;
  /**
   * Whether the file library's colors aren't the file's: modes it doesn't
   * read or only comes near (Lab, CMYK), 8 bits in another space than sRGB
   * (deeper gray and RGB it gives as they are, for the profile to say).
   */
  ownColors: boolean;
  /** The color mode the library reads its layers by: RGB for Lab and gray for duotone, whose channels are as many. */
  libraryMode: number;
};

/** What a file says of itself before its pixels are read; null when it isn't one. */
export function psdFacts(bytes: Uint8Array): PsdFacts | null {
  const layout = layoutOf(bytes);
  if (!layout) return null;
  const { mode, depth, layerInfo } = layout;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count =
    layerInfo && layerInfo[1] - layerInfo[0] >= 2
      ? view.getInt16(layerInfo[0])
      : 0;
  const { profile } = modeColorsOf(bytes, layout);
  const version = resourceBlocks(bytes, layout.resources).find(
    ({ id }) => id === VERSION_INFO,
  );
  return {
    depth,
    layered: count !== 0,
    // Said after the block's version.
    pictured: !version || bytes[version.data[0] + 4] !== 0,
    ownColors: isPlain(layout)
      ? depth === 8 && !!profile && !isSrgbProfile(profile)
      : true,
    libraryMode: mode === MODE.lab ? 3 : mode === MODE.duotone ? 1 : mode,
  };
}

/**
 * How the colors a file names (its fills, effects and text, apart from its
 * pixels) show in the working space: RGB, gray (0 black) or ink, 0–1 each,
 * by how many there are. Null where they are sRGB already.
 */
export function psdColorReader(
  bytes: Uint8Array,
): ((values: readonly number[]) => number[]) | null {
  const layout = layoutOf(bytes);
  if (!layout) return null;
  const { profile, ink: inkOf } = modeColorsOf(bytes, layout);
  const colors = COLORS[layout.mode];
  const isCmyk = layout.mode === MODE.cmyk;
  if (!isCmyk && !(isPlain(layout) && profile && !isSrgbProfile(profile))) {
    return null;
  }
  const ink = isCmyk ? inkOf() : null;
  return (values) => {
    const [r, g = r, b = r, k] = values;
    if (ink && values.length === 4) {
      const rgb = [0, 0, 0];
      ink(r, g, b, k, rgb);
      return rgb;
    }
    // A color of another kind than the file's is in no profile of its.
    if (isCmyk || values.length !== colors) return [r, g, b];
    const data = Float32Array.of(r, g, b, 1);
    const size = { width: 1, height: 1 };
    return [...toWorkingSpace({ ...size, data, profile }).data.slice(0, 3)];
  };
}
