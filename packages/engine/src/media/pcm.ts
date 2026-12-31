/*
 * Sound as numbers: two channels of samples, at some rate, read a stretch
 * at a time. Everything that is done to a clip's sound (another rate, a
 * speed, a loudness, a fade) reads the one before it so, and a sound of
 * hours is never held whole.
 */

/** Left and right, as many samples each. */
export type Stereo = readonly [
  Float32Array<ArrayBuffer>,
  Float32Array<ArrayBuffer>,
];

/** A sound that can be read from anywhere; where there is none it is silent. */
export interface SoundSource {
  /** Samples a second. */
  readonly rate: number;
  /** `count` samples from sample `from` on. Quick when it goes on from the last. */
  read(from: number, count: number): Promise<Stereo>;
  /** Lets go of what it holds to read on by; read again, it gets it again. */
  rest?(): void;
}

export const silence = (count: number): Stereo => [
  new Float32Array(count),
  new Float32Array(count),
];

/** What each channel of a file adds to the left and to the right, as its channels are ordered (left, right, center, bass, surrounds). */
const SIDE = Math.SQRT1_2;
const DOWN: Record<number, readonly (readonly [number, number])[]> = {
  1: [[1, 1]],
  2: [
    [1, 0],
    [0, 1],
  ],
  3: [
    [1, 0],
    [0, 1],
    [SIDE, SIDE],
  ],
  4: [
    [1, 0],
    [0, 1],
    [SIDE, 0],
    [0, SIDE],
  ],
  5: [
    [1, 0],
    [0, 1],
    [SIDE, SIDE],
    [SIDE, 0],
    [0, SIDE],
  ],
  6: [
    [1, 0],
    [0, 1],
    [SIDE, SIDE],
    [0, 0],
    [SIDE, 0],
    [0, SIDE],
  ],
  8: [
    [1, 0],
    [0, 1],
    [SIDE, SIDE],
    [0, 0],
    [SIDE, 0],
    [0, SIDE],
    [SIDE, 0],
    [0, SIDE],
  ],
};

/** The channels of a file as two. */
export function toStereo(
  channels: readonly Float32Array<ArrayBuffer>[],
): Stereo {
  if (channels.length === 1) return [channels[0], channels[0]];
  if (channels.length === 2) return [channels[0], channels[1]];
  const gains = DOWN[channels.length] ?? DOWN[2];
  const count = channels[0]?.length ?? 0;
  const out = silence(count);
  gains.forEach((gain, c) => {
    const channel = channels[c];
    gain.forEach((amount, side) => {
      if (!amount) return;
      const into = out[side];
      for (let i = 0; i < count; i++) into[i] += channel[i] * amount;
    });
  });
  return out;
}
