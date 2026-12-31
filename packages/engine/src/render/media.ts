import type { Size } from '../core/types';
import type { MixPiece } from '../media/mix';
import type { Stereo } from '../media/pcm';
import type {
  MediaFrame,
  MediaInfo,
  MediaReply,
  MediaRequest,
} from '../media-worker/protocol';

/** A file this device can't play, by the name of the codec it is kept in. */
export class MediaCodecError extends Error {
  constructor(readonly codec: string) {
    super(`No decoder for ${codec} here.`);
  }
}

/** A file closed is kept open for so long, for one that opens it again. */
const LINGER = 20_000;

type File = {
  id: number;
  info: Promise<MediaInfo>;
  users: number;
  timer: ReturnType<typeof setTimeout> | undefined;
};

type Asked = {
  resolve: (value: never) => void;
  reject: (error: Error) => void;
  part?: (from: number, peaks: Uint8Array) => void;
};

/**
 * Main thread. Video and sound files, read by the media worker: started
 * with the first file, once for all of them. When it stops, what was asked
 * of it fails, and what is opened next starts it again.
 */
export class Media {
  private worker: Worker | null = null;
  private last = 0;
  private readonly asked = new Map<number, Asked>();
  private files = new WeakMap<Blob, File>();

  constructor(private readonly start: () => Worker) {}

  private running(): Worker {
    if (this.worker) return this.worker;
    const worker = this.start();
    worker.onmessage = ({ data }: MessageEvent<MediaReply>) => {
      const asked = this.asked.get(data.id);
      if (!asked) {
        // Called off meanwhile: its picture is nobody's.
        if ('value' in data && data.value && 'picture' in data.value) {
          data.value.picture?.close();
        }
        return;
      }
      if ('peaks' in data) {
        asked.part?.(data.from, data.peaks);
        return;
      }
      this.asked.delete(data.id);
      if ('error' in data) {
        asked.reject(
          data.codec ? new MediaCodecError(data.codec) : new Error(data.error),
        );
      } else asked.resolve(data.value as never);
    };
    worker.onerror = (event) => {
      worker.terminate();
      this.worker = null;
      this.files = new WeakMap();
      const error = new Error(event.message || 'Reading the video stopped.');
      for (const { reject } of this.asked.values()) reject(error);
      this.asked.clear();
    };
    this.worker = worker;
    return worker;
  }

  private post(request: MediaRequest) {
    this.running().postMessage(request);
  }

  private ask<T>(
    make: (id: number) => MediaRequest,
    part?: Asked['part'],
  ): Promise<T> {
    const id = ++this.last;
    return new Promise<T>((resolve, reject) => {
      this.asked.set(id, {
        resolve: resolve as Asked['resolve'],
        reject,
        ...(part ? { part } : {}),
      });
      this.post(make(id));
    });
  }

  private opened(blob: Blob): File {
    const before = this.files.get(blob);
    if (before) return before;
    const id = ++this.last;
    const file: File = {
      id,
      users: 0,
      timer: undefined,
      info: this.ask<MediaInfo>((ask) => ({
        type: 'open',
        id: ask,
        file: id,
        blob,
      })),
    };
    this.files.set(blob, file);
    file.info.catch(() => {
      if (this.files.get(blob) === file) this.files.delete(blob);
    });
    return file;
  }

  /**
   * Opens a video or sound file; those who open the same one share it.
   * Throws a `MediaCodecError` for one this device can't play, another
   * error for one that is no video or sound. Close it when done.
   */
  async open(blob: Blob): Promise<MediaFile> {
    const file = this.opened(blob);
    clearTimeout(file.timer);
    file.users += 1;
    try {
      return new MediaFile(await file.info, file.id, this.link, () => {
        file.users -= 1;
        if (file.users) return;
        file.timer = setTimeout(() => {
          if (this.files.get(blob) !== file) return;
          this.files.delete(blob);
          this.post({ type: 'close', file: file.id });
        }, LINGER);
      });
    } catch (error) {
      file.users -= 1;
      throw error;
    }
  }

  /** What a timeline sounds like, by its pieces and the files they are of. */
  mix(tracks: readonly { file: MediaFile; piece: MixPiece }[]): MediaMix {
    const mix = ++this.last;
    this.post({
      type: 'mix',
      mix,
      tracks: tracks.map(({ file, piece }) => ({ file: file.id, piece })),
    });
    return {
      read: (from, count) =>
        this.ask((id) => ({ type: 'sound', id, mix, from, count })),
      close: () => this.post({ type: 'end-mix', mix }),
    };
  }

  private readonly link: Link = {
    lane: () => ++this.last,
    post: (request) => this.post(request),
    ask: (make, part) => {
      const asking = this.ask<never>(make, part);
      return { asking, id: this.last };
    },
    forget: (id) => this.asked.delete(id),
  };
}

type Link = {
  lane: () => number;
  post: (request: MediaRequest) => void;
  ask: <T>(
    make: (id: number) => MediaRequest,
    part?: Asked['part'],
  ) => { asking: Promise<T>; id: number };
  forget: (id: number) => void;
};

/** What a timeline sounds like, read a stretch at a time at 48 000 samples a second; null once it is closed. */
export type MediaMix = {
  read: (from: number, count: number) => Promise<Stereo | null>;
  close: () => void;
};

/** Pictures of a video along one way through it. */
export type MediaLane = {
  /**
   * The picture shown at `at` seconds, held at the last past the end: no
   * picture where it is the one from `have`, null once the lane is over.
   */
  frame: (
    at: number,
    have: number | null,
    size?: Size,
  ) => Promise<MediaFrame | null>;
  close: () => void;
};

export class MediaFile {
  private isClosed = false;

  constructor(
    readonly info: MediaInfo,
    readonly id: number,
    private readonly link: Link,
    private readonly done: () => void,
  ) {}

  /** A way through its pictures: quick as long as it goes on. */
  lane(): MediaLane {
    const lane = this.link.lane();
    return {
      frame: (at, have, size) =>
        this.link.ask<MediaFrame | null>((id) => ({
          type: 'frame',
          id,
          file: this.id,
          lane,
          at,
          have,
          ...(size ? { size } : {}),
        })).asking,
      close: () => this.link.post({ type: 'end-lane', lane }),
    };
  }

  /** One picture of it at `at` seconds: exactly, or the nearest before that is quick to get. */
  async still(at: number, size?: Size, near = false): Promise<ImageBitmap> {
    const lane = this.link.lane();
    try {
      const { asking } = this.link.ask<MediaFrame | null>((id) => ({
        type: 'frame',
        id,
        file: this.id,
        lane,
        at,
        have: null,
        near,
        ...(size ? { size } : {}),
      }));
      const frame = await asking;
      if (!frame?.picture) throw new Error('This video has no picture there.');
      return frame.picture;
    } finally {
      this.link.post({ type: 'end-lane', lane });
    }
  }

  /** How loud its sound is all along, `PEAKS` a second, 0–255, a part at a time; returns how to stop. */
  peaks(
    part: (from: number, peaks: Uint8Array) => void,
    done: () => void = () => {},
  ): () => void {
    const { asking, id } = this.link.ask<null>(
      (ask) => ({ type: 'peaks', id: ask, file: this.id }),
      part,
    );
    let isDone = false;
    asking
      .then(done, () => {})
      .finally(() => {
        isDone = true;
      });
    return () => {
      if (isDone) return;
      this.link.forget(id);
      this.link.post({ type: 'end-peaks', id });
    };
  }

  close() {
    if (this.isClosed) return;
    this.isClosed = true;
    this.done();
  }
}
