import { type PhotoDocument, type PlayFilm, videoMoments } from '@photo/doc';
import {
  type MediaFile,
  type MediaLane,
  renderEngine,
  type Size,
} from '@photo/engine';

import { assetBlob } from '../model/assets';
import { MediaMissing } from './media-missing';

/*
 * The videos of a timeline as it goes along: the pictures each shows, got
 * a little before they are seen and let go after. Each clip has a way
 * through its file of its own, so two of one file play side by side.
 */

/** Times in a file are often rounded: as the engine's lanes have it. */
const EARLY = 0.0006;
/** Pictures asked for at once: one is on its way as another comes. */
const ASKED = 2;

type Kept = { at: number; picture: ImageBitmap };

/** One clip's way through its video. */
class Reel {
  private readonly opening: Promise<{ file: MediaFile; lane: MediaLane }>;
  private frames: Kept[] = [];
  /** The latest time whose picture is here. */
  private until = -1;
  private wanted: number[] = [];
  private asked = 0;
  private waiting: {
    at: number;
    done: () => void;
    fail: (e: Error) => void;
  }[] = [];
  private isClosed = false;
  /** Another once it was sent back: what was asked before that isn't wanted. */
  private turn = 0;
  private failed: Error | null = null;

  constructor(
    video: string,
    private readonly size: Size,
    private readonly see: () => void,
  ) {
    const blob = assetBlob(video);
    this.opening = blob
      ? renderEngine
          .openMedia(blob)
          .then((file) => ({ file, lane: file.lane() }))
      : Promise.reject(new MediaMissing());
    this.opening.catch((error) => this.fail(error));
  }

  private fail(error: Error) {
    this.failed = error;
    for (const { fail } of this.waiting.splice(0)) fail(error);
  }

  /** Gets the pictures at these times, in turn, and lets go of those before; done when the first is here. */
  load(times: readonly number[]): Promise<void> {
    const [first] = times;
    if (first === undefined) return Promise.resolve();
    if (this.failed) return Promise.reject(this.failed);
    const from = this.frames[0]?.at;
    const last = this.wanted.at(-1) ?? this.until;
    // Before what it has, or well past it: it starts there.
    const isElsewhere =
      (from !== undefined && first + EARLY < from) || first > last + 1;
    if (isElsewhere) {
      this.turn += 1;
      this.wanted = [];
      this.until = -1;
      this.asked = 0;
      for (const { done } of this.waiting.splice(0)) done();
    }
    if (this.until >= first) this.pass(first);
    const known = this.wanted.at(-1) ?? this.until;
    this.wanted.push(...times.filter((time) => time > known));
    void this.go();
    if (this.until >= first) return Promise.resolve();
    return new Promise((done, fail) => {
      this.waiting.push({ at: first, done, fail });
    });
  }

  private async go() {
    const { lane } = await this.opening.catch(() => ({ lane: null }));
    while (
      lane &&
      !this.isClosed &&
      this.asked < ASKED &&
      this.wanted.length > 0
    ) {
      const time = this.wanted.shift() as number;
      const { turn } = this;
      this.asked += 1;
      // What it was sent back from is not what it goes on from.
      const have = this.until < 0 ? null : (this.frames.at(-1)?.at ?? null);
      void lane.frame(time, have, this.size).then(
        (frame) => {
          const picture = frame?.picture;
          if (turn !== this.turn || this.isClosed) {
            picture?.close();
            return;
          }
          this.asked -= 1;
          if (frame && picture) {
            // Sent back, what it had is let go with its first picture.
            if (this.until < 0) this.letGo(this.frames.splice(0));
            // Asked for before the one before it was here, it may be that one.
            if (this.frames.at(-1)?.at === frame.at) picture.close();
            else this.frames.push({ at: frame.at, picture });
          }
          this.until = time;
          this.waiting = this.waiting.filter(({ at, done }) => {
            if (at > time) return true;
            done();
            return false;
          });
          this.see();
          void this.go();
        },
        (error) => {
          if (turn === this.turn) this.fail(error);
        },
      );
    }
  }

  /** The picture at a time, or the nearest before it that is here. */
  at(time: number): ImageBitmap | null {
    const next = this.frames.findIndex(({ at }) => at > time + EARLY);
    const index = next < 0 ? this.frames.length - 1 : Math.max(0, next - 1);
    return this.frames[index]?.picture ?? null;
  }

  /** Whether the very picture at a time is here. */
  has(time: number) {
    return !!this.failed || this.until >= time;
  }

