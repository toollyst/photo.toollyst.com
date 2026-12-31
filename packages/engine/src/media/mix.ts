import { type SoundSource, type Stereo, silence } from './pcm';
import { resampled } from './resample';
import { stretched } from './stretch';

/** Samples a second of what is played and saved. */
export const MIX_RATE = 48_000;

/** A sound on the timeline: where and how it plays, in seconds. */
export type MixPiece = {
  /** Where on the timeline it starts, and for how long it sounds. */
  at: number;
  length: number;
  /** Where in its file it starts. */
  from: number;
  /** How fast it plays: 1 as recorded. */
  rate: number;
  /** As high as it was, however fast. */
  keepsPitch: boolean;
  /** 1 is as recorded. */
  volume: number;
  fadeIn: number;
  fadeOut: number;
  /** Where its clip ends, which it fades out to. */
  end: number;
};

/** What is mixed: each piece with its own reading of the file it is of. */
export type MixTrack = {
  piece: MixPiece;
  source: SoundSource;
  /** Which file: pieces of one may go on in each other. */
  file?: unknown;
};

/** How loud a piece is `t` seconds into the timeline: in over its fade in, out over its fade out. */
export function loudnessAt(piece: MixPiece, t: number): number {
  const long = piece.end - piece.at;
  const fadeIn = Math.min(piece.fadeIn, long);
  const fadeOut = Math.min(piece.fadeOut, long);
  const up = fadeIn > 0 ? Math.min(1, (t - piece.at) / fadeIn) : 1;
  const down = fadeOut > 0 ? Math.min(1, (piece.end - t) / fadeOut) : 1;
  return piece.volume * Math.max(0, up) * Math.max(0, down);
}

/** A cut in the middle of a wave clicks: its first and last samples come and go over so many. */
const EDGE = 96;

/**
 * What a timeline sounds like, read a stretch at a time: every piece at the
 * mix's rate, as fast and as loud as it is then, added up. The same for
 * playing it and for saving it.
 */
export class Mix {
  private readonly tracks: {
    piece: MixPiece;
    start: number;
    count: number;
    source: SoundSource;
    sound: SoundSource;
    /** Whether its first and last samples are cuts, or go on in the piece beside it. */
    cuts: readonly [boolean, boolean];
  }[];

  private line: Promise<unknown> = Promise.resolve();

  constructor(tracks: readonly MixTrack[]) {
    this.tracks = tracks.map((track) => {
      const { piece, source } = track;
      const from = piece.from * source.rate;
      const isSame = source.rate === MIX_RATE && piece.rate === 1;
      const sound =
        piece.keepsPitch && piece.rate !== 1
          ? resampled(
              stretched(shifted(source, Math.round(from)), piece.rate),
              MIX_RATE,
            )
          : resampled(source, MIX_RATE, {
              from: isSame ? Math.round(from) : from,
              speed: piece.rate,
            });
      return {
        cuts: [
          !tracks.some((other) => goesOn(other, track)),
          !tracks.some((other) => goesOn(track, other)),
        ],
        piece,
        source,
        sound,
        start: Math.round(piece.at * MIX_RATE),
        count: Math.round(piece.length * MIX_RATE),
      };
    });
  }

  /** `count` samples from sample `from` of the timeline on; one asked for after another. */
  read(from: number, count: number): Promise<Stereo> {
    const next = this.line.then(() => this.mixed(from, count));
    this.line = next.catch(() => {});
    return next;
  }

  private async mixed(from: number, count: number): Promise<Stereo> {
    const out = silence(count);
    // One after another: they may be of one file, read in turn.
    for (const track of this.tracks) {
      const { piece, start, count: long, sound, cuts } = track;
      const first = Math.max(from, start);
      const last = Math.min(from + count, start + long);
      if (last <= first) continue;
      const [left, right] = await sound.read(first - start, last - first);
      const edge = Math.min(EDGE, long / 2);
      for (let i = first; i < last; i++) {
        const k = i - first;
        const into = i - start;
        const near = Math.min(
          1,
          cuts[0] ? (into + 0.5) / edge : 1,
          cuts[1] ? (long - into - 0.5) / edge : 1,
        );
        const gain = loudnessAt(piece, i / MIX_RATE) * near;
        out[0][i - from] += left[k] * gain;
        out[1][i - from] += right[k] * gain;
      }
      if (last === start + long) track.source.rest?.();
    }
    return out;
  }

  close() {
    this.line = this.line.then(() => {
      for (const { source } of this.tracks) source.rest?.();
    });
  }
}

/** Whether the second goes on where the first ends, there and in the file: a clip split in two, one sound still. */
const goesOn = (a: MixTrack, b: MixTrack) =>
  (a.file ?? a.source) === (b.file ?? b.source) &&
  a.piece.rate === 1 &&
  b.piece.rate === 1 &&
  Math.abs(a.piece.at + a.piece.length - b.piece.at) < 1e-4 &&
  Math.abs(a.piece.from + a.piece.length - b.piece.from) < 1e-3;

/** A sound that starts at another's sample `by`. */
const shifted = (source: SoundSource, by: number): SoundSource =>
  by
    ? {
        rate: source.rate,
        read: (from, count) => source.read(from + by, count),
      }
    : source;
