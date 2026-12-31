import type { Picture } from '../picture';
import { type CountPass, runCountPass } from './count';

/*
 * Worker only. One value of a picture by its place in order (a median, a
 * high percentile), found by counting on the GPU, nothing sorted and only
 * the counts read back: `core/select.ts` for what is on the GPU. Floats
 * above 0 order as their bits do, so they are counted by the top bits,
 * then those that share them by the next, then by the last: the value to
 * the bit.
 */

/** Bits counted a time: the top 13 (the first is the sign, 0), the next 12, the last 7. */
const SHIFTS = [19, 7, 0];

const countPass = (channel: 'r' | 'b'): CountPass => ({
  name: 'value at a place',
  bins: 4096,
  values: ['step', 'above'],
  code: /* wgsl */ `
fn count(color: vec4f) {
  let v = color.${channel};
  if (!(v > 0.0)) { return; }
  let bits = bitcast<u32>(v);
  let above = u32(values.above);
  if (values.step == 0.0) {
    tally(bits >> ${SHIFTS[0]}u);
  } else if (values.step == 1.0) {
    if ((bits >> ${SHIFTS[0]}u) == above) { tally((bits >> ${SHIFTS[1]}u) & 4095u); }
  } else if ((bits >> ${SHIFTS[1]}u) == above) {
    tally(bits & 127u);
  }
}
`,
});
const PASSES = { r: countPass('r'), b: countPass('b') };

/**
 * Of the values above 0 in a channel of `picture`, the one at the place
 * `placeOf` gives for how many there are, smallest first; null when it
 * gives null.
 */
export async function valueAtPlaceOf(
  device: GPUDevice,
  picture: Picture,
  channel: 'r' | 'b',
  placeOf: (count: number) => number | null,
): Promise<number | null> {
  let left = 0;
  let above = 0;
  for (let step = 0; step < SHIFTS.length; step++) {
    const counts = await runCountPass(
      device,
      PASSES[channel],
      picture,
      undefined,
      { step, above },
    );
    if (!step) {
      const place = placeOf(counts.reduce((sum, count) => sum + count, 0));
      if (place === null) return null;
      left = place;
    }
    let bin = 0;
    while (left >= counts[bin]) left -= counts[bin++];
    above = step ? above * 2 ** (SHIFTS[step - 1] - SHIFTS[step]) + bin : bin;
  }
  return new Float32Array(Uint32Array.of(above).buffer)[0];
}
