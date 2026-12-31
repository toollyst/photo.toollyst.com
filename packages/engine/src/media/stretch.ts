import { type SoundSource, type Stereo, silence } from './pcm';

/** How long a piece of the sound is laid over the next, in seconds: some waves of a low voice. */
const HOP = 0.02;
/** How far from its place a piece is looked for, to either side, in seconds. */
const LOOK = 0.012;

/**
 * A sound `speed` times as fast, as high as it was: short pieces of it laid
 * over each other closer together or further apart, each taken from where
 * the wave goes on most like the one before it (waveform-similarity
 * overlap-add, Verhelst and Hermans, 1993). Read in turn it is one sound;
 * read from elsewhere it starts afresh there.
 */
export function stretched(source: SoundSource, speed: number): SoundSource {
  if (speed === 1) return source;
  const { rate } = source;
  const hop = Math.round(HOP * rate);
  const look = Math.round(LOOK * rate);
  const rise = new Float32Array(hop);
  for (let i = 0; i < hop; i++) {
    rise[i] = 0.5 - 0.5 * Math.cos((Math.PI * (i + 0.5)) / hop);
  }
  /** The piece last laid: its number, where it was taken, and what is made of it. */
  let last: { k: number; at: number; made: Stereo } | null = null;

  /** Piece `k`: `hop` samples, the end of the piece before it going over to its own start. */
  const pieceOf = async (k: number): Promise<Stereo> => {
    if (last?.k === k) return last.made;
    const wanted = Math.round(k * hop * speed);
    const isNext = last?.k === k - 1;
    // What comes after the last piece in the sound itself: it goes on so.
    const goesOn = isNext && last ? last.at + hop : wanted;
    const from = Math.min(goesOn, wanted - look);
    const to = Math.max(goesOn, wanted + look) + hop;
    const [left, right] = await source.read(from, to - from);
    const on = goesOn - from;
    let at = wanted;
    if (isNext && goesOn !== wanted) {
      at = wanted + bestShift(left, right, on, wanted - from, hop, look);
    }
    const own = at - from;
    const made = silence(hop);
    for (let i = 0; i < hop; i++) {
      const up = rise[i];
      made[0][i] = left[on + i] * (1 - up) + left[own + i] * up;
      made[1][i] = right[on + i] * (1 - up) + right[own + i] * up;
    }
    last = { k, at, made };
    return made;
  };

  return {
    rate,
    async read(from, count) {
      const out = silence(count);
      let done = 0;
      while (done < count) {
        const at = from + done;
        const k = Math.floor(at / hop);
        const off = at - k * hop;
        const take = Math.min(hop - off, count - done);
        const piece = await pieceOf(k);
        for (const side of [0, 1] as const) {
          out[side].set(piece[side].subarray(off, off + take), done);
        }
        done += take;
      }
      return out;
    },
  };
}

/** How far from `wanted` the sound is most like it is at `on`: first by every eighth, then sample by sample beside the best. */
function bestShift(
  left: Float32Array,
  right: Float32Array,
  on: number,
  wanted: number,
  hop: number,
  look: number,
): number {
  const likeness = (shift: number, skip: number) => {
    let dot = 0;
    let power = 1e-9;
    const at = wanted + shift;
    for (let i = 0; i < hop; i += skip) {
      const a = left[on + i] + right[on + i];
      const b = left[at + i] + right[at + i];
      dot += a * b;
      power += b * b;
    }
    return dot / Math.sqrt(power);
  };
  const among = (from: number, to: number, by: number, skip: number) => {
    let best = 0;
    let most = Number.NEGATIVE_INFINITY;
    for (let shift = from; shift <= to; shift += by) {
      const like = likeness(shift, skip);
      if (like > most) {
        most = like;
        best = shift;
      }
    }
    return best;
  };
  const near = among(-look, look, 4, 4);
  return among(Math.max(-look, near - 4), Math.min(look, near + 4), 1, 1);
}