  /** Lets go of the pictures before the one at a time. */
  pass(time: number) {
    const now = this.frames.findLastIndex(({ at }) => at <= time + EARLY);
    if (now > 0) this.letGo(this.frames.splice(0, now));
  }

  private letGo(frames: Kept[]) {
    for (const { picture } of frames) picture.close();
  }

  close() {
    this.isClosed = true;
    this.letGo(this.frames.splice(0));
    this.fail(new Error('This video was closed.'));
    this.opening
      .then(({ file, lane }) => {
        lane.close();
        file.close();
      })
      .catch(() => {});
  }
}

type Film = PlayFilm & { size: Size };

/** A moment of the timeline, and which time round it is seen in: at the end it goes on with another way through the file, got ready before. */
export type FilmTime = { t: number; lap: number };

export class Films {
  private films: readonly Film[] = [];
  private photo: PhotoDocument | null = null;
  private readonly reels = new Map<string, { of: string; reel: Reel }>();
  /** The picture that stands for a video that can't be read here. */
  private readonly stills = new Map<string, ImageBitmap | null>();

  /** `strict`: a video that can't be read is an error, not a still picture. */
  constructor(
    private readonly see: () => void = () => {},
    private readonly strict = false,
  ) {}

  /** What the timeline has now. */
  set(photo: PhotoDocument, films: readonly Film[]) {
    this.photo = photo;
    this.films = films;
  }

  private reelOf(film: Film, lap: number): Reel {
    const key = `${film.stepId} ${lap % 2}`;
    const of = `${film.video} ${film.size.width} ${film.size.height}`;
    const before = this.reels.get(key);
    if (before?.of === of) return before.reel;
    before?.reel.close();
    const reel = new Reel(film.video, film.size, this.see);
    this.reels.set(key, { of, reel });
    return reel;
  }

  /** When in its file each video on at `t` is. */
  private momentsAt(t: number) {
    const moments = this.photo ? videoMoments(this.photo, t) : [];
    return this.films.flatMap((film) => {
      const moment = moments.find(({ stepId }) => stepId === film.stepId);
      return moment ? [{ film, seconds: moment.seconds }] : [];
    });
  }

  /**
   * Gets the pictures of these moments, the first of which is seen now or
   * next; done when those of the first are here. Ways not gone along any
   * more are let go.
   */
  async load(times: readonly FilmTime[]): Promise<void> {
    const wanted = new Map<
      string,
      { film: Film; lap: number; seconds: number[]; isNow: boolean }
    >();
    times.forEach(({ t, lap }, i) => {
      for (const { film, seconds } of this.momentsAt(t)) {
        const key = `${film.stepId} ${lap % 2}`;
        const own = wanted.get(key);
        if (own) own.seconds.push(seconds);
        else wanted.set(key, { film, lap, seconds: [seconds], isNow: !i });
      }
    });
    for (const [key, { reel }] of this.reels) {
      if (wanted.has(key)) continue;
      reel.close();
      this.reels.delete(key);
    }
    await Promise.all(
      [...wanted.values()].map(async ({ film, lap, seconds, isNow }) => {
        const loading = this.reelOf(film, lap).load(seconds);
        const done = loading.catch(async (error) => {
          if (this.strict) throw error;
          await this.stillOf(film);
        });
        if (isNow) await done;
        else done.catch(() => {});
      }),
    );
  }

  private async stillOf(film: Film) {
    if (this.stills.has(film.still)) return;
    this.stills.set(film.still, null);
    const blob = assetBlob(film.still);
    if (!blob) return;
    this.stills.set(film.still, await createImageBitmap(blob));
    this.see();
  }

  /** The picture of a video at a moment, or the nearest that is here. */
  picture(stepId: string, { t, lap }: FilmTime): ImageBitmap | null {
    const moment = this.momentsAt(t).find(({ film }) => film.stepId === stepId);
    if (!moment) return null;
    const { film, seconds } = moment;
    const reel = this.reels.get(`${stepId} ${lap % 2}`)?.reel;
    return reel?.at(seconds) ?? this.stills.get(film.still) ?? null;
  }

  /** Whether every picture of a moment is here. */
  has({ t, lap }: FilmTime): boolean {
    return this.momentsAt(t).every(({ film, seconds }) =>
      this.reels.get(`${film.stepId} ${lap % 2}`)?.reel.has(seconds),
    );
  }

  close() {
    for (const { reel } of this.reels.values()) reel.close();
    this.reels.clear();
    for (const still of this.stills.values()) still?.close();
    this.stills.clear();
  }
}
