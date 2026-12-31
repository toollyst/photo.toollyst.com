import { type MediaMix, MIX_RATE } from '@photo/engine';

/*
 * A timeline's sound as it plays: read a little ahead and handed to the
 * speakers piece by piece, each right where the one before it ends. The
 * clock says what is heard now, which is later than what was handed over.
 */

/** Seconds a piece is, and how much is ahead of what is heard. */
const PIECE = 0.25;
const LEAD = 1;
/** Seconds a sound is started ahead, so it starts when it says. */
const AHEAD = 0.05;
/** How much of what the clock is off by is put right at each look: it never jumps. */
const PULL = 0.08;
/** Further off than this, it does. */
const LOST = 0.12;

let speakers: AudioContext | null = null;

export class SoundOut {
  private readonly out: GainNode;
  private readonly context: AudioContext;
  private readonly playing = new Set<AudioBufferSourceNode>();
  /** When its first sample goes out, by the speakers' clock. */
  private from = 0;
  /** Samples handed over since. */
  private handed = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private isOver = false;
  /** When it started by the window's clock, as near as is known. */
  private began: number | null = null;

  private constructor(
    private readonly mix: MediaMix,
    /** Samples of the whole timeline, and where on it this starts. */
    private readonly total: number,
    private readonly at: number,
    private readonly loops: boolean,
    context: AudioContext,
  ) {
    this.context = context;
    this.out = new GainNode(context);
    this.out.connect(context.destination);
  }

  /** Starts a timeline of `duration` seconds from `at`; it sounds as this is done. */
  static async start(
    mix: MediaMix,
    duration: number,
    at: number,
    loops: boolean,
  ): Promise<SoundOut> {
    speakers ??= new AudioContext({ sampleRate: MIX_RATE });
    const sound = new SoundOut(
      mix,
      Math.round(duration * MIX_RATE),
      Math.round(at * MIX_RATE),
      loops,
      speakers,
    );
    const [first] = await Promise.all([sound.read(), speakers.resume()]);
    sound.from = speakers.currentTime + AHEAD;
    if (first) sound.hand(first);
    void sound.keep();
    return sound;
  }

  /** The next piece, from the start again past the end; null once there is no more. */
  private async read(): Promise<AudioBuffer | null> {
    const gone = this.at + this.handed;
    if (!this.loops && gone >= this.total) return null;
    const from = gone % this.total;
    const count = Math.min(Math.round(PIECE * MIX_RATE), this.total - from);
    const sound = await this.mix.read(from, count);
    if (!sound) return null;
    const buffer = this.context.createBuffer(2, count, MIX_RATE);
    sound.forEach((side, c) => {
      buffer.copyToChannel(side, c);
    });
    return buffer;
  }

  private hand(buffer: AudioBuffer) {
    const when = this.from + this.handed / MIX_RATE;
    this.handed += buffer.length;
    const late = this.context.currentTime - when;
    if (late >= buffer.duration) return;
    const source = new AudioBufferSourceNode(this.context, { buffer });
    source.connect(this.out);
    source.onended = () => this.playing.delete(source);
    this.playing.add(source);
    // Handed over late, it goes on from where it would be.
    source.start(Math.max(0, when), Math.max(0, late));
  }

  /** Keeps so much ahead of what is heard. */
  private async keep() {
    while (
      !this.isOver &&
      this.from + this.handed / MIX_RATE < this.context.currentTime + LEAD
    ) {
      const next = await this.read().catch(() => null);
      if (this.isOver || !next) return;
      this.hand(next);
    }
    if (this.isOver) return;
    this.timer = setTimeout(() => void this.keep(), (PIECE * 1000) / 2);
  }

  /** Seconds heard since it started. */
  heard(): number {
    const now = performance.now() / 1000;
    const { contextTime = 0, performanceTime = 0 } =
      this.context.getOutputTimestamp();
    const late = Math.min(0.5, this.context.outputLatency || 0);
    const heard =
      contextTime > 0 && performanceTime > 0
        ? contextTime + (now - performanceTime / 1000)
        : this.context.currentTime - late;
    const began = now - (heard - this.from);
    if (this.began === null || Math.abs(began - this.began) > LOST) {
      this.began = began;
    } else this.began += (began - this.began) * PULL;
    return Math.max(0, now - this.began);
  }

  stop() {
    this.isOver = true;
    clearTimeout(this.timer);
    const { context, out, playing } = this;
    // Faded over some milliseconds: cut in the middle of a wave it clicks.
    out.gain.setTargetAtTime(0, context.currentTime, 0.004);
    setTimeout(() => {
      for (const source of playing) source.stop();
      out.disconnect();
    }, 40);
  }
}
