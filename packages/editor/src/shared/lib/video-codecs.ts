import type { Mp4Codec } from '@photo/engine';

/*
 * The codecs a video of a size can be asked of, by the standards' own
 * limits (H.264's levels up to 6.2, VP9's up to 6.2), so a video is made
 * at its size whenever the device's encoder takes it; and the sizes to
 * fall back to, in its shape, when it doesn't. Pure: the browser's
 * `VideoEncoder.isConfigSupported` decides among them (`shared/lib/video`).
 */

type Size = { width: number; height: number };

/** A codec as WebCodecs names it, and the level its file says (VP9's `vpcC`). */
export type VideoCodec = { codec: Mp4Codec; name: string; level: number };

/**
 * H.264's levels (Annex A): the level's number, frame size and rate in
 * 16 × 16 macroblocks. A side may be at most √(8 × frame size) blocks.
 */
const AVC_LEVELS: readonly [level: number, frame: number, rate: number][] = [
  [31, 3600, 108000],
  [32, 5120, 216000],
  [40, 8192, 245760],
  [42, 8704, 522240],
  [50, 22080, 589824],
  [51, 36864, 983040],
  [52, 36864, 2073600],
  [60, 139264, 4177920],
  [61, 139264, 8355840],
  [62, 139264, 16711680],
];

/** VP9's levels: the level's number, picture size, longest side and rate in samples. */
const VP9_LEVELS: readonly [
  level: number,
  picture: number,
  side: number,
  rate: number,
][] = [
  [31, 983040, 2752, 36864000],
  [40, 2228224, 4160, 83558400],
  [41, 2228224, 4160, 160432128],
  [50, 8912896, 8384, 311951360],
  [51, 8912896, 8384, 588251136],
  [52, 8912896, 8384, 1176502272],
  [60, 35651584, 16832, 1176502272],
  [61, 35651584, 16832, 2353004544],
  [62, 35651584, 16832, 4706009088],
];

const blocks = (n: number) => Math.ceil(n / 16);

/** The smallest H.264 level a `width` × `height` video at `fps` is within; null past 6.2. */
function avcLevel({ width, height }: Size, fps: number): number | null {
  const frame = blocks(width) * blocks(height);
  const longest = Math.max(blocks(width), blocks(height));
  for (const [level, most, rate] of AVC_LEVELS) {
    if (
      frame <= most &&
      longest <= Math.sqrt(8 * most) &&
      frame * fps <= rate
    ) {
      return level;
    }
  }
  return null;
}

/** The smallest VP9 level a `width` × `height` video at `fps` is within; null past 6.2. */
function vp9Level({ width, height }: Size, fps: number): number | null {
  const picture = width * height;
  for (const [level, most, side, rate] of VP9_LEVELS) {
    if (
      picture <= most &&
      Math.max(width, height) <= side &&
      picture * fps <= rate
    ) {
      return level;
    }
  }
  return null;
}

/**
 * The codecs to ask for a `width` × `height` video at `fps`, in order:
 * H.264 (High profile) at the level it needs, then VP9 (profile 0) at its
 * own; none past what either standard holds.
 */
export function videoCodecs(size: Size, fps: number): VideoCodec[] {
  const codecs: VideoCodec[] = [];
  const avc = avcLevel(size, fps);
  if (avc !== null) {
    codecs.push({
      codec: 'avc',
      name: `avc1.6400${avc.toString(16).toUpperCase().padStart(2, '0')}`,
      level: avc,
    });
  }
  const vp9 = vp9Level(size, fps);
  if (vp9 !== null) {
    codecs.push({
      codec: 'vp9',
      name: `vp09.00.${String(vp9).padStart(2, '0')}.08`,
      level: vp9,
    });
  }
  return codecs;
}

/** Even sides, at least 2: a video's colors are kept for every two pixels. */
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/**
 * The sizes to try a video at, in `asked`'s shape, largest first: as asked,
 * then the largest each standard's top level and common encoders hold
 * (8K's 35.6 MP, 4096 a side, 1920), each smaller than the one before.
 */
export function videoSizes(asked: Size): Size[] {
  const first = { width: even(asked.width), height: even(asked.height) };
  const sizes: Size[] = [first];
  const area = asked.width * asked.height;
  const long = Math.max(asked.width, asked.height);
  const fits: [pixels: number, side: number][] = [
    [35651584, 16832],
    [9437184, 8688],
    [8912896, 8384],
    [4096 * 2304, 4096],
    [1920 * 1080, 1920],
  ];
  for (const [pixels, side] of fits) {
    const scale = Math.min(side / long, Math.sqrt(pixels / area));
    if (scale >= 1) continue;
    // A touch under, so rounding to even never lands past the limit.
    const size = {
      width: even(Math.floor(asked.width * scale) - 1),
      height: even(Math.floor(asked.height * scale) - 1),
    };
    const last = sizes[sizes.length - 1];
    if (size.width * size.height < last.width * last.height) sizes.push(size);
  }
  return sizes;
}
