import { describe, expect, it } from 'vitest';

import {
  GAIN_MAP_XMP,
  type GainMapNumbers,
  gainedLight,
  gainMapXmp,
  gainNumbers,
  gainSample,
  isoMetadata,
  LIGHT_BINS,
  lightBin,
  pastWhite,
  readGainMapXmp,
  readIsoMetadata,
} from '../../src/codecs/gain-map';
import { toLinearSigned, toSrgbSigned } from '../../src/core/color/color-space';
import { HDR_CEILING, sdrLight } from '../../src/core/sdr-curve';

/** The numbers of a picture of these lights, counted as the GPU does. */
function counted(lights: number[]) {
  const counts = new Uint32Array(LIGHT_BINS);
  for (const light of lights) counts[lightBin(light)]++;
  return counts;
}
const numbersOf = (lights: number[]) => gainNumbers(counted(lights));

describe('the SDR picture of an HDR photo', () => {
  it('white is 237, the stops above it told apart, and up to 218 nothing changes', () => {
    const level = (light: number) =>
      Math.round(toSrgbSigned(sdrLight(light)) * 255);
    expect([1, 2, 4, 8].map(level)).toEqual([237, 249, 252, 254]);
    for (let v = 0; v <= 218; v++) {
      expect(level(toLinearSigned(v / 255))).toBe(v);
    }
  });

  it('rises all the way to the ceiling, white exactly there and past it', () => {
    let before = 0;
    for (let stops = -8; stops < 6.5; stops += 1 / 256) {
      const now = sdrLight(2 ** stops);
      expect(now).toBeGreaterThan(before);
      expect(now).toBeLessThan(1);
      before = now;
    }
    expect(sdrLight(HDR_CEILING)).toBe(1);
    expect(sdrLight(HDR_CEILING * 100)).toBe(1);
  });
});

