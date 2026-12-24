import { HDR_CEILING, HDR_STOPS, sdrLight } from '../core/sdr-curve';

/*
 * A gain map: beside an ordinary (SDR) picture, how many times brighter
 * each place of it is meant to be, and the numbers that say how to read
 * it. Here: the numbers, written and read as ISO 21496-1 keeps them (a
 * JPEG's APP2, an AVIF's `tmap` item) and as Ultra HDR's XMP does; what a
 * picture's light gives them; and the arithmetic of a pixel, both ways, as
 * the GPU works it out (`render/gpu/gain-map.ts`). The files are
 * `gain-map-jpeg.ts` and `gain-map-avif.ts`. Pure.
 */

type Triple = [number, number, number];

/** How a gain map is read: a channel each, stops as log2. */
export type GainMapNumbers = {
  /** How many stops past white the picture in front, and the other, are made for. */
  baseHeadroom: number;
  alternateHeadroom: number;
  min: Triple;
  max: Triple;
  gamma: Triple;
  baseOffset: Triple;
  alternateOffset: Triple;
  /** The gains are of the light in the front picture's colors; else in the other's. */
  baseColors: boolean;
};

/** One value for all three channels. */
const each = (value: number): Triple => [value, value, value];

/** The denominator of the fractions written: a millionth. */
const PARTS = 1_000_000;

/** `numbers` as ISO 21496-1's metadata (one channel when the three are alike). */
export function isoMetadata(numbers: GainMapNumbers): Uint8Array {
  const { min, max, gamma, baseOffset, alternateOffset } = numbers;
  const lists = [min, max, gamma, baseOffset, alternateOffset];
  const one = lists.every(([r, g, b]) => r === g && g === b);
  const channels = one ? 1 : 3;
  const out = new Uint8Array(5 + 16 + channels * 40);
  const view = new DataView(out.buffer);
  // Bytes 0–3: the least version that reads it and the one written, 0.
  out[4] = (one ? 0 : 0x80) | (numbers.baseColors ? 0x40 : 0);
  let at = 5;
  const fraction = (value: number) => {
    view.setInt32(at, Math.round(value * PARTS));
    view.setUint32(at + 4, PARTS);
    at += 8;
  };
  fraction(numbers.baseHeadroom);
  fraction(numbers.alternateHeadroom);
  for (let c = 0; c < channels; c++)
    for (const list of lists) fraction(list[c]);
  return out;
}

/** Numbers a picture can be made with: finite, a gamma, a range the right way round. */
const usable = (numbers: GainMapNumbers): GainMapNumbers | null => {
  const { baseHeadroom, alternateHeadroom, min, max, gamma } = numbers;
  const all = [
    baseHeadroom,
    alternateHeadroom,
    ...min,
    ...max,
    ...gamma,
    ...numbers.baseOffset,
    ...numbers.alternateOffset,
  ];
  if (!all.every(Number.isFinite)) return null;
  if (gamma.some((g) => g <= 0)) return null;
  if (min.some((low, c) => low > max[c])) return null;
  if (baseHeadroom < 0 || alternateHeadroom < 0) return null;
  // Past what any float light holds: broken numbers, not a picture.
  if ([...min, ...max].some((gain) => Math.abs(gain) > 60)) return null;
  return numbers;
};

/** ISO 21496-1's metadata read; null when it is broken or of a version this doesn't know. */
export function readIsoMetadata(bytes: Uint8Array): GainMapNumbers | null {
  if (bytes.length < 5) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(0) !== 0) return null;
  const flags = bytes[4];
  const channels = flags & 0x80 ? 3 : 1;
  // A draft's one denominator for every fraction (libultrahdr writes it).
  const common = (flags & 8) !== 0;
  const size = common ? 5 + 12 + channels * 20 : 5 + 16 + channels * 40;
  if (bytes.length < size) return null;
  let at = 5;
  const shared = common ? view.getUint32(at) : 0;
  if (common) at += 4;
  const fraction = (signed: boolean) => {
    const top = signed ? view.getInt32(at) : view.getUint32(at);
    const bottom = common ? shared : view.getUint32(at + 4);
    at += common ? 4 : 8;
    // A zero below is no number.
    return bottom ? top / bottom : Number.NaN;
  };
  const baseHeadroom = fraction(false);
  const alternateHeadroom = fraction(false);
  const read = Array.from({ length: channels }, () => [
    fraction(true),
    fraction(true),
    fraction(false),
    fraction(true),
    fraction(true),
  ]);
  const list = (k: number): Triple => [
    read[0][k],
    (read[1] ?? read[0])[k],
    (read[2] ?? read[0])[k],
  ];
  return usable({
    baseHeadroom,
    alternateHeadroom,
    min: list(0),
    max: list(1),
    gamma: list(2),
    baseOffset: list(3),
    alternateOffset: list(4),
    baseColors: (flags & 0x40) !== 0,
  });
}

