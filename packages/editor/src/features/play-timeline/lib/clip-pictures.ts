import { type MediaFile, PEAKS, renderEngine } from '@photo/engine';

import { assetBlob } from '../../../entities/photo';

/*
 * What a clip on the timeline is drawn with: pictures along its video and
 * how loud its sound is all along. Got from the file as they come to be
 * seen, a few at a time and the latest wanted first, and kept while the
 * timeline is open.
 */

/** A picture's height, twice as many pixels as it is seen by. */
const TALL = 96;
/** Pictures kept of all clips at the most. */
const KEPT = 600;
/** Pictures being got at once. */
const AT_ONCE = 2;
/** Further apart than this, in seconds, the nearest that is quick to get will do. */
const NEAR = 0.75;

type Clip = {
  file: Promise<MediaFile>;
  /** Width by height, once it is known. */
  shape: number;
  pictures: Map<number, ImageBitmap | null>;
  peaks: Uint8Array | null;
  stop: () => void;
};

type Wanted = { clip: Clip; time: number; step: number };

export class ClipPictures {
  private readonly clips = new Map<string, Clip>();
  private wanted: Wanted[] = [];
  private getting = 0;
  private told = 0;
  private readonly seers = new Set<() => void>();
  private isClosed = false;

  /** Calls `see` as more is there to be drawn; returns how to stop. */
  watch(see: () => void): () => void {
    this.seers.add(see);
    return () => this.seers.delete(see);
  }

  private tell() {
    // What comes in the same frame is drawn once.
    this.told ||= requestAnimationFrame(() => {
      this.told = 0;
      for (const see of this.seers) see();
    });
  }

  private clipOf(asset: string): Clip | null {
    const before = this.clips.get(asset);
    if (before) return before;
    const blob = assetBlob(asset);
    if (!blob) return null;
    const file = renderEngine.openMedia(blob);
    const clip: Clip = {
      file,
      shape: 0,
      pictures: new Map(),
      peaks: null,
      stop: () => {},
    };
    this.clips.set(asset, clip);
    file
      .then((open) => {
        const { video, sound, duration } = open.info;
        if (this.isClosed) return open.close();
        if (video) clip.shape = video.width / video.height;
        if (sound) {
          const peaks = new Uint8Array(Math.ceil(duration * PEAKS));
          clip.peaks = peaks;
          clip.stop = open.peaks((from, part) => {
            peaks.set(part.subarray(0, peaks.length - from), from);
            this.tell();
          });
        }
        this.tell();
      })
      .catch(() => {});
    return clip;
  }

  /** How wide a video's pictures are by their height, and whether it sounds; null till that is known. */
  about(asset: string): { shape: number; sounds: boolean } | null {
    const clip = this.clipOf(asset);
    return clip && (clip.shape || clip.peaks)
      ? { shape: clip.shape, sounds: !!clip.peaks }
      : null;
  }

  peaks = (asset: string) => this.clipOf(asset)?.peaks ?? null;

  /** The picture at `time`, one of those `step` seconds apart; the nearest there is while it is being got. */
  picture(asset: string, time: number, step: number): ImageBitmap | null {
    const clip = this.clipOf(asset);
    if (!clip?.shape) return null;
    const own = clip.pictures.get(time);
    if (own) {
      // The last used stay the longest.
      clip.pictures.delete(time);
      clip.pictures.set(time, own);
      return own;
    }
    if (own === undefined) {
      clip.pictures.set(time, null);
      this.wanted.push({ clip, time, step });
      void this.get();
    }
    let nearest: ImageBitmap | null = null;
    let least = Number.POSITIVE_INFINITY;
    for (const [at, picture] of clip.pictures) {
      if (!picture || Math.abs(at - time) >= least) continue;
      least = Math.abs(at - time);
      nearest = picture;
    }
    return nearest;
  }

  private async get() {
    while (this.getting < AT_ONCE && !this.isClosed) {
      // The latest asked for is what is looked at now.
      const next = this.wanted.pop();
      if (!next) return;
      this.getting += 1;
      const { clip, time, step } = next;
      const size = { width: Math.ceil(TALL * clip.shape), height: TALL };
      void clip.file
        .then((file) => file.still(time, size, step > NEAR))
        .then(
          (picture) => {
            if (this.isClosed) return picture.close();
            clip.pictures.set(time, picture);
            this.letGo();
            this.tell();
          },
          () => {},
        )
        .finally(() => {
          this.getting -= 1;
          void this.get();
        });
    }
  }

