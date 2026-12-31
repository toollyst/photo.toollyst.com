import type { AudioSample, AudioSampleSink } from 'mediabunny';

import { type SoundSource, type Stereo, silence, toStereo } from '../media/pcm';

/** Read on from elsewhere, a codec's first samples aren't right yet: it starts so many seconds before. */
const WARM = 0.1;
/** How far on it reads through to what is asked for, in seconds; further, it starts there. */
const ON = 1;
/** A file's times are rounded: samples this near to where the last ended go on from it. */
const LOOSE = 0.03;

/** Media worker only. A file's sound, decoded as it is read and let go once it was. */
export class FileSound implements SoundSource {
  private samples: AsyncGenerator<AudioSample, void, unknown> | null = null;
  /** What is decoded and may be read again, in turn. */
  private held: { at: number; sound: Stereo }[] = [];
  private end = 0;

  constructor(
    private readonly sink: AudioSampleSink,
    readonly rate: number,
    /** When the file starts by its own clock. */
    private readonly origin: number,
  ) {}

  async read(from: number, count: number): Promise<Stereo> {
    const out = silence(count);
    const to = from + count;
    if (to <= 0) return out;
    const first = Math.max(0, from);
    const start = this.held[0]?.at ?? this.end;
    if (!this.samples || first < start || first > this.end + ON * this.rate) {
      this.start(first);
    }
    while (this.end < to && (await this.pull())) {
      // What is before all that will be read goes.
      const old = first - WARM * this.rate;
      while (
        this.held.length > 1 &&
        this.held[0].at + this.held[0].sound[0].length < old
      ) {
        this.held.shift();
      }
    }
    for (const { at, sound } of this.held) {
      const low = Math.max(at, first);
      const high = Math.min(at + sound[0].length, to);
      if (high <= low) continue;
      out[0].set(sound[0].subarray(low - at, high - at), low - from);
      out[1].set(sound[1].subarray(low - at, high - at), low - from);
    }
    return out;
  }

  private start(at: number) {
    this.rest();
    const time = Math.max(0, at / this.rate - WARM);
    this.samples = this.sink.samples(time + this.origin);
    this.end = Math.round(time * this.rate);
  }

  /** The next samples of the file; false at its end. */
  private async pull(): Promise<boolean> {
    const given = await this.samples?.next();
    if (!given || given.done) return false;
    const sample = given.value;
    try {
      const { numberOfFrames, numberOfChannels, timestamp } = sample;
      const sound = toStereo(
        Array.from({ length: numberOfChannels }, (_, planeIndex) => {
          const plane = new Float32Array(numberOfFrames);
          sample.copyTo(plane, { planeIndex, format: 'f32-planar' });
          return plane;
        }),
      );
      const own = Math.round((timestamp - this.origin) * this.rate);
      const isOn =
        this.held.length > 0 && Math.abs(own - this.end) <= LOOSE * this.rate;
      const at = isOn ? this.end : own;
      this.held.push({ at, sound });
      this.end = at + numberOfFrames;
    } finally {
      sample.close();
    }
    return true;
  }

  rest() {
    void this.samples?.return();
    this.samples = null;
    this.held = [];
  }
}
