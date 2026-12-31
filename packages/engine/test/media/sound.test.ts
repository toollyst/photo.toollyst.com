import { describe, expect, it } from 'vitest';

import { openAiff } from '../../src/media/aiff';
import { loudnessAt, MIX_RATE, Mix, type MixPiece } from '../../src/media/mix';
import { type SoundSource, silence, toStereo } from '../../src/media/pcm';
import { PEAKS, PeakMeter } from '../../src/media/peaks';
import { resampled } from '../../src/media/resample';
import { stretched } from '../../src/media/stretch';

/** A tone on both sides, `seconds` long. */
const tone = (hz: number, rate = MIX_RATE, seconds = 10): SoundSource => ({
  rate,
  async read(from, count) {
    const out = silence(count);
    for (let i = 0; i < count; i++) {
      const at = from + i;
      if (at < 0 || at >= seconds * rate) continue;
      out[0][i] = 0.5 * Math.sin((2 * Math.PI * hz * at) / rate);
      out[1][i] = out[0][i];
    }
    return out;
  },
});

/** Something like a voice: a low wave with many over it, louder and softer. */
const voice = (hz: number, rate = MIX_RATE): SoundSource => ({
  rate,
  async read(from, count) {
    const out = silence(count);
    for (let i = 0; i < count; i++) {
      const t = (from + i) / rate;
      let sum = 0;
      for (let k = 1; k <= 12; k++) {
        sum += Math.sin(2 * Math.PI * hz * k * t + k * k) / k;
      }
      out[0][i] = 0.2 * sum * (0.7 + 0.3 * Math.sin(2 * Math.PI * 3 * t));
      out[1][i] = out[0][i];
    }
    return out;
  },
});

/** How much of `hz` is in the samples, against all there is: 1, nothing else (3: the window's own spread, taken back). */
function shareOf(samples: Float32Array, hz: number, rate = MIX_RATE) {
  let re = 0;
  let im = 0;
  let all = 0;
  for (let i = 0; i < samples.length; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / samples.length);
    const a = (2 * Math.PI * hz * i) / rate;
    re += samples[i] * w * Math.cos(a);
    im += samples[i] * w * Math.sin(a);
    all += (samples[i] * w) ** 2;
  }
  return (3 * (re * re + im * im)) / (samples.length * all);
}

/** Read in pieces of uneven length, as it is when it is played. */
async function readAll(source: Pick<SoundSource, 'read'>, count: number) {
  const out = new Float32Array(count);
  const takes = [4800, 1234, 24_000, 777];
  for (let at = 0, k = 0; at < count; k++) {
    const take = Math.min(takes[k % takes.length], count - at);
    out.set((await source.read(at, take))[0], at);
    at += take;
  }
  return out;
}

const piece = (more: Partial<MixPiece> = {}): MixPiece => ({
  at: 0,
  length: 4,
  from: 0,
  rate: 1,
  keepsPitch: true,
  volume: 1,
  fadeIn: 0,
  fadeOut: 0,
  end: (more.at ?? 0) + (more.length ?? 4),
  ...more,
});

describe('a sound at another rate', () => {
  it('is the same tone, as loud, with nothing beside it', async () => {
    const out = await readAll(resampled(tone(1000, 44_100), MIX_RATE), 96_000);
    const mid = out.subarray(4800, 91_200);
    const wanted = mid.map(
      (_, i) => 0.5 * Math.sin((2 * Math.PI * 1000 * (i + 4800)) / MIX_RATE),
    );
    const most = mid.reduce(
      (worst, value, i) => Math.max(worst, Math.abs(value - wanted[i])),
      0,
    );
    // Under −70 dB.
    expect(most).toBeLessThan(0.0003);
  });

  it('lets nothing through that would fold back', async () => {
    const out = await readAll(resampled(tone(20_000, 44_100), 22_050), 22_050);
    const most = out
      .subarray(1000, 21_000)
      .reduce((worst, value) => Math.max(worst, Math.abs(value)), 0);
    expect(most).toBeLessThan(0.0005);
  });
});

describe('a speed', () => {
  it.each([0.5, 0.75, 1.5, 2, 4])(
    'of %s keeps how high a tone is',
    async (speed) => {
      const out = await readAll(stretched(tone(440), speed), 96_000);
      const mid = out.subarray(4800, 91_200);
      expect(shareOf(mid, 440)).toBeGreaterThan(0.98);
    },
  );

  it('keeps how high a voice is and how loud', async () => {
    const plain = await readAll(voice(110), 96_000);
    const fast = await readAll(stretched(voice(110), 2), 96_000);
    const loud = (samples: Float32Array) =>
      Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
    expect(loud(fast) / loud(plain)).toBeCloseTo(1, 1);
    for (const hz of [110, 220, 330]) {
      expect(shareOf(fast, hz)).toBeGreaterThan(0.6 * shareOf(plain, hz));
    }
    expect(shareOf(fast, 220) / shareOf(fast, 110)).toBeLessThan(0.6);
  });

  it('is higher when the pitch is let go', async () => {
    const mix = new Mix([
      { piece: piece({ rate: 2, keepsPitch: false }), source: tone(440) },
    ]);
    const out = await readAll(mix, 96_000);
    expect(shareOf(out.subarray(4800, 91_200), 880)).toBeGreaterThan(0.98);
  });
});

