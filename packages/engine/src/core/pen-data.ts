/*
 * What a pen said as a line was drawn (Illustrator keeps it with a path
 * drawn with a tablet): its pressure, tilt, bearing and barrel rotation at
 * places along the line. A brush may read one of them in place of chance,
 * as Illustrator's calligraphic brush does when its angle, roundness or
 * size varies by Pressure, Tilt, Bearing or Rotation. Plain data and math.
 */

/** What the pen said at a place along the line. */
export type PenSample = {
  /** Where, 0–100 % along the line. */
  at: number;
  /** 0 (barely touching) to 1 (as hard as it goes). */
  pressure?: number;
  /** 0 (upright) to 1 (lying flat). */
  tilt?: number;
  /** Which way it leans, −180–180°. */
  bearing?: number;
  /** The barrel's turn, −180–180°. */
  rotation?: number;
};

/** What a brush's variation follows: chance, or what the pen said. */
export const PEN_INPUTS = [
  'random',
  'pressure',
  'tilt',
  'bearing',
  'rotation',
] as const;
export type PenInput = (typeof PEN_INPUTS)[number];

const KEYS = ['pressure', 'tilt', 'bearing', 'rotation'] as const;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const round = (value: number) => Math.round(value * 1000) / 1000;

/** Samples as kept: along the line in order, each value in its range. */
export function normalizePenSamples(value: unknown): PenSample[] {
  if (!Array.isArray(value)) return [];
  const read = value.flatMap((each): PenSample[] => {
    if (typeof each !== 'object' || each === null) return [];
    const sample = each as Record<string, unknown>;
    if (!Number.isFinite(sample.at)) return [];
    const kept: PenSample = { at: round(clamp(Number(sample.at), 0, 100)) };
    for (const key of KEYS) {
      const n = sample[key];
      if (typeof n !== 'number' || !Number.isFinite(n)) continue;
      kept[key] = round(
        key === 'pressure' || key === 'tilt'
          ? clamp(n, 0, 1)
          : clamp(n, -180, 180),
      );
    }
    return Object.keys(kept).length > 1 ? [kept] : [];
  });
  // Every sample kept, as Illustrator keeps a tablet's line (RT-158).
  read.sort((a, b) => a.at - b.at);
  return read;
}

/**
 * One of the pen's readings along the line (`t` 0–1), as −1 (the least)
 * to 1 (the most): straight between samples, held past the first and the
 * last. Null when no sample says it.
 */
export function penReading(
  samples: readonly PenSample[],
  input: Exclude<PenInput, 'random'>,
): ((t: number) => number) | null {
  const said = samples.filter((sample) => sample[input] !== undefined);
  if (!said.length) return null;
  const scale = (n: number) =>
    input === 'pressure' || input === 'tilt' ? n * 2 - 1 : n / 180;
  return (t) => {
    const at = clamp(t, 0, 1) * 100;
    // The first sample at or past `at`: halved, a long line being thousands.
    let lo = 0;
    let hi = said.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (said[mid].at >= at) hi = mid;
      else lo = mid + 1;
    }
    const index = lo;
    const after = said[Math.min(index, said.length - 1)];
    const before = said[Math.max(0, index - 1)];
    const from = before[input] as number;
    const to = after[input] as number;
    const span = after.at - before.at;
    const f = span > 0 ? clamp((at - before.at) / span, 0, 1) : 0;
    return clamp(scale(from + (to - from) * f), -1, 1);
  };
}

/** A point drawn, with what the pen said there (any of it). */
export type PenPoint = { x: number; y: number } & Omit<PenSample, 'at'>;

/**
 * Samples along a line drawn through `points`: each where it is along
 * the line's length. None when no point says anything of the pen.
 */
export function penSamplesAlong(points: readonly PenPoint[]): PenSample[] {
  if (!points.some((point) => KEYS.some((key) => point[key] !== undefined))) {
    return [];
  }
  const lengths = [0];
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1];
    const b = points[index];
    lengths.push(lengths[index - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = lengths[lengths.length - 1] || 1;
  return normalizePenSamples(
    points.map((point, index) => {
      const { x: _x, y: _y, ...pen } = point;
      return { ...pen, at: (lengths[index] / total) * 100 };
    }),
  );
}
