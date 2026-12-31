import type { InputVideoTrack, VideoSample } from 'mediabunny';

import type { Size } from '../core/types';
import type { mediaLibrary } from './library';
import type { MediaFrame } from './protocol';

/*
 * Media worker only. A video's pictures along a lane: decoded in turn as
 * long as what is asked for goes on, so a video that plays or is saved is
 * decoded once through; from the picture before it anywhere else.
 */

type Library = Awaited<ReturnType<typeof mediaLibrary>>;

/** Times in a file are often rounded, to a thousandth of a second: a picture is taken so much before its time. */
const EARLY = 0.0006;
/** Further on than so many seconds, it is quicker to start from there. */
const ON = 1.5;

export class Lane {
  private samples: AsyncGenerator<VideoSample, void, unknown> | null = null;
  private now: VideoSample | null = null;
  private next: VideoSample | null = null;
  private canvas: OffscreenCanvas | null = null;
  private line: Promise<unknown> = Promise.resolve();
  private isOver = false;

  constructor(
    private readonly library: Library,
    private readonly track: InputVideoTrack,
    /** When the file starts by its own clock. */
    private readonly origin: number,
  ) {}

  /** The picture at `at` seconds, one asked for after another; null once the lane is over. */
  frame(
    at: number,
    have: number | null,
    size?: Size,
    near = false,
  ): Promise<MediaFrame | null> {
    const next = this.line.then(async () => {
      if (this.isOver) return null;
      const time = Math.max(0, at) + EARLY + this.origin;
      if (near) return this.nearest(time, size);
      await this.go(time);
      const { now } = this;
      if (!now) throw new Error('This video has no picture there.');
      const from = now.timestamp - this.origin;
      if (have === from) return { at: from, picture: null };
      return { at: from, picture: this.drawn(now, size) };
    });
    this.line = next.catch(() => {});
    return next;
  }

  /** Brings `now` to the picture shown at `time`: the last that starts by then, or the first. */
  private async go(time: number) {
    const { now, next } = this;
    // With none after it, it is the last and stays.
    const isFar = !!now && !!next && time > now.timestamp + ON;
    if (!now || isFar || time < now.timestamp) await this.start(time);
    while (this.next && this.next.timestamp <= time) {
      this.now?.close();
      this.now = this.next;
      this.next = await this.pull();
    }
  }

  private async start(time: number) {
    await this.stop();
    const sink = new this.library.VideoSampleSink(this.track);
    this.samples = sink.samples(time);
    this.now = await this.pull();
    if (!this.now) {
      // Past its end the last stays; before its first, the first.
      await this.samples.return();
      const last = await sink.getSample(time);
      this.samples = last ? null : sink.samples();
      this.now = last ?? (await this.pull());
    }
    this.next = await this.pull();
  }

  private async pull(): Promise<VideoSample | null> {
    const given = await this.samples?.next();
    return given && !given.done ? given.value : null;
  }

  private async nearest(time: number, size?: Size): Promise<MediaFrame> {
    const { EncodedPacketSink, VideoSampleSink } = this.library;
    const packets = new EncodedPacketSink(this.track);
    const key =
      (await packets.getKeyPacket(time)) ?? (await packets.getFirstKeyPacket());
    const sample =
      key && (await new VideoSampleSink(this.track).getSample(key.timestamp));
    if (!sample) throw new Error('This video has no picture there.');
    try {
      return {
        at: sample.timestamp - this.origin,
        picture: this.drawn(sample, size),
      };
    } finally {
      sample.close();
    }
  }

  /** The picture upright, no larger than it is needed. */
  private drawn(sample: VideoSample, size?: Size): ImageBitmap {
    const { displayWidth, displayHeight } = sample;
    const times = size
      ? Math.min(
          1,
          Math.max(size.width / displayWidth, size.height / displayHeight),
        )
      : 1;
    const width = Math.max(1, Math.round(displayWidth * times));
    const height = Math.max(1, Math.round(displayHeight * times));
    if (this.canvas?.width !== width || this.canvas.height !== height) {
      this.canvas = new OffscreenCanvas(width, height);
    }
    const context = this.canvas.getContext('2d');
    if (!context) throw new Error('This device can’t draw a canvas.');
    context.imageSmoothingQuality = times < 0.5 ? 'medium' : 'low';
    sample.draw(context, 0, 0, width, height);
    return this.canvas.transferToImageBitmap();
  }

  private async stop() {
    this.now?.close();
    this.next?.close();
    this.now = null;
    this.next = null;
    const { samples } = this;
    this.samples = null;
    await samples?.return();
  }

  end() {
    this.isOver = true;
    this.line = this.line.then(() => this.stop()).catch(() => {});
  }
}