describe('the numbers of a gain map', () => {
  it('put a pixel’s light back from its SDR picture, 8 bits a gain, within 0.02 stops', () => {
    const lights = Array.from({ length: 4000 }, (_, i) => 2 ** (-6 + i / 400));
    const numbers = numbersOf(lights);
    expect(numbers.alternateHeadroom).toBeCloseTo(4, 1);
    for (const light of lights) {
      const most = Math.min(light, 2 ** numbers.alternateHeadroom);
      const sample = Math.round(gainSample(most, numbers) * 255) / 255;
      // A channel at a third of the brightest too: one gain for all.
      for (const share of [1, 1 / 3]) {
        const back = gainedLight(sdrLight(most) * share, sample, numbers, 1);
        expect(Math.abs(Math.log2(back / (most * share)))).toBeLessThan(0.02);
      }
    }
  });

  it('a glint does not set the headroom; stars alone do', () => {
    const sky = Array.from({ length: 10000 }, (_, i) => (3 * i) / 9999);
    const glint = [...sky, 90, 90, 90];
    expect(numbersOf(glint).alternateHeadroom).toBeCloseTo(Math.log2(3), 1);
    const night = [...Array.from({ length: 10000 }, () => 0.01), 8, 8];
    expect(numbersOf(night).alternateHeadroom).toBeCloseTo(3, 2);
    // Past the ceiling: the ceiling.
    const sun = [...sky, ...Array.from({ length: 500 }, () => 400)];
    expect(numbersOf(sun).alternateHeadroom).toBeCloseTo(6.5, 5);
  });

  it('white, as rounding leaves it, is not past white', () => {
    expect(pastWhite(counted([0.2, 1, 1 + 1e-6]))).toBe(false);
    expect(pastWhite(counted([0.2, 1.02]))).toBe(true);
  });

  const three: GainMapNumbers = {
    baseHeadroom: 0,
    alternateHeadroom: 2.5,
    min: [-0.5, 0, 0.25],
    max: [1.5, 2, 2.5],
    gamma: [1, 1.5, 0.75],
    baseOffset: [1 / 64, 1 / 64, 0.1],
    alternateOffset: [1 / 64, 0, 0.1],
    baseColors: false,
  };
  const near = (a: GainMapNumbers | null, b: GainMapNumbers) => {
    expect(a).not.toBeNull();
    for (const key of Object.keys(b) as (keyof GainMapNumbers)[]) {
      const [got, want] = [a?.[key], b[key]].map((v) =>
        Array.isArray(v) ? v : [Number(v)],
      );
      got?.forEach((v, c) => {
        expect(v, `${key} ${c}`).toBeCloseTo(want[c], 5);
      });
    }
  };

  it('ISO 21496-1 read as written, one channel or three, and with one denominator for all', () => {
    near(readIsoMetadata(isoMetadata(three)), three);
    const one = numbersOf([0.1, 0.5, 1, 4]);
    expect(isoMetadata(one)).toHaveLength(61);
    near(readIsoMetadata(isoMetadata(one)), one);
    // libultrahdr's own: 8 in the flags, then the denominator once.
    const common = new DataView(new ArrayBuffer(5 + 12 + 20));
    common.setUint8(4, 0x48);
    [1000, 0, 2000, 0, 2000, 1000, 15, 15].forEach((v, i) => {
      common.setUint32(5 + i * 4, v);
    });
    near(readIsoMetadata(new Uint8Array(common.buffer)), {
      ...one,
      alternateHeadroom: 2,
      min: [0, 0, 0],
      max: [2, 2, 2],
      baseOffset: [0.015, 0.015, 0.015],
      alternateOffset: [0.015, 0.015, 0.015],
    });
  });

  it('broken numbers, or a version not known, are none', () => {
    const good = isoMetadata(three);
    const with_ = (at: number, ...bytes: number[]) => {
      const out = good.slice();
      out.set(bytes, at);
      return out;
    };
    expect(readIsoMetadata(good.subarray(0, 40))).toBeNull();
    expect(readIsoMetadata(with_(1, 1))).toBeNull();
    // A denominator of nothing, a gamma of nothing.
    expect(readIsoMetadata(with_(9, 0, 0, 0, 0))).toBeNull();
    expect(readIsoMetadata(with_(21 + 16, 0, 0, 0, 0))).toBeNull();
    // A newer writer that says this version reads it: read.
    near(readIsoMetadata(with_(3, 1)), three);
  });

  it('Ultra HDR’s XMP read as written, as lists of channels, and under another prefix', () => {
    const one = numbersOf([0.1, 0.5, 1, 4]);
    near(readGainMapXmp(gainMapXmp(one)), one);
    const list = (name: string, values: number[]) =>
      `<gm:${name}><rdf:Seq>${values.map((v) => `<rdf:li>${v}</rdf:li>`).join('')}</rdf:Seq></gm:${name}>`;
    near(
      readGainMapXmp(
        `<rdf:Description xmlns:gm="${GAIN_MAP_XMP}" gm:Version="1.0" gm:HDRCapacityMax='2.5'>${list('GainMapMin', three.min)}${list('GainMapMax', three.max)}${list('Gamma', three.gamma)}${list('OffsetSDR', three.baseOffset)}${list('OffsetHDR', three.alternateOffset)}</rdf:Description>`,
      ),
      { ...three, baseColors: true },
    );
    expect(readGainMapXmp('<rdf:Description/>')).toBeNull();
    expect(
      readGainMapXmp(
        gainMapXmp(one).replace(/GainMapMax="[^"]*"/, 'GainMapMax="much"'),
      ),
    ).toBeNull();
    // What is not said is what the format says it is.
    const least = readGainMapXmp(
      `<a xmlns:hdrgm="${GAIN_MAP_XMP}" hdrgm:Version="1.0" hdrgm:GainMapMax="2" hdrgm:HDRCapacityMax="2"/>`,
    );
    expect(least).toMatchObject({ gamma: [1, 1, 1], min: [0, 0, 0] });
    expect(least?.baseOffset[0]).toBe(1 / 64);
  });
});