describe('the mix', () => {
  it('is loud as its clip says, in and out over its fades', () => {
    const at = piece({ at: 1, volume: 0.8, fadeIn: 1, fadeOut: 2 });
    expect(loudnessAt(at, 1)).toBe(0);
    expect(loudnessAt(at, 1.5)).toBeCloseTo(0.4);
    expect(loudnessAt(at, 2.5)).toBeCloseTo(0.8);
    expect(loudnessAt(at, 4)).toBeCloseTo(0.4);
    expect(loudnessAt(at, 5)).toBe(0);
  });

  it('is the same whichever way it is read', async () => {
    const make = () =>
      new Mix([
        { piece: piece({ at: 0.25, rate: 1.5 }), source: voice(120, 44_100) },
        { piece: piece({ at: 1, volume: 0.5, fadeIn: 1 }), source: tone(300) },
      ]);
    const whole = (await make().read(0, 144_000))[0];
    expect(await readAll(make(), 144_000)).toEqual(whole);
  });

  it('has a clip split in two as one sound', async () => {
    const source = tone(441, 44_100);
    const one = await readAll(new Mix([{ piece: piece(), source }]), 192_000);
    const two = await readAll(
      new Mix([
        { piece: piece({ length: 1.067 }), source },
        { piece: piece({ at: 1.067, from: 1.067, length: 2.933 }), source },
      ]),
      192_000,
    );
    const most = one.reduce(
      (worst, value, i) => Math.max(worst, Math.abs(value - two[i])),
      0,
    );
    expect(most).toBeLessThan(0.001);
  });

  it('comes and goes without a click where a clip is cut', async () => {
    const source = tone(100);
    const mix = new Mix([
      { piece: piece({ at: 1, from: 0.0025, length: 1 }), source },
    ]);
    const out = await readAll(mix, 120_000);
    let most = 0;
    for (let i = 1; i < out.length; i++) {
      most = Math.max(most, Math.abs(out[i] - out[i - 1]));
    }
    expect(most).toBeLessThan(0.02);
  });
});

describe('what a file has', () => {
  it('is brought to two sides', () => {
    const ones = () => Float32Array.of(1);
    const none = () => Float32Array.of(0);
    expect(toStereo([ones()]).map((side) => side[0])).toEqual([1, 1]);
    const center = [none(), none(), ones(), none(), none(), none()];
    const both = toStereo(center).map((side) => side[0]);
    expect(both[0]).toBeCloseTo(Math.SQRT1_2);
    expect(both[1]).toBeCloseTo(Math.SQRT1_2);
  });

  it('is drawn by its loudest', async () => {
    const meter = new PeakMeter(MIX_RATE, 2);
    const quiet = tone(200, MIX_RATE, 1);
    for (let at = 0; at < 96_000; at += 9_000) {
      meter.add(await quiet.read(at, Math.min(9_000, 96_000 - at)));
    }
    expect(meter.peaks).toHaveLength(2 * PEAKS);
    expect(meter.done).toBe(2 * PEAKS);
    expect(meter.peaks[PEAKS / 2]).toBeCloseTo(128, -1);
    expect(meter.peaks[PEAKS + 10]).toBe(0);
  });
});

/** An AIFF of these samples, 16 bits each. */
function aiff(samples: readonly number[], channels: number, form = 'AIFF') {
  const little = form === 'AIFC';
  const comm = little ? 24 : 18;
  const view = new DataView(
    new ArrayBuffer(12 + 8 + comm + 16 + samples.length * 2),
  );
  const word = (at: number, text: string) => {
    for (let i = 0; i < 4; i++) view.setUint8(at + i, text.charCodeAt(i));
  };
  word(0, 'FORM');
  view.setUint32(4, view.byteLength - 8);
  word(8, form);
  word(12, 'COMM');
  view.setUint32(16, comm);
  view.setUint16(20, channels);
  view.setUint32(22, samples.length / channels);
  view.setUint16(26, 16);
  // 44 100 as an 80-bit number.
  view.setUint16(28, 16383 + 15);
  view.setUint32(30, 44_100 * 2 ** 16);
  if (little) word(38, 'sowt');
  const at = 20 + comm;
  word(at, 'SSND');
  view.setUint32(at + 4, 8 + samples.length * 2);
  samples.forEach((sample, i) => {
    view.setInt16(at + 16 + i * 2, sample * 0x8000, little);
  });
  return new Blob([view]);
}

describe('an AIFF', () => {
  it.each(['AIFF', 'AIFC'])('is read as %s keeps it', async (form) => {
    const sound = await openAiff(aiff([0.5, -0.5, 0.25, -0.25], 2, form));
    expect(sound).toMatchObject({ rate: 44_100, channels: 2 });
    expect(sound?.duration).toBeCloseTo(2 / 44_100);
    const [left, right] = (await sound?.read(-1, 4)) ?? [];
    expect([...(left ?? [])]).toEqual([0, 0.5, 0.25, 0]);
    expect([...(right ?? [])]).toEqual([0, -0.5, -0.25, 0]);
  });

  it('is told from another file', async () => {
    expect(await openAiff(new Blob(['RIFF....WAVEfmt ']))).toBeNull();
  });
});
