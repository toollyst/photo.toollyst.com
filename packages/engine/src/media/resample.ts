import { type SoundSource, type Stereo, silence } from './pcm';

/** Zero crossings of the sinc to each side: past them it is let go. */
const REACH = 16;
/** Places between two samples the filter is worked out at; between them, a line. */
const PHASES = 256;

/** The filter for a step of so many samples: nothing over what both rates hold is let through. */
function filterFor(step: number) {
  // Just under the lower rate's half, so what is past it doesn't fold back.
  const cutoff = Math.min(1, 1 / step) * 0.96;
  const half = Math.ceil(REACH / cutoff);
  const width = half * 2;
  const table = new Float32Array((PHASES + 1) * width);
  for (let phase = 0; phase <= PHASES; phase++) {
    let sum = 0;
    const at = phase * width;
    for (let k = 0; k < width; k++) {
      const x = k - half + 1 - phase / PHASES;
      const u = x / half;
      // Blackman–Harris: what it lets by is under 90 dB.
      const window =
        Math.abs(u) >= 1
          ? 0
          : 0.35875 +
            0.48829 * Math.cos(Math.PI * u) +
            0.14128 * Math.cos(2 * Math.PI * u) +
            0.01168 * Math.cos(3 * Math.PI * u);
      const y = Math.PI * x * cutoff;
      const sinc = y === 0 ? 1 : Math.sin(y) / y;
      table[at + k] = sinc * window;
      sum += table[at + k];
    }
    for (let k = 0; k < width; k++) table[at + k] /= sum;
  }
  return { half, width, table };
}

/**
 * A sound at `rate` samples a second, `speed` times as fast (and as high)
 * as it was: its samples read through a windowed sinc. Sample 0 is sample
 * `from` of the source, which may be between two.
 */
export function resampled(
  source: SoundSource,
  rate: number,
  { from = 0, speed = 1 }: { from?: number; speed?: number } = {},
): SoundSource {
  const step = (source.rate / rate) * speed;
  if (step === 1 && Number.isInteger(from)) {
    return { rate, read: (at, count) => source.read(from + at, count) };
  }
  const { half, width, table } = filterFor(step);
  return {
    rate,
    async read(at, count) {
      const out = silence(count);
      if (!count) return out;
      const start = from + at * step;
      const first = Math.floor(start) - half + 1;
      const last = Math.floor(start + (count - 1) * step) + half;
      const given: Stereo = await source.read(first, last - first + 1);
      for (let i = 0; i < count; i++) {
        const x = start + i * step;
        const whole = Math.floor(x);
        const phase = (x - whole) * PHASES;
        const p = Math.floor(phase);
        const mix = phase - p;
        const a = p * width;
        const b = a + width;
        const base = whole - half + 1 - first;
        let left = 0;
        let right = 0;
        for (let k = 0; k < width; k++) {
          const gain = table[a + k] * (1 - mix) + table[b + k] * mix;
          left += given[0][base + k] * gain;
          right += given[1][base + k] * gain;
        }
        out[0][i] = left;
        out[1][i] = right;
      }
      return out;
    },
  };
}
