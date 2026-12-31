import {
  type AdjustSliders,
  adjustNumbers,
  highlightKnee,
  type Profile,
  profileColor,
  type RawDevelop,
  whiteBalanceGains,
} from '@photo/engine';

import { hasBlankBottom } from '../bottom';
import type { PhotoDocument } from '../document';
import { guarded } from '../flow-reads';
import type { FlowProblem, PhotoPorts, Prepared } from '../flows';
import { RAW_TOOL, zoneSpans } from '../read';
import {
  ADJUST_TOOL,
  type DevelopOn,
  developOn,
  heldFor,
  setDevelopValues,
} from './develop-values';
import { ownEnd, ownIndex, ownSettings, ownStep } from './own';
import { ownValue } from './own-values';
import { rawStep } from './raw';

/*
 * The white balance dropper: a place that should be gray, and the
 * temperature and tint that make it gray there. What is read is the color
 * under them, never the picture they already changed: on a RAW the camera's
 * own light (its developed picture undone by the develop's formula), on any
 * other photo what Adjust is given, taken through its profile and light.
 * The numbers are the engine's own, turned round; nothing is rendered.
 */

type Color = [number, number, number];

/** Where a person or an agent points: 0–1 of the picture. */
export type PickedPoint = { x: number; y: number };

export type WhiteBalance = { temperature: number; tint: number };

export type PickedWhiteBalance = WhiteBalance & {
  /** The sliders ran out: some of the cast is left. */
  short: boolean;
};

/** What the dropper takes from the window. */
export type WhiteBalancePorts = Pick<
  PhotoPorts,
  'patch' | 'openedLevels' | 'cameraData' | 'cameraGain'
>;

/** Of the pixels read, how many may have a channel at its end. */
const CLIPPED_SHARE = 0.2;
/** Darker than this (0–255, the brightest channel) a pixel is mostly noise. */
const DARK = 12;
/** A camera's channel this full (0–1) is clipped, or about to be. */
const FULL = 0.97;
/** Rolled off to this byte, how bright it was can't be told. */
const ROLLED = 254;

const toLinear = (byte: number) => {
  const v = byte / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

const clamped = (value: number) =>
  Math.min(100, Math.max(-100, Math.round(value)));

/** What a slider can't reach is left: more than half a unit past its end. */
const isShort = (...wanted: number[]) =>
  wanted.some((value) => Math.abs(value) > 100.5);

const picked = (temperature: number, tint: number): PickedWhiteBalance => ({
  temperature: clamped(temperature) || 0,
  tint: clamped(tint) || 0,
  short: isShort(temperature, tint),
});

/** Stops red goes over blue, and green under both, for a unit of a RAW's sliders. */
const CAMERA_WARM = (() => {
  const [r, , b] = whiteBalanceGains(100, 0);
  return Math.log2(r / b) / 100;
})();
const CAMERA_TINT = (() => {
  const [r, g, b] = whiteBalanceGains(0, 100);
  return Math.log2(Math.sqrt(r * b) / g) / 100;
})();

/** A RAW's temperature and tint that make this light (linear, any scale) gray. */
const grayLight = ([r, g, b]: Color) =>
  picked(
    Math.log2(b / r) / CAMERA_WARM,
    Math.log2(g / Math.sqrt(r * b)) / CAMERA_TINT,
  );

/** The same of a developed picture's color (bytes): what its camera data needs, its own white balance at zero. */
export const cameraWhiteBalance = (color: readonly number[]): WhiteBalance => {
  const { temperature, tint } = grayLight(
    color.map((byte) => toLinear(Math.max(1, byte))) as Color,
  );
  return { temperature, tint };
};

/**
 * The camera's light (0–1 of what its sensor holds) a developed pixel was
 * made of: the roll-off, the exposure, the automatic gain and the white
 * balance undone.
 */
function cameraLight(
  color: Color,
  { exposure = 0, auto = true, temperature, tint, highlights }: RawDevelop,
  gain: number,
): Color {
  const light = color.map(toLinear);
  const top = Math.max(...light);
  const knee = highlightKnee(highlights);
  const full =
    top > knee
      ? knee - (1 - knee) * Math.log(1 - (top - knee) / (1 - knee))
      : top;
  const by = (auto ? gain : 1) * 2 ** exposure * (top ? top / full : 1);
  const balance = whiteBalanceGains(temperature, tint);
  return light.map((value, i) => value / by / balance[i]) as Color;
}

/** Adjust's temperature and tint that make a color it is given gray, after its profile, exposure, brightness and contrast. */
function adjustWhiteBalance(
  color: Color,
  settings: AdjustSliders & { profile: Profile; profileAmount: number },
): PickedWhiteBalance {
  const { gain, lift, contrast } = adjustNumbers(settings);
  const [r, g, b] = profileColor(
    settings.profile,
    settings.profileAmount,
    color.map(Math.round),
  ).map((value) => contrast * (value * gain + lift - 128) + 128);
  // How far a unit of each moves the channels.
  const { shift } = adjustNumbers({ ...settings, temperature: 1, tint: 1 });
  return picked((b - r) / (shift[0] - shift[2]), ((r + b) / 2 - g) / shift[1]);
}

type Patch = Awaited<ReturnType<PhotoPorts['patch']>>;

/** The mean color of the pixels that show, and how many have a channel at its end; null when most are clear. */
function meanOf({ data }: Patch): { color: Color; clipped: number } | null {
  const sum = [0, 0, 0];
  let weight = 0;
  let clipped = 0;
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] / 255;
    for (let c = 0; c < 3; c++) sum[c] += data[i + c] * alpha;
    weight += alpha;
    if (Math.max(data[i], data[i + 1], data[i + 2]) === 255) clipped += alpha;
  }
  if (!data.length || weight < data.length / 8) return null;
  return {
    color: sum.map((value) => value / weight) as Color,
    clipped: clipped / weight,
  };
}