  private letGo() {
    let count = 0;
    for (const { pictures } of this.clips.values()) count += pictures.size;
    for (const { pictures } of this.clips.values()) {
      for (const [time, picture] of pictures) {
        if (count <= KEPT) return;
        if (!picture) continue;
        picture.close();
        pictures.delete(time);
        count -= 1;
      }
    }
  }

  close() {
    this.isClosed = true;
    cancelAnimationFrame(this.told);
    for (const { file, pictures, stop } of this.clips.values()) {
      stop();
      for (const picture of pictures.values()) picture?.close();
      file.then((open) => open.close()).catch(() => {});
    }
    this.clips.clear();
    this.wanted = [];
  }
}

/** Which part of a clip a canvas shows, in CSS pixels, and how it plays. */
export type ClipView = {
  asset: string;
  /** Where in its file the clip starts, and how fast it goes. */
  from: number;
  speed: number;
  /** 1 as recorded. */
  volume: number;
  /** How loud it is at `t` seconds from its start, by its fades. */
  loudness: (t: number) => number;
  /** Pixels a second of the timeline. */
  scale: number;
  /** Where the canvas starts on the clip, and how large it is. */
  left: number;
  width: number;
  height: number;
  /** A video: its pictures over its sound. */
  isFilm: boolean;
};

/** The share of a film's height its sound has. */
const SOUND = 0.36;

/** Draws a clip: its pictures side by side, its sound as a wave in the canvas' own color. */
export function drawClip(
  canvas: HTMLCanvasElement,
  pictures: ClipPictures,
  view: ClipView,
) {
  const { asset, from, speed, scale, left, width, height, isFilm } = view;
  const ratio = Math.min(2, window.devicePixelRatio);
  const wide = Math.max(1, Math.round(width * ratio));
  const tall = Math.max(1, Math.round(height * ratio));
  if (canvas.width !== wide) canvas.width = wide;
  if (canvas.height !== tall) canvas.height = tall;
  const context = canvas.getContext('2d');
  const about = pictures.about(asset);
  if (!context) return;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  if (!about) return;
  const sounds = about.sounds && view.volume > 0;
  const filmed = isFilm ? height * (sounds ? 1 - SOUND : 1) : 0;
  /** Where on the canvas a time of the file is. */
  const xOf = (time: number) => ((time - from) / speed) * scale - left;
  if (isFilm && about.shape) {
    // As far apart as they are wide or up to twice that, at times that stay
    // the same as the clip is pulled, moved and looked at nearer.
    const own = ((filmed * about.shape) / scale) * speed;
    const step = 2 ** Math.ceil(Math.log2(own));
    const long = (step / speed) * scale;
    const first = Math.floor((from + (left / scale) * speed) / step);
    for (let k = first; ; k++) {
      const x = xOf(k * step);
      if (x >= width) break;
      const picture = pictures.picture(asset, Math.max(0, k * step), step);
      if (!picture) continue;
      // Filling its place, cut above and below where it is wider.
      const times = Math.max(long / picture.width, filmed / picture.height);
      const w = long / times;
      const h = filmed / times;
      context.drawImage(
        picture,
        (picture.width - w) / 2,
        (picture.height - h) / 2,
        w,
        h,
        x,
        0,
        long,
        filmed,
      );
    }
  }
  const peaks = sounds ? pictures.peaks(asset) : null;
  if (!peaks) return;
  const room = height - filmed;
  const middle = filmed + room / 2;
  context.fillStyle = getComputedStyle(canvas).color;
  context.beginPath();
  for (let x = 0; x < width; x++) {
    const t = (left + x) / scale;
    const a = Math.floor((from + t * speed) * PEAKS);
    const b = Math.max(
      a + 1,
      Math.floor((from + (t + 1 / scale) * speed) * PEAKS),
    );
    let loud = 0;
    for (let k = a; k < b; k++) loud = Math.max(loud, peaks[k] ?? 0);
    const level = Math.min(1, (loud / 255) * view.volume * view.loudness(t));
    // As it is heard: half as loud is more than half as high.
    const reach = Math.max(0.5, (level ** 0.6 * (room - 4)) / 2);
    context.rect(x, middle - reach, 1, reach * 2);
  }
  context.fill();
}