/** Ultra HDR's names in XMP. */
export const GAIN_MAP_XMP = 'http://ns.adobe.com/hdr-gain-map/1.0/';

const plain = (value: number) => String(Number(value.toFixed(6)));

/** `numbers` as the gain map picture's XMP says them (Ultra HDR), the first channel's for all. */
export function gainMapXmp(numbers: GainMapNumbers): string {
  const said: [string, string][] = [
    ['Version', '1.0'],
    ['BaseRenditionIsHDR', 'False'],
    ['GainMapMin', plain(numbers.min[0])],
    ['GainMapMax', plain(numbers.max[0])],
    ['Gamma', plain(numbers.gamma[0])],
    ['OffsetSDR', plain(numbers.baseOffset[0])],
    ['OffsetHDR', plain(numbers.alternateOffset[0])],
    ['HDRCapacityMin', plain(numbers.baseHeadroom)],
    ['HDRCapacityMax', plain(numbers.alternateHeadroom)],
  ];
  const attributes = said.map(([name, value]) => `hdrgm:${name}="${value}"`);
  return `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:hdrgm="${GAIN_MAP_XMP}" ${attributes.join(' ')}/></rdf:RDF></x:xmpmeta>`;
}

/** Ultra HDR's XMP read: each value alone or a list of the three channels'; null when it says no gain map. */
export function readGainMapXmp(xmp: string): GainMapNumbers | null {
  const prefix = new RegExp(
    `xmlns:([\\w.-]+)\\s*=\\s*["']${GAIN_MAP_XMP.replaceAll('.', '\\.')}["']`,
  ).exec(xmp)?.[1];
  if (!prefix) return null;
  const said = (name: string): string[] | null => {
    const key = `${prefix}:${name}`;
    const attribute = new RegExp(`\\s${key}\\s*=\\s*["']([^"']*)["']`).exec(
      xmp,
    );
    if (attribute) return [attribute[1]];
    const element = new RegExp(`<${key}[^>]*>([\\s\\S]*?)</${key}>`).exec(xmp);
    if (!element) return null;
    const items = [...element[1].matchAll(/<rdf:li[^>]*>([^<]*)<\/rdf:li>/g)];
    return items.length ? items.map((item) => item[1]) : [element[1]];
  };
  if (!said('Version')) return null;
  const list = (name: string, fallback: number): Triple => {
    const values = said(name)?.map((value) =>
      value.trim() === '' ? Number.NaN : Number(value),
    );
    if (!values) return each(fallback);
    return values.length === 3 ? (values as Triple) : each(values[0]);
  };
  // What must be said: without it there is nothing to go by.
  if (!said('GainMapMax') || !said('HDRCapacityMax')) return null;
  const [from] = list('HDRCapacityMin', 0);
  const [to] = list('HDRCapacityMax', 0);
  const hdrInFront = /^\s*true\s*$/i.test(
    said('BaseRenditionIsHDR')?.[0] ?? '',
  );
  return usable({
    baseHeadroom: hdrInFront ? to : from,
    alternateHeadroom: hdrInFront ? from : to,
    min: list('GainMapMin', 0),
    max: list('GainMapMax', 0),
    gamma: list('Gamma', 1),
    baseOffset: list('OffsetSDR', 1 / 64),
    alternateOffset: list('OffsetHDR', 1 / 64),
    baseColors: true,
  });
}

/** True when the front picture is the brighter one: opened as it is, its gain map left out. */
export const hdrInFront = (numbers: GainMapNumbers) =>
  numbers.baseHeadroom > numbers.alternateHeadroom;

/** The stops a picture's light is past the SDR picture's, at a pixel whose brightest channel is `light`. */
export function gainOf(light: number): number {
  const most = Math.min(light, HDR_CEILING);
  return most > 0 ? Math.log2(most / sdrLight(most)) : 0;
}