const ADJUST_KEYS = [
  'profile',
  'profileAmount',
  'exposure',
  'brightness',
  'contrast',
] as const;

/** The photo's own Adjust as the dropper reads it: its white balance and color left out. */
const adjustOf = (photo: PhotoDocument) => ({
  profile: 'standard' as Profile,
  profileAmount: 100,
  exposure: 0,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  vibrance: 0,
  temperature: 0,
  tint: 0,
  ...Object.fromEntries(
    ADJUST_KEYS.flatMap((key) => {
      const value = ownValue(photo, ADJUST_TOOL, key);
      return value === undefined ? [] : [[key, value]];
    }),
  ),
});

/** The id of the step under index `index`; null for the photo as opened. */
const under = (photo: PhotoDocument, index: number) =>
  photo.steps[index - 1]?.id ?? null;

const rawOf = (photo: PhotoDocument): RawDevelop => {
  const step = rawStep(photo);
  const of = (key: string) =>
    step && (ownValue(photo, RAW_TOOL, key) as number | undefined);
  return {
    exposure: of('exposure'),
    auto: step && (ownValue(photo, RAW_TOOL, 'auto') as boolean),
    temperature: of('temperature'),
    tint: of('tint'),
    highlights: of('highlights'),
  };
};

/** The temperature and tint for the color at a point of a RAW, or why there are none. */
async function fromCamera(
  photo: PhotoDocument,
  at: PickedPoint,
  { linear }: DevelopOn,
  ports: WhiteBalancePorts,
): Promise<PickedWhiteBalance | FlowProblem> {
  // Developed, cropped and turned; nothing over that yet.
  const read = meanOf(
    await ports.patch(at, under(photo, zoneSpans(photo).canvas[1])),
  );
  if (!read) return { problem: 'clear' };
  const top = Math.max(...read.color);
  if (top >= ROLLED) return { problem: 'too-bright' };
  if (top < DARK) return { problem: 'too-dark' };
  const settings = rawOf(photo);
  const asset = linear ?? (ownValue(photo, RAW_TOOL, 'linear') as string);
  const gain =
    settings.auto === false ? 1 : ((await ports.cameraGain?.(asset)) ?? 1);
  const light = cameraLight(
    read.color.map((value) => Math.max(0.5, value)) as Color,
    settings,
    gain,
  );
  if (Math.max(...light) >= FULL) return { problem: 'too-bright' };
  return grayLight(light);
}

/** The same for a photo not developed from camera data. */
async function fromAdjust(
  photo: PhotoDocument,
  at: PickedPoint,
  ports: WhiteBalancePorts,
): Promise<PickedWhiteBalance | FlowProblem> {
  const own = ownStep(photo, ADJUST_TOOL);
  const index = own ? photo.steps.indexOf(own) : ownIndex(photo, ADJUST_TOOL);
  const read = meanOf(await ports.patch(at, under(photo, index)));
  if (!read) return { problem: 'clear' };
  if (read.clipped > CLIPPED_SHARE) return { problem: 'too-bright' };
  if (Math.max(...read.color) < DARK) return { problem: 'too-dark' };
  return adjustWhiteBalance(read.color, adjustOf(photo));
}

/**
 * The white balance that makes the place `at` points to gray, and the edit
 * that sets it: one undo. Not where the photo is clear, clipped or black: a
 * color read there says nothing of the light. Nor where there is no photo
 * under the layers.
 */
export async function whiteBalanceFlow(
  photo: PhotoDocument,
  at: PickedPoint,
  ports: WhiteBalancePorts,
): Promise<
  (Prepared<PickedWhiteBalance> & { picked: PickedWhiteBalance }) | FlowProblem
> {
  const on = await developOn(photo, ports);
  // It would read the canvas under what is pressed, and color only that.
  if (!on.raw && (await hasBlankBottom(photo, ports))) {
    return { problem: 'blank' };
  }
  // What is cut away over it is no place of the photo any more.
  const shown = meanOf(await ports.patch(at, under(photo, ownEnd(photo))));
  if (!shown) return { problem: 'clear' };
  const held = heldFor(photo, ['temperature', 'tint'], on.raw);
  if (held.length) return { problem: 'held', held };
  const found = on.raw
    ? await fromCamera(photo, at, on, ports)
    : await fromAdjust(photo, at, ports);
  if ('problem' in found) return found;
  const { temperature, tint } = found;
  return {
    picked: found,
    ...guarded(photo, { also: ownSettings }, (now, others) => {
      const set = setDevelopValues(now, { temperature, tint }, on, others);
      return set && { ...set, label: 'White balance', result: found };
    }),
  };
}