/** Steps a stop is counted in, from the knee to the ceiling (`lightSteps`). */
export const LIGHT_STEPS = 128;
/** The first stop counted: half white, under the curve's knee. */
export const LIGHT_FROM = -1;
/** How many steps: the first all the light below them, the last all past the ceiling. */
export const LIGHT_BINS = (HDR_STOPS - LIGHT_FROM) * LIGHT_STEPS + 2;

/** Which step a pixel's brightest light is counted in. */
export const lightBin = (light: number) =>
  light > 0
    ? Math.min(
        LIGHT_BINS - 1,
        Math.max(0, Math.ceil((Math.log2(light) - LIGHT_FROM) * LIGHT_STEPS)),
      )
    : 0;

/** The brightest light a step counts. */
const binLight = (bin: number) =>
  bin >= LIGHT_BINS - 1 ? HDR_CEILING : 2 ** (LIGHT_FROM + bin / LIGHT_STEPS);

/** The share of the pixels left out at each end, as libavif: a glint must not set the brightness of the whole. */
const LEFT_OUT = 0.0005;

/** Light this much past white is past it: not what rounding leaves. */
export const PAST_WHITE = 1.01;

/** Whether a gain map makes anything brighter than its front picture. */
export const brightens = (numbers: GainMapNumbers) =>
  numbers.alternateHeadroom > 0 && numbers.max.some((stops) => stops > 0);

/** The step white itself is counted in, and one more: past it, light is past white, not what rounding leaves. */
const WHITE_BIN = 1 - LIGHT_FROM * LIGHT_STEPS;

/** Whether any of the pixels counted is past white. */
export function pastWhite(counts: ArrayLike<number>): boolean {
  for (let bin = WHITE_BIN + 1; bin < counts.length; bin++) {
    if (counts[bin]) return true;
  }
  return false;
}

/**
 * The numbers of a picture's gain map from how many of its pixels' lights
 * are in each step (`lightBin`): one channel for all, the stops from the
 * least gain to the most, 0.05 % of the pixels left out at each end unless
 * nothing past white would be left (stars in a night sky). The headroom is what the picture has, not what the file may
 * hold: a viewer shows a file made for more than its screen at less than
 * its full brightness.
 */
export function gainNumbers(counts: ArrayLike<number>): GainMapNumbers {
  let all = 0;
  for (let bin = 0; bin < counts.length; bin++) all += counts[bin];
  const spare = Math.floor(all * LEFT_OUT);
  /** The brightest step with `leave` pixels at most past it. */
  const topBin = (leave: number) => {
    let bin = counts.length - 1;
    for (let over = 0; bin > 0 && over + counts[bin] <= leave; bin--) {
      over += counts[bin];
    }
    return bin;
  };
  const kept = topBin(spare);
  const bin = kept > WHITE_BIN ? kept : topBin(0);
  const light = binLight(bin);
  let low = 0;
  for (let under = 0; low < bin && under + counts[low] <= spare; low++) {
    under += counts[low];
  }
  // The least light of the step the first kept pixel is in.
  const least = low ? gainOf(binLight(low - 1)) : 0;
  const greatest = gainOf(light);
  return {
    baseHeadroom: 0,
    alternateHeadroom: Math.log2(light),
    min: each(Math.min(least, greatest)),
    // Never no range at all: a gain is read back by dividing by it.
    max: each(Math.max(greatest, least + 1 / 256)),
    gamma: each(1),
    // A share of the light, black black: no offset to undo.
    baseOffset: each(0),
    alternateOffset: each(0),
    baseColors: true,
  };
}

/** What a gain map holds (0–1) at a pixel whose brightest channel is `light`. */
export function gainSample(light: number, numbers: GainMapNumbers): number {
  const [min] = numbers.min;
  const [max] = numbers.max;
  return Math.min(1, Math.max(0, (gainOf(light) - min) / (max - min)));
}

/** A channel's light with the gain map's `sample` (0–1) put on, `c` its place. */
export function gainedLight(
  light: number,
  sample: number,
  numbers: GainMapNumbers,
  c: number,
): number {
  const low = numbers.min[c];
  const stops =
    low +
    (numbers.max[c] - low) * Math.max(0, sample) ** (1 / numbers.gamma[c]);
  return (
    (light + numbers.baseOffset[c]) * 2 ** stops - numbers.alternateOffset[c]
  );
}
